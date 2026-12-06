import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import {
  DRAFT_ORDER,
  TOTAL_STEPS,
  type Ack,
  type DraftRecord,
  type DraftSummary,
  type ClientToServerEvents,
  type JoinResult,
  type RoomView,
  type ServerToClientEvents,
  type StepType,
} from '@draft/shared';
import { createDraftServer } from './app';
import { MemoryRepo } from './repo';
import { RoomStore } from './rooms';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let server: ReturnType<typeof createDraftServer>;
let url: string;
const clients: Client[] = [];

beforeEach(async () => {
  server = createDraftServer();
  await new Promise<void>((r) => server.http.listen(0, r));
  url = `http://localhost:${(server.http.address() as AddressInfo).port}`;
});

afterEach(async () => {
  clients.splice(0).forEach((c) => c.disconnect());
  await server.close();
});

const client = async (): Promise<Client> => {
  const c: Client = connect(url, { transports: ['websocket'], forceNew: true });
  clients.push(c);
  await new Promise<void>((r) => c.on('connect', () => r()));
  return c;
};

/** Resolves with the next room:state that satisfies the predicate. */
const nextState = (c: Client, pred: (v: RoomView) => boolean = () => true) =>
  new Promise<RoomView>((resolve) => {
    const h = (v: RoomView) => {
      if (pred(v)) {
        c.off('room:state', h);
        resolve(v);
      }
    };
    c.on('room:state', h);
  });

const create = (c: Client, side: 'blue' | 'red' = 'blue', teamName = 'T1') =>
  new Promise<Ack<JoinResult>>((r) => c.emit('room:create', { side, teamName }, r));
const join = (c: Client, roomId: string, token?: string | null) =>
  new Promise<Ack<JoinResult>>((r) => c.emit('room:join', { roomId, token }, r));
const act = (c: Client, type: StepType, championId: string | null) =>
  new Promise<Ack>((r) => c.emit('draft:action', { action: { type, championId } }, r));

async function setup() {
  const blue = await client();
  const red = await client();
  const created = await create(blue);
  if (!created.ok) throw new Error(created.reason);
  const joined = await join(red, created.roomId);
  if (!joined.ok) throw new Error(joined.reason);
  return { blue, red, roomId: created.roomId, blueToken: created.token, redToken: joined.token };
}

describe('rooms', () => {
  it('creator takes the chosen side and the second player gets the other one', async () => {
    const a = await client();
    const created = await create(a, 'red', 'Los Rojos');
    expect(created).toMatchObject({ ok: true, seat: 'red' });
    const b = await client();
    const seen = nextState(b);
    const joined = await join(b, (created as JoinResult).roomId);
    expect(joined).toMatchObject({ ok: true, seat: 'blue' });
    const view = await seen;
    expect(view.names.red).toBe('Los Rojos');
    expect(view.seats.blue).toEqual({ taken: true, online: true });
  });

  it('two simultaneous joins from the same connection keep the seat', async () => {
    const a = await client();
    const created = (await create(a)) as JoinResult;
    const b = await client();
    const [first, second] = await Promise.all([join(b, created.roomId), join(b, created.roomId)]);
    expect(first).toMatchObject({ ok: true, seat: 'red' });
    expect(second).toMatchObject({ ok: true, seat: 'red', token: (first as JoinResult).token });
  });

  it('third person joins as spectator and cannot act', async () => {
    const { roomId } = await setup();
    const spec = await client();
    expect(await join(spec, roomId)).toMatchObject({ ok: true, seat: 'spectator', token: null });
    expect(await act(spec, 'reserve', 'Ahri')).toEqual({ ok: false, reason: 'Los espectadores no pueden actuar.' });
  });

  it('joining is case-insensitive and unknown rooms are rejected', async () => {
    const { roomId } = await setup();
    const c = await client();
    expect((await join(c, roomId.toLowerCase())).ok).toBe(true);
    expect(await join(c, 'NOPE99')).toEqual({ ok: false, reason: 'La sala no existe.' });
  });

  it('a player reclaims the same seat with its token after reconnecting', async () => {
    const { blue, roomId, blueToken } = await setup();
    blue.disconnect();
    const again = await client();
    expect(await join(again, roomId, blueToken)).toMatchObject({ ok: true, seat: 'blue', token: blueToken });
    // a wrong token does not steal a seat
    const intruder = await client();
    expect(await join(intruder, roomId, 'fake-token')).toMatchObject({ seat: 'spectator' });
  });

  it('a spectator can claim a seat only while its player is disconnected', async () => {
    const { red, roomId, redToken } = await setup();
    const spec = await client();
    await join(spec, roomId);
    const claim = () => new Promise<Ack<JoinResult>>((r) => spec.emit('seat:claim', { side: 'red' }, r));
    expect(await claim()).toEqual({ ok: false, reason: 'Ese lado está ocupado por un jugador conectado.' });
    red.disconnect();
    await new Promise((r) => setTimeout(r, 50));
    const claimed = await claim();
    expect(claimed).toMatchObject({ ok: true, seat: 'red' });
    expect((claimed as JoinResult).token).not.toBe(redToken);
    // the old device's token no longer gives the seat back
    const old = await client();
    expect(await join(old, roomId, redToken)).toMatchObject({ seat: 'spectator' });
    // a seated player cannot claim the other side
    const blueAgain = await client();
    expect(await new Promise((r) => blueAgain.emit('seat:claim', { side: 'blue' }, r))).toMatchObject({ ok: false });
    expect(await act(spec, 'reserve', 'Ahri')).toEqual({ ok: false, reason: 'No es tu turno.' }); // now really red
  });

  it('reports presence when a player disconnects', async () => {
    const { blue, red } = await setup();
    const seen = nextState(blue, (v) => !v.seats.red.online);
    red.disconnect();
    const view = await seen;
    expect(view.seats.red).toEqual({ taken: true, online: false });
  });
});

