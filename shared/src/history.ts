import type { LogEntry, Team } from './types';

export interface Roster {
  /** The 10 names that were shuffled. */
  names: string[];
  blue: string[];
  red: string[];
}

export interface TeamResult {
  name: string;
  reserved: string | null;
  picks: string[];
  bans: string[];
  players: string[];
}

/** A finished draft as stored permanently in the series history. */
export interface DraftRecord {
  roomId: string;
  number: number;
  /** ISO date-time. */
  finishedAt: string;
  teams: Record<Team, TeamResult>;
  /** Champions this draft started with locked (picks of the previous draft). */
  lockedAtStart: string[];
  /** Champions locked for the next draft (this draft's picks). */
  lockedForNext: string[];
  /** Every action in chronological order. */
  log: LogEntry[];
}

export interface DraftSummary {
  number: number;
  finishedAt: string;
  names: Record<Team, string>;
  picks: Record<Team, string[]>;
}

export const summarize = (r: DraftRecord): DraftSummary => ({
  number: r.number,
  finishedAt: r.finishedAt,
  names: { blue: r.teams.blue.name, red: r.teams.red.name },
  picks: { blue: r.teams.blue.picks, red: r.teams.red.picks },
});
