import { randomInt, randomUUID } from 'node:crypto';
import {
  applyDraftAction,
  createInitialDraft,
  getStep,
  isComplete,
  MAX_NAME_LENGTH,
  otherTeam,
  picksOf,
  ROOM_ID_LENGTH,
  ROSTER_SIZE,
  TEAMS,
  validate,
  type Ack,
  type DraftAction,
  type DraftRecord,
  type ResetVoteResult,
  type RoomView,
  type Seat,
  type Team,
} from '@draft/shared';
import type { Repo, StoredRoom } from './repo';

/** A room is a series of drafts between two teams. */
export interface Room extends StoredRoom {
  /** Number of open connections per seat (a player may have several tabs). */
  connections: Record<Team, number>;
  hover: Record<Team, string | null>;
  resetVotes: Record<Team, boolean>;
  lastActivity: number;
  /** Serializes writes so a slow save never overwrites a newer one. */
  saving: Promise<void>;
}

const ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export const DEFAULT_NAMES: Record<Team, string> = { blue: 'Blue Side', red: 'Red Side' };

export const cleanName = (name: unknown, fallback: string) =>
  typeof name === 'string' && name.trim() ? name.trim().slice(0, MAX_NAME_LENGTH) : fallback;

export const isTeam = (v: unknown): v is Team => v === 'blue' || v === 'red';

const fail = (reason: string) => ({ ok: false as const, reason });

export class RoomStore {
  private rooms = new Map<string, Room>();

  constructor(
    private repo: Repo,
    private now: () => number = Date.now,
  ) {}

  get size() {
    return this.rooms.size;
  }

  private normalizeId = (id: unknown) => (typeof id === 'string' ? id.trim().toUpperCase() : '');

  /** Cached room only (rooms the server currently has in memory). */
  get(id: unknown): Room | undefined {
    return this.rooms.get(this.normalizeId(id));
  }

  /** Cached room, or loads it from storage (e.g. after the server slept). */
  async load(id: unknown): Promise<Room | undefined> {
    const key = this.normalizeId(id);
    if (!key) return undefined;
    const cached = this.rooms.get(key);
    if (cached) return cached;
    const stored = await this.repo.loadRoom(key);
    if (!stored) return undefined;
    // Another request may have loaded it while we awaited.
    const again = this.rooms.get(key);
    if (again) return again;
    const room: Room = {
      ...stored,
      connections: { blue: 0, red: 0 },
      hover: { blue: null, red: null },
      resetVotes: { blue: false, red: false },
      lastActivity: this.now(),
      saving: Promise.resolve(),
    };
    this.rooms.set(key, room);
    return room;
  }

  async create(side: Team, teamName: unknown): Promise<{ room: Room; token: string }> {
    let id: string;
    do {
      id = Array.from({ length: ROOM_ID_LENGTH }, () => ID_ALPHABET[randomInt(ID_ALPHABET.length)]).join('');
    } while (this.rooms.has(id) || (await this.repo.loadRoom(id)));
    const token = randomUUID();
    const nowIso = new Date(this.now()).toISOString();
    const room: Room = {
      id,
      draftNumber: 1,
      draft: createInitialDraft(),
      log: [],
      names: { ...DEFAULT_NAMES, [side]: cleanName(teamName, DEFAULT_NAMES[side]) },
      tokens: { blue: null, red: null, [side]: token },
      roster: null,
      lastNames: [],
      nextLogId: 1,
      savedDrafts: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
      connections: { blue: 0, red: 0 },
      hover: { blue: null, red: null },
      resetVotes: { blue: false, red: false },
      lastActivity: this.now(),
      saving: Promise.resolve(),
    };
    this.rooms.set(id, room);
    await this.persist(room);
    return { room, token };
  }

  /** Reclaims a seat by token, else takes a free seat, else joins as spectator. */
  join(room: Room, token: unknown): { seat: Seat; token: string | null } {
    this.touch(room);
    const owned = TEAMS.find((t) => typeof token === 'string' && room.tokens[t] === token);
    if (owned) return { seat: owned, token: token as string };
    const free = TEAMS.find((t) => room.tokens[t] === null);
    if (free) {
      const fresh = randomUUID();
      room.tokens[free] = fresh;
      this.persist(room);
      return { seat: free, token: fresh };
    }
    return { seat: 'spectator', token: null };
  }

  /** Gives `side` to a new owner when nobody is connected on it; the old token stops working. */
  claim(room: Room, side: Team): { ok: true; token: string } | { ok: false; reason: string } {
    if (room.connections[side] > 0) return fail('Ese lado está ocupado por un jugador conectado.');
    const token = randomUUID();
    room.tokens[side] = token;
    this.persist(room);
    return { ok: true, token };
  }

  /** Applies a draft action; when it completes the draft, stores it in the history. */
  async act(room: Room, seat: Seat, action: DraftAction): Promise<Ack<{ finished: boolean }>> {
    if (seat === 'spectator') return fail('Los espectadores no pueden actuar.');
    if (!action || typeof action !== 'object') return fail('Acción inválida.');
    const result = validate(room.draft, action, seat);
    if (!result.ok) return result;
    const step = getStep(room.draft.step)!;
    room.draft = applyDraftAction(room.draft, action);
    room.log.push({ id: room.nextLogId++, team: seat, step: step.index, kind: step.type, championId: action.championId ?? null, at: this.now() });
    room.hover[seat] = null;
    room.resetVotes = { blue: false, red: false }; // a proposal is about the draft as it was
    const finished = isComplete(room.draft);
    if (finished) {
      room.savedDrafts = Math.max(room.savedDrafts, room.draftNumber);
      await this.repo.saveDraft(this.record(room));
    }
    await this.persist(room);
    return { ok: true, finished };
  }