describe('draft over the network', () => {
  it('rejects actions out of turn and syncs valid ones to both players', async () => {
    const { blue, red } = await setup();
    expect(await act(red, 'reserve', 'Zed')).toEqual({ ok: false, reason: 'No es tu turno.' });
    const redSees = nextState(red, (v) => v.draft.step === 1);
    expect(await act(blue, 'reserve', 'Ahri')).toEqual({ ok: true });
    const view = await redSees;
    expect(view.draft.blue.reserved).toBe('Ahri');
    expect(view.log).toEqual([{ id: 1, team: 'blue', step: 0, kind: 'reserve', championId: 'Ahri', at: expect.any(Number) }]);
    // blue cannot act twice in a row, red cannot reserve blue's reserve
    expect((await act(blue, 'reserve', 'Lux')).ok).toBe(false);
    expect((await act(red, 'reserve', 'Ahri')).ok).toBe(false);
  });

  it('plays a complete 22-step draft with both clients in sync', async () => {
    const { blue, red } = await setup();
    const players = { blue, red };
    const blueDone = nextState(blue, (v) => v.draft.step === TOTAL_STEPS);
    const redDone = nextState(red, (v) => v.draft.step === TOTAL_STEPS);
    for (const step of DRAFT_ORDER) {
      const other = step.team === 'blue' ? red : blue;
      expect((await act(other, step.type, `x${step.index}`)).ok).toBe(false); // never the other team's turn
      expect(await act(players[step.team], step.type, `c${step.index}`)).toEqual({ ok: true });
    }
    const [b, r] = await Promise.all([blueDone, redDone]);
    expect(b).toEqual(r);
    expect(b.log).toHaveLength(TOTAL_STEPS);
    expect((await act(blue, 'pick', 'late')).ok).toBe(false);
  });

  it('relays hover only from the team on turn and clears it after acting', async () => {
    const { blue, red } = await setup();
    const seen = nextState(red, (v) => v.hover.blue === 'Ahri');
    red.emit('draft:hover', { championId: 'Zed' }); // ignored: not red's turn
    blue.emit('draft:hover', { championId: 'Ahri' });
    const v = await seen;
    expect(v.hover.red).toBeNull();
    const cleared = nextState(red, (x) => x.draft.step === 1);
    await act(blue, 'reserve', 'Ahri');
    expect((await cleared).hover.blue).toBeNull();
  });

  it('players can rename their own team', async () => {
    const { blue, red } = await setup();
    const renamed = nextState(blue, (v) => v.names.red === 'G2');
    red.emit('team:rename', { name: '  G2  ' });
    expect((await renamed).names).toEqual({ blue: 'T1', red: 'G2' });
  });
});

