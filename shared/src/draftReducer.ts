import { BANS_PER_TEAM, getStep, PICKS_PER_TEAM } from './draftOrder';
import { validate } from './rules';
import type { DraftAction, DraftState, TeamDraft } from './types';

const emptyTeam = (): TeamDraft => ({
  reserved: null,
  bans: Array(BANS_PER_TEAM).fill(null),
  picks: Array(PICKS_PER_TEAM).fill(null),
});

/** @param locked champions picked in the previous draft of the series. */
export const createInitialDraft = (locked: string[] = []): DraftState => ({
  step: 0,
  blue: emptyTeam(),
  red: emptyTeam(),
  locked: [...locked],
});

/**
 * Applies a valid action and returns a new state. Invalid actions return the
 * same state reference, so callers can detect a no-op with `===`.
 */
export function applyDraftAction(state: DraftState, action: DraftAction): DraftState {
  if (!validate(state, action).ok) return state;
  const step = getStep(state.step)!;
  const team = state[step.team];
  let next: TeamDraft;
  if (step.type === 'reserve') {
    next = { ...team, reserved: action.championId };
  } else {
    const key = step.type === 'ban' ? 'bans' : 'picks';
    const slots = [...team[key]];
    slots[step.slot] = action.championId;
    next = { ...team, [key]: slots };
  }
  return { ...state, step: state.step + 1, [step.team]: next };
}

/** All picks of a draft: they become the locks of the next draft. */
export const picksOf = (state: DraftState): string[] =>
  [...state.blue.picks, ...state.red.picks].filter((p): p is string => Boolean(p));
