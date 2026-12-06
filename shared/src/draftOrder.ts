import type { DraftStep, StepType, Team } from './types';

type RawStep = [Team, StepType, 0 | 1 | 2];
const A: Team = 'blue'; // team that starts
const B: Team = 'red';

/**
 * Each team: optional reserve, 3 bans, 3 picks, 2 bans, 2 picks.
 * Turns alternate; picks go in 1-2-2-1 / 1-2-1 blocks and team B opens phase 2.
 */
const RAW_ORDER: RawStep[] = [
  // Optional reserves
  [A, 'reserve', 0], [B, 'reserve', 0],
  // Phase 1 — 3 bans each
  [A, 'ban', 1], [B, 'ban', 1], [A, 'ban', 1], [B, 'ban', 1], [A, 'ban', 1], [B, 'ban', 1],
  // Phase 1 — 3 picks each (A1, B2, A2, B1)
  [A, 'pick', 1], [B, 'pick', 1], [B, 'pick', 1], [A, 'pick', 1], [A, 'pick', 1], [B, 'pick', 1],
  // Phase 2 — 2 bans each
  [B, 'ban', 2], [A, 'ban', 2], [B, 'ban', 2], [A, 'ban', 2],
  // Phase 2 — 2 picks each (B1, A2, B1)
  [B, 'pick', 2], [A, 'pick', 2], [A, 'pick', 2], [B, 'pick', 2],
];

function buildOrder(raw: RawStep[]): DraftStep[] {
  const counters: Record<string, number> = {};
  return raw.map(([team, type, phase], index) => {
    const key = `${team}-${type}`;
    const slot = counters[key] ?? 0;
    counters[key] = slot + 1;
    return { index, team, type, slot, phase };
  });
}

export const DRAFT_ORDER: readonly DraftStep[] = Object.freeze(buildOrder(RAW_ORDER));
export const TOTAL_STEPS = DRAFT_ORDER.length;
export const BANS_PER_TEAM = 5;
export const PICKS_PER_TEAM = 5;

export const getStep = (index: number): DraftStep | null => DRAFT_ORDER[index] ?? null;

const TYPE_LABEL: Record<StepType, string> = { reserve: 'Reserve', ban: 'Ban', pick: 'Pick' };

export const stepLabel = (step: DraftStep): string =>
  `${step.team === 'blue' ? 'Blue' : 'Red'} ${TYPE_LABEL[step.type]}${step.type === 'reserve' ? '' : ` ${step.slot + 1}`}`;