describe('reset by vote', () => {
  const vote = (c: Client, v: boolean) => new Promise<unknown>((r) => c.emit('room:resetVote', { vote: v }, r));

  it('resets only when both teams vote yes', async () => {
    const { blue, red } = await setup();
    await act(blue, 'reserve', 'Ahri');
    const proposed = nextState(red, (v) => v.resetVotes.blue);
    expect(await vote(blue, true)).toEqual({ ok: true, status: 'pending' });
    const p = await proposed;
    expect(p.draft.step).toBe(1); // nothing reset yet
    expect(p.resetVotes).toEqual({ blue: true, red: false });

    const reset = nextState(blue, (v) => v.draft.step === 0);
    expect(await vote(red, true)).toEqual({ ok: true, status: 'reset' });
    const v = await reset;
    expect(v.draft.blue.reserved).toBeNull();
    expect(v.log).toEqual([]);
    expect(v.resetVotes).toEqual({ blue: false, red: false });
  });

  it('a no vote rejects the proposal and the draft is kept', async () => {
    const { blue, red } = await setup();
    await act(blue, 'reserve', 'Ahri');
    await vote(blue, true);
    expect(await vote(red, false)).toEqual({ ok: true, status: 'cancelled' });
    const later = nextState(blue, (v) => v.draft.step === 2);
    await act(red, 'reserve', 'Zed');
    const v = await later;
    expect(v.resetVotes).toEqual({ blue: false, red: false });
    expect(v.draft.blue.reserved).toBe('Ahri');
  });

  it('a proposal expires when the draft moves on', async () => {
    const { blue, red } = await setup();
    await vote(red, true); // red proposes while blue is on turn
    const moved = nextState(red, (v) => v.draft.step === 1);
    await act(blue, 'reserve', 'Ahri');
    expect((await moved).resetVotes).toEqual({ blue: false, red: false });
    expect(await vote(blue, true)).toEqual({ ok: true, status: 'pending' }); // red's old vote no longer counts
  });

  it('spectators cannot vote; a lone player can reset before a rival joins', async () => {
    const { roomId } = await setup();
    const spec = await client();
    await join(spec, roomId);
    expect(await vote(spec, true)).toEqual({ ok: false, reason: 'Los espectadores no pueden votar.' });

    const solo = await client();
    await create(solo);
    await act(solo, 'reserve', 'Ahri');
    expect(await vote(solo, true)).toEqual({ ok: true, status: 'reset' });
  });
});

describe('allowed origins', () => {
  it('rejects websocket connections from other origins when CLIENT_ORIGIN is set', async () => {
    const strict = createDraftServer({ origins: ['https://ok.example'] });
    await new Promise<void>((r) => strict.http.listen(0, r));
    const port = (strict.http.address() as AddressInfo).port;
    const tryConnect = (origin: string) =>
      new Promise<boolean>((resolve) => {
        const c = connect(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { origin } });
        c.on('connect', () => (c.disconnect(), resolve(true)));
        c.on('connect_error', () => (c.disconnect(), resolve(false)));
      });
    expect(await tryConnect('https://ok.example')).toBe(true);
    expect(await tryConnect('https://evil.example')).toBe(false);
    await strict.close();
  });
});

describe('RoomStore.purge', () => {
  it('drops only idle rooms with nobody connected from memory, and they reload from storage', async () => {
    let now = 0;
    const store = new RoomStore(new MemoryRepo(), () => now);
    const { room: idle } = await store.create('blue', 'A');
    const { room: busy } = await store.create('red', 'B');
    busy.connections.red = 1;
    now = 10_000;
    expect(store.purge(5_000)).toBe(1);
    expect(store.get(idle.id)).toBeUndefined();
    expect(store.get(busy.id)).toBe(busy);
    const reloaded = await store.load(idle.id);
    expect(reloaded?.names.blue).toBe('A');
  });
});

/** Plays every step of the current draft; champions are `${prefix}${index}`, reserves skipped. */
async function playFull(blue: Client, red: Client, prefix: string) {
  const players = { blue, red };
  for (const step of DRAFT_ORDER) {
    const r = await act(players[step.team], step.type, step.type === 'reserve' ? null : `${prefix}${step.index}`);
    if (!r.ok) throw new Error(`step ${step.index}: ${r.reason}`);
  }
}

/** Current room state as seen by a fresh spectator. */
async function snapshot(roomId: string): Promise<RoomView> {
  const c = await client();
  const state = new Promise<RoomView>((r) => c.once('room:state', r));
  await join(c, roomId);
  return state;
}