  /** Snapshot of the current (finished) draft for the history. */
  record(room: Room): DraftRecord {
    const team = (t: Team) => ({
      name: room.names[t],
      reserved: room.draft[t].reserved,
      picks: room.draft[t].picks.filter((p): p is string => Boolean(p)),
      bans: room.draft[t].bans.filter((p): p is string => Boolean(p)),
      players: room.roster?.[t] ?? [],
    });
    return {
      roomId: room.id,
      number: room.draftNumber,
      finishedAt: new Date(this.now()).toISOString(),
      teams: { blue: team('blue'), red: team('red') },
      lockedAtStart: [...room.draft.locked],
      lockedForNext: picksOf(room.draft),
      log: room.log.map((e) => ({ ...e })),
    };
  }

  /** Starts the next draft of the series: last draft's picks become locks. */
  next(room: Room, seat: Seat): Ack {
    if (seat === 'spectator') return fail('Los espectadores no pueden iniciar un draft.');
    if (!isComplete(room.draft)) return fail('El draft actual todavía no terminó.');
    room.draft = createInitialDraft(picksOf(room.draft));
    room.draftNumber += 1;
    room.log = [];
    room.roster = null;
    room.hover = { blue: null, red: null };
    room.resetVotes = { blue: false, red: false };
    this.persist(room);
    return { ok: true };
  }

  /** Randomly splits 10 names into Blue 5 / Red 5. Only before the first action of a draft. */
  shuffle(room: Room, seat: Seat, names: unknown): Ack {
    if (seat === 'spectator') return fail('Los espectadores no pueden sortear.');
    if (room.log.length > 0) return fail('El sorteo solo se puede hacer antes de empezar el draft.');
    if (!Array.isArray(names) || names.length !== ROSTER_SIZE) return fail(`Escribe exactamente ${ROSTER_SIZE} nombres.`);
    const clean = names.map((n) => (typeof n === 'string' ? n.trim().slice(0, MAX_NAME_LENGTH) : ''));
    if (clean.some((n) => !n)) return fail(`Completa los ${ROSTER_SIZE} nombres.`);
    if (new Set(clean.map((n) => n.toLowerCase())).size !== clean.length) return fail('Hay nombres repetidos.');
    const order = [...clean];
    for (let i = order.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    const half = ROSTER_SIZE / 2;
    room.roster = { names: clean, blue: order.slice(0, half), red: order.slice(half) };
    room.lastNames = clean;
    this.persist(room);
    return { ok: true };
  }

  rename(room: Room, seat: Team, name: unknown) {
    room.names[seat] = cleanName(name, room.names[seat]);
    this.persist(room);
  }

  /**
   * Records a reset vote. The draft resets only when both teams vote yes
   * (or when the other side has no player yet, since nobody can object).
   * A "no" from either team cancels the proposal. Locks and roster are kept.
   */
  voteReset(room: Room, seat: Seat, vote: boolean): Ack<ResetVoteResult> {
    if (seat === 'spectator') return fail('Los espectadores no pueden votar.');
    this.touch(room);
    if (!vote) {
      room.resetVotes = { blue: false, red: false };
      return { ok: true, status: 'cancelled' };
    }
    room.resetVotes[seat] = true;
    const rival = otherTeam(seat);
    if (room.resetVotes[rival] || room.tokens[rival] === null) {
      this.reset(room);
      return { ok: true, status: 'reset' };
    }
    return { ok: true, status: 'pending' };
  }

  reset(room: Room) {
    room.draft = createInitialDraft(room.draft.locked);
    room.log = [];
    room.hover = { blue: null, red: null };
    room.resetVotes = { blue: false, red: false };
    this.persist(room);
  }

  touch(room: Room) {
    room.lastActivity = this.now();
  }

  /** Saves the durable part of the room, in order. Errors are logged, never thrown. */
  persist(room: Room): Promise<void> {
    this.touch(room);
    room.updatedAt = new Date(this.now()).toISOString();
    const snapshot: StoredRoom = structuredClone({
      id: room.id,
      draftNumber: room.draftNumber,
      draft: room.draft,
      log: room.log,
      names: room.names,
      tokens: room.tokens,
      roster: room.roster,
      lastNames: room.lastNames,
      nextLogId: room.nextLogId,
      savedDrafts: room.savedDrafts,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    });
    room.saving = room.saving
      .then(() => this.repo.saveRoom(snapshot))
      .catch((err) => console.error(`No se pudo guardar la sala ${room.id}:`, err));
    return room.saving;
  }

  /** Drops idle rooms with nobody connected from memory (they stay in storage). */
  purge(maxIdleMs: number): number {
    const limit = this.now() - maxIdleMs;
    let removed = 0;
    for (const [id, room] of this.rooms) {
      const online = room.connections.blue + room.connections.red > 0;
      if (!online && room.lastActivity < limit) {
        this.rooms.delete(id);
        removed++;
      }
    }
    return removed;
  }
}

export function toView(room: Room): RoomView {
  return {
    id: room.id,
    draftNumber: room.draftNumber,
    draft: room.draft,
    log: room.log,
    names: room.names,
    seats: {
      blue: { taken: room.tokens.blue !== null, online: room.connections.blue > 0 },
      red: { taken: room.tokens.red !== null, online: room.connections.red > 0 },
    },
    hover: room.hover,
    resetVotes: room.resetVotes,
    roster: room.roster,
    lastNames: room.lastNames,
    savedDrafts: room.savedDrafts,
  };
}
