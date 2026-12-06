import type { DraftRecord, DraftSummary, Roster } from './history';
import type { DraftAction, DraftState, LogEntry, Team } from './types';

/** Socket.IO contract shared by server and client. */

export type Seat = Team | 'spectator';

export interface SeatInfo {
  taken: boolean;
  online: boolean;
}

export interface RoomView {
  id: string;
  /** 1-based number of the current draft in this series. */
  draftNumber: number;
  draft: DraftState;
  log: LogEntry[];
  names: Record<Team, string>;
  seats: Record<Team, SeatInfo>;
  /** Champion each team is currently considering (ephemeral preview). */
  hover: Record<Team, string | null>;
  /** Teams that voted to reset the draft; it resets once both have voted. */
  resetVotes: Record<Team, boolean>;
  /** Result of the 10-name shuffle for this draft, if done. */
  roster: Roster | null;
  /** Names of the last shuffle, to prefill the next one. */
  lastNames: string[];
  /** Number of drafts already saved in the history. */
  savedDrafts: number;
}

export type ResetVoteResult = { status: 'pending' | 'reset' | 'cancelled' };

export type Ack<T extends object = object> = ({ ok: true } & T) | { ok: false; reason: string };

export interface JoinResult {
  roomId: string;
  seat: Seat;
  /** Secret that lets this browser reclaim its seat after a reload; null for spectators. */
  token: string | null;
}

export type NoticeTone = 'info' | 'success' | 'error' | 'blue' | 'red' | 'gold';

export interface ClientToServerEvents {
  'room:create': (p: { side: Team; teamName: string }, ack: (r: Ack<JoinResult>) => void) => void;
  'room:join': (p: { roomId: string; token?: string | null }, ack: (r: Ack<JoinResult>) => void) => void;
  /** Take a seat that is free or whose player is disconnected (e.g. switching devices). */
  'seat:claim': (p: { side: Team }, ack: (r: Ack<JoinResult>) => void) => void;
  'draft:action': (p: { action: DraftAction }, ack: (r: Ack) => void) => void;
  'draft:hover': (p: { championId: string | null }) => void;
  /** Starts the next draft of the series once the current one is finished. */
  'draft:next': (ack: (r: Ack) => void) => void;
  /** Randomly splits 10 player names into Blue 5 / Red 5 (before the first action). */
  'teams:shuffle': (p: { names: string[] }, ack: (r: Ack) => void) => void;
  'team:rename': (p: { name: string }) => void;
  /** vote=true proposes/accepts a reset, vote=false withdraws or rejects it. */
  'room:resetVote': (p: { vote: boolean }, ack: (r: Ack<ResetVoteResult>) => void) => void;
  'history:list': (p: { roomId: string }, ack: (r: Ack<{ drafts: DraftSummary[] }>) => void) => void;
  'history:get': (p: { roomId: string; number: number }, ack: (r: Ack<{ draft: DraftRecord }>) => void) => void;
}

export interface ServerToClientEvents {
  'room:state': (view: RoomView) => void;
  'room:notice': (n: { message: string; tone: NoticeTone }) => void;
}

export const MAX_NAME_LENGTH = 24;
export const ROOM_ID_LENGTH = 6;
export const ROSTER_SIZE = 10;