const NAMES = ['Ana', 'Beto', 'Caro', 'Dani', 'Eli', 'Fede', 'Gabi', 'Hugo', 'Iris', 'Juan'];
const shuffle = (c: Client, names: unknown) => new Promise<Ack>((r) => c.emit('teams:shuffle', { names: names as string[] }, r));
const nextDraft = (c: Client) => new Promise<Ack>((r) => c.emit('draft:next', r));
const listHistory = (c: Client, roomId: string) =>
  new Promise<Ack<{ drafts: DraftSummary[] }>>((r) => c.emit('history:list', { roomId }, r));
const getHistory = (c: Client, roomId: string, number: number) =>
  new Promise<Ack<{ draft: DraftRecord }>>((r) => c.emit('history:get', { roomId, number }, r));

describe('reserves over the network', () => {
  it('only the owner can pick its reserve and the rival cannot ban it', async () => {
    const { blue, red } = await setup();
    await act(blue, 'reserve', 'Ahri');
    await act(red, 'reserve', null); // red skips
    expect(await act(blue, 'ban', 'Ahri')).toEqual({ ok: false, reason: 'No se puede banear un campeón reservado.' });
    for (const [c, id] of [[blue, 'b1'], [red, 'b2'], [blue, 'b3'], [red, 'b4'], [blue, 'b5'], [red, 'b6']] as const) await act(c, 'ban', id);
    expect(await act(blue, 'pick', 'p1')).toEqual({ ok: true });
    expect(await act(red, 'pick', 'Ahri')).toEqual({ ok: false, reason: 'Ese campeón está reservado por el otro equipo.' });
  });
});

describe('series history and locks', () => {
  it('saves a finished draft with every detail', async () => {
    const { blue, red, roomId } = await setup();
    expect(await shuffle(blue, NAMES)).toEqual({ ok: true });
    await playFull(blue, red, 'c');
    const list = await listHistory(red, roomId);
    expect(list.ok && list.drafts.map((d) => d.number)).toEqual([1]);
    const got = await getHistory(red, roomId, 1);
    if (!got.ok) throw new Error(got.reason);
    const d = got.draft;
    expect(Date.parse(d.finishedAt)).not.toBeNaN();
    expect(d.teams.blue.name).toBe('T1');
    expect(d.teams.blue.picks).toEqual(['c8', 'c11', 'c12', 'c19', 'c20']);
    expect(d.teams.red.bans).toEqual(['c3', 'c5', 'c7', 'c14', 'c16']);
    expect(d.teams.blue.reserved).toBeNull();
    expect([...d.teams.blue.players, ...d.teams.red.players].sort()).toEqual([...NAMES].sort());
    expect(d.log).toHaveLength(TOTAL_STEPS);
    expect(d.log.map((e) => e.step)).toEqual(DRAFT_ORDER.map((s) => s.index)); // chronological
    expect(d.lockedForNext).toHaveLength(10);
    expect(d.lockedAtStart).toEqual([]);
  });

  it('next draft locks the previous picks (not bans, not unpicked reserves)', async () => {
    const { blue, red, roomId } = await setup();
    // draft 1: blue reserves Ahri but never picks it
    await act(blue, 'reserve', 'Ahri');
    await act(red, 'reserve', null);
    const players = { blue, red };
    for (const step of DRAFT_ORDER.slice(2)) await act(players[step.team], step.type, `c${step.index}`);

    expect(await nextDraft(blue)).toEqual({ ok: true });
    const v = await snapshot(roomId);
    expect(v.draftNumber).toBe(2);
    expect([...v.draft.locked].sort()).toEqual(['c8', 'c11', 'c12', 'c19', 'c20', 'c9', 'c10', 'c13', 'c18', 'c21'].sort());
    expect(v.draft.locked).not.toContain('Ahri'); // unpicked reserve
    expect(v.draft.locked).not.toContain('c2'); // a ban

    // locked champions cannot be reserved; banned or unpicked-reserve ones are free again
    expect(await act(blue, 'reserve', 'c8')).toMatchObject({ ok: false });
    expect(await act(blue, 'reserve', 'Ahri')).toEqual({ ok: true });
    expect(await act(red, 'reserve', 'c2')).toEqual({ ok: true });

    // draft 2 picks replace the locks for draft 3
    await act(blue, 'ban', 'z0');
    const rest = DRAFT_ORDER.slice(3);
    for (const step of rest) await act(players[step.team], step.type, `d${step.index}`);
    await nextDraft(red);
    const d2 = await getHistory(blue, roomId, 2);
    if (!d2.ok) throw new Error(d2.reason);
    expect(d2.draft.lockedAtStart).toHaveLength(10);
    const v3 = await snapshot(roomId);
    expect(v3.draftNumber).toBe(3);
    expect([...v3.draft.locked].sort()).toEqual([...d2.draft.lockedForNext].sort());
    expect(v3.draft.locked).not.toContain('c8');
  });

  it('cannot start the next draft before finishing, nor as spectator', async () => {
    const { blue, roomId } = await setup();
    expect(await nextDraft(blue)).toEqual({ ok: false, reason: 'El draft actual todavía no terminó.' });
    const spec = await client();
    await join(spec, roomId);
    expect(await nextDraft(spec)).toMatchObject({ ok: false });
  });

  it('a reset draft is not saved and keeps the current locks', async () => {
    const { blue, red, roomId } = await setup();
    await playFull(blue, red, 'c');
    await nextDraft(blue);
    await act(blue, 'reserve', null);
    const vote = (c: Client) => new Promise((r) => c.emit('room:resetVote', { vote: true }, r));
    await vote(blue);
    await vote(red);
    const list = await listHistory(blue, roomId);
    expect(list.ok && list.drafts).toHaveLength(1);
    const v = await snapshot(roomId);
    expect(v.draft.step).toBe(0);
    expect(v.draft.locked).toHaveLength(10);
  });
});

