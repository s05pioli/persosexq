import { createServer, type Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { getStep, summarize, type ClientToServerEvents, type Seat, type ServerToClientEvents } from '@draft/shared';
import { MemoryRepo, type Repo } from './repo';
import { isTeam, RoomStore, toView, type Room } from './rooms';

interface SocketData {
  roomId: string | null;
  seat: Seat;
}

type DraftSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type DraftIo = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

export interface DraftServerOptions {
  /** Allowed browser origins (CORS). Empty → any origin. */
  origins?: string[];
  maxIdleMs?: number;
  /** Where rooms and finished drafts are stored. Defaults to memory. */
  repo?: Repo;
}

const STORAGE_ERROR = 'No se pudo guardar en la base de datos. Intenta de nuevo.';

export function createDraftServer({ origins = [], maxIdleMs = 6 * 60 * 60 * 1000, repo = new MemoryRepo() }: DraftServerOptions = {}) {
  const store = new RoomStore(repo);

  const http: HttpServer = createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ ok: true, rooms: store.size }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('LoL Online Draft server');
  });

  const io: DraftIo = new Server(http, {
    cors: { origin: origins.length ? origins : true },
    // CORS headers don't cover raw WebSocket upgrades, so check the Origin header for every transport.
    allowRequest: (req, cb) => cb(null, !origins.length || origins.includes(req.headers.origin ?? '')),
    pingInterval: 20000,
  });

  const broadcast = (room: Room) => io.to(room.id).emit('room:state', toView(room));
  const notice = (room: Room, message: string, tone: Parameters<ServerToClientEvents['room:notice']>[0]['tone']) =>
    io.to(room.id).emit('room:notice', { message, tone });

  const leaveCurrent = (socket: DraftSocket) => {
    const { roomId, seat } = socket.data;
    if (!roomId) return;
    socket.leave(roomId);
    const room = store.get(roomId);
    socket.data.roomId = null;
    if (!room) return;
    if (seat !== 'spectator') {
      room.connections[seat] = Math.max(0, room.connections[seat] - 1);
      if (room.connections[seat] === 0) room.hover[seat] = null;
    }
    broadcast(room);
  };

  const enter = (socket: DraftSocket, room: Room, seat: Seat) => {
    leaveCurrent(socket);
    socket.data.roomId = room.id;
    socket.data.seat = seat;
    socket.join(room.id);
    if (seat !== 'spectator') room.connections[seat]++;
    broadcast(room);
  };

  const currentRoom = (socket: DraftSocket) => store.get(socket.data.roomId);

  io.on('connection', (socket: DraftSocket) => {
    socket.data.roomId = null;
    socket.data.seat = 'spectator';
    const safeAck = <T>(ack: unknown): ((r: T) => void) => (typeof ack === 'function' ? (ack as (r: T) => void) : () => {});

    socket.on('room:create', async (p, ack) => {
      const reply = safeAck(ack);
      if (!isTeam(p?.side)) return reply({ ok: false, reason: 'Elige un lado válido.' });
      try {
        const { room, token } = await store.create(p.side, p.teamName);
        enter(socket, room, p.side);
        reply({ ok: true, roomId: room.id, seat: p.side, token });
      } catch (err) {
        console.error(err);
        reply({ ok: false, reason: STORAGE_ERROR });
      }
    });

    socket.on('room:join', async (p, ack) => {
      const reply = safeAck(ack);
      let room: Room | undefined;
      try {
        room = await store.load(p?.roomId);
      } catch (err) {
        console.error(err);
        return reply({ ok: false, reason: STORAGE_ERROR });
      }
      if (!room) return reply({ ok: false, reason: 'La sala no existe.' });
      // A connection that already holds a seat here keeps it (duplicate/racing joins).
      const held = socket.data.roomId === room.id ? socket.data.seat : 'spectator';
      if (held !== 'spectator' && room.tokens[held]) {
        return reply({ ok: true, roomId: room.id, seat: held, token: room.tokens[held] });
      }
      const { seat, token } = store.join(room, p?.token);
      enter(socket, room, seat);
      reply({ ok: true, roomId: room.id, seat, token });
      if (seat !== 'spectator') socket.to(room.id).emit('room:notice', { message: `${room.names[seat]} se conectó`, tone: seat });
    });

    socket.on('seat:claim', (p, ack) => {
      const reply = safeAck(ack);
      const room = currentRoom(socket);
      if (!room) return reply({ ok: false, reason: 'No estás en una sala.' });
      if (!isTeam(p?.side)) return reply({ ok: false, reason: 'Elige un lado válido.' });
      // Only spectators may claim, so one player can never control both teams.
      if (socket.data.seat !== 'spectator') return reply({ ok: false, reason: 'Ya juegas en esta sala.' });
      const result = store.claim(room, p.side);
      if (!result.ok) return reply(result);
      enter(socket, room, p.side);
      reply({ ok: true, roomId: room.id, seat: p.side, token: result.token });
      socket.to(room.id).emit('room:notice', { message: `${room.names[p.side]} se conectó desde otro dispositivo`, tone: p.side });
    });

    socket.on('draft:action', async (p, ack) => {
      const reply = safeAck(ack);
      const room = currentRoom(socket);
      if (!room) return reply({ ok: false, reason: 'No estás en una sala.' });
      // Clients announce applied actions from the log (they know champion display names).
      try {
        const result = await store.act(room, socket.data.seat, p?.action);
        reply(result.ok ? { ok: true } : result);
        if (!result.ok) return;
        broadcast(room);
        if (result.finished) notice(room, `Draft ${room.draftNumber} terminado y guardado en el historial`, 'success');
      } catch (err) {
        console.error(err);
        broadcast(room);
        reply({ ok: false, reason: STORAGE_ERROR });
      }
    });

    socket.on('draft:next', (ack) => {
      const reply = safeAck(ack);
      const room = currentRoom(socket);
      if (!room) return reply({ ok: false, reason: 'No estás en una sala.' });
      const result = store.next(room, socket.data.seat);
      reply(result);
      if (!result.ok) return;
      broadcast(room);
      notice(room, `Empieza el Draft ${room.draftNumber}: los picks del anterior quedan bloqueados`, 'gold');
    });

    socket.on('teams:shuffle', (p, ack) => {
      const reply = safeAck(ack);
      const room = currentRoom(socket);
      if (!room) return reply({ ok: false, reason: 'No estás en una sala.' });
      const result = store.shuffle(room, socket.data.seat, p?.names);
      reply(result);
      if (!result.ok) return;
      broadcast(room);
      notice(room, 'Equipos sorteados', 'gold');
    });

    socket.on('draft:hover', (p) => {
      const room = currentRoom(socket);
      const seat = socket.data.seat;
      if (!room || seat === 'spectator' || getStep(room.draft.step)?.team !== seat) return;
      const id = typeof p?.championId === 'string' ? p.championId.slice(0, 40) : null;
      if (room.hover[seat] === id) return;
      room.hover[seat] = id;
      broadcast(room);
    });

    socket.on('team:rename', (p) => {
      const room = currentRoom(socket);
      const seat = socket.data.seat;
      if (!room || seat === 'spectator') return;
      store.rename(room, seat, p?.name);
      broadcast(room);
    });

    socket.on('room:resetVote', (p, ack) => {
      const reply = safeAck(ack);
      const room = currentRoom(socket);
      const seat = socket.data.seat;
      if (!room) return reply({ ok: false, reason: 'No estás en una sala.' });
      const hadProposal = room.resetVotes.blue || room.resetVotes.red;
      const result = store.voteReset(room, seat, p?.vote === true);
      reply(result);
      if (!result.ok || seat === 'spectator') return;
      broadcast(room);
      const name = room.names[seat];
      const message =
        result.status === 'reset'
          ? 'Draft reiniciado por votación de ambos equipos'
          : result.status === 'pending'
            ? `${name} propone reiniciar el draft`
            : hadProposal
              ? `${name} canceló/rechazó el reinicio`
              : null;
      if (message) notice(room, message, result.status === 'reset' ? 'info' : 'gold');
    });

    socket.on('history:list', async (p, ack) => {
      const reply = safeAck(ack);
      try {
        const room = await store.load(p?.roomId);
        if (!room) return reply({ ok: false, reason: 'La sala no existe.' });
        const drafts = await repo.listDrafts(room.id);
        reply({ ok: true, drafts: drafts.map(summarize) });
      } catch (err) {
        console.error(err);
        reply({ ok: false, reason: 'No se pudo leer el historial.' });
      }
    });

    socket.on('history:get', async (p, ack) => {
      const reply = safeAck(ack);
      try {
        const room = await store.load(p?.roomId);
        if (!room) return reply({ ok: false, reason: 'La sala no existe.' });
        const draft = await repo.getDraft(room.id, Number(p?.number));
        if (!draft) return reply({ ok: false, reason: 'Ese draft no existe.' });
        reply({ ok: true, draft });
      } catch (err) {
        console.error(err);
        reply({ ok: false, reason: 'No se pudo leer el historial.' });
      }
    });

    socket.on('disconnect', () => leaveCurrent(socket));
  });

  const purgeTimer = setInterval(() => store.purge(maxIdleMs), 15 * 60 * 1000);
  purgeTimer.unref();

  return {
    http,
    io,
    store,
    repo,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(purgeTimer);
        io.close(() => resolve());
      }),
  };
}
