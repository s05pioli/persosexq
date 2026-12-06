export type Team = 'blue' | 'red';
/** reserve = optional: only the reserving team may later pick that champion. */
export type StepType = 'reserve' | 'ban' | 'pick';

export const TEAMS: readonly Team[] = ['blue', 'red'];
export const otherTeam = (team: Team): Team => (team === 'blue' ? 'red' : 'blue');

export interface DraftStep {
  /** 0-based position in the draft order. */
  index: number;
  team: Team;
  type: StepType;
  /** 0-based slot within the team's bans or picks (always 0 for reserve). */
  slot: number;
  phase: 0 | 1 | 2;
}

export interface TeamDraft {
  /** Reserved champion (null when not reserved or the team skipped it). */
  reserved: string | null;
  bans: (string | null)[];
  picks: (string | null)[];
}

export interface DraftState {
  /** Index of the current step; equals TOTAL_STEPS when the draft is complete. */
  step: number;
  blue: TeamDraft;
  red: TeamDraft;
  /** Champions picked in the previous draft of the series: nobody can use them now. */
  locked: string[];
}

export interface DraftAction {
  type: StepType;
  /** null only for a skipped reserve ("no reservar"). */
  championId: string | null;
}

export type ValidationResult = { ok: true } | { ok: false; reason: string };

export interface LogEntry {
  id: number;
  team: Team;
  /** Step index (0-based) the action filled. */
  step: number;
  kind: StepType;
  championId: string | null;
  /** Epoch milliseconds. */
  at: number;
}