describe('team shuffle', () => {
  it('splits 10 names into 5 and 5 and shows it to both teams', async () => {
    const { blue, red } = await setup();
    const seen = nextState(red, (v) => v.roster !== null);
    expect(await shuffle(blue, NAMES)).toEqual({ ok: true });
    const { roster, lastNames } = await seen;
    expect(roster!.blue).toHaveLength(5);
    expect(roster!.red).toHaveLength(5);
    expect([...roster!.blue, ...roster!.red].sort()).toEqual([...NAMES].sort());
    expect(lastNames).toEqual(NAMES);
  });

  it('rejects bad input, spectators and shuffles after the draft started', async () => {
    const { blue, red, roomId } = await setup();
    expect(await shuffle(blue, NAMES.slice(0, 9))).toMatchObject({ ok: false });
    expect(await shuffle(blue, [...NAMES.slice(0, 9), 'ana'])).toEqual({ ok: false, reason: 'Hay nombres repetidos.' });
    expect(await shuffle(blue, [...NAMES.slice(0, 9), '  '])).toMatchObject({ ok: false });
    const spec = await client();
    await join(spec, roomId);
    expect(await shuffle(spec, NAMES)).toMatchObject({ ok: false });
    await act(blue, 'reserve', null);
    expect(await shuffle(red, NAMES)).toEqual({ ok: false, reason: 'El sorteo solo se puede hacer antes de empezar el draft.' });
  });
});

describe('persistence', () => {
  it('a restarted server restores rooms, seats, the current draft and the history', async () => {
    const repo = new MemoryRepo();
    const first = createDraftServer({ repo });
    await new Promise<void>((r) => first.http.listen(0, r));
    const url1 = `http://localhost:${(first.http.address() as AddressInfo).port}`;
    const c1: Client = connect(url1, { transports: ['websocket'], forceNew: true });
    const c2: Client = connect(url1, { transports: ['websocket'], forceNew: true });
    const created = (await create(c1)) as JoinResult;
    const joined = (await join(c2, created.roomId)) as JoinResult;
    await playFull(c1, c2, 'c');
    await nextDraft(c1);
    await act(c1, 'reserve', 'Ahri');
    await new Promise((r) => setTimeout(r, 50)); // let the last save land
    c1.disconnect();
    c2.disconnect();
    await first.close();

    // "server woke up": new process, same database
    const second = createDraftServer({ repo });
    await new Promise<void>((r) => second.http.listen(0, r));
    const c3: Client = connect(`http://localhost:${(second.http.address() as AddressInfo).port}`, { transports: ['websocket'], forceNew: true });
    clients.push(c3);
    const state = new Promise<RoomView>((r) => c3.once('room:state', r));
    expect(await join(c3, created.roomId, joined.token)).toMatchObject({ ok: true, seat: 'red' });
    const v = await state;
    expect(v.draftNumber).toBe(2);
    expect(v.draft.blue.reserved).toBe('Ahri');
    expect(v.draft.locked).toHaveLength(10);
    expect(v.savedDrafts).toBe(1);
    const list = await listHistory(c3, created.roomId);
    expect(list.ok && list.drafts).toHaveLength(1);
    await second.close();
  });
});
