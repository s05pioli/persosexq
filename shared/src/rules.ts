import { getStep } from './draftOrder';
import { otherTeam, TEAMS } from './types';
import type { DraftAction, DraftState, Team, ValidationResult } from './types';

export interface ChampionStatus {
  pickedBy: Team | null;
  bannedBy: Team | null;
  /** Team that reserved it (only that team may pick it). */
  reservedBy: Team | null;
  /** Picked in the previous draft of the series: unusable in this one. */
  locked: boolean;
}

export function championStatus(state: DraftState, championId: string): ChampionStatus {
  let pickedBy: Team | null = null;
  let bannedBy: Team | null = null;
  let reservedBy: Team | null = null;
  for (const team of TEAMS) {
    const t = state[team];
    if (t.picks.includes(championId)) pickedBy = team;
    if (t.bans.includes(championId)) bannedBy = team;
    if (t.reserved === championId) reservedBy = team;
  }
  return { pickedBy, bannedBy, reservedBy, locked: state.locked.includes(championId) };
}

export const isComplete = (state: DraftState): boolean => getStep(state.step) === null;

const fail = (reason: string): ValidationResult => ({ ok: false, reason });

const VERB = { reserve: 'RESERVA', ban: 'BAN', pick: 'PICK' } as const;
const LOCKED_REASON = 'Ese campeón está bloqueado: fue elegido en el draft anterior.';

/**
 * Single source of truth for every draft rule. `actor` is the team trying to
 * act (the server always passes it); omit it to validate the action alone.
 */
export function validate(state: DraftState, action: DraftAction, actor?: Team): ValidationResult {
  const step = getStep(state.step);
  if (!step) return fail('El draft ya terminó.');
  if (actor && actor !== step.team) return fail('No es tu turno.');
  if (!action || action.type !== step.type) return fail(`Este turno es de ${VERB[step.type]}.`);

  const id = action.championId;
  if (id === null && step.type === 'reserve') return { ok: true }; // "no reservar"
  if (typeof id !== 'string' || !id) return fail('Campeón inválido.');

  const s = championStatus(state, id);
  const rival = otherTeam(step.team);
  if (s.locked) return fail(LOCKED_REASON);
  if (s.pickedBy) return fail('Ese campeón ya fue elegido.');
  if (s.bannedBy) return fail('Ese campeón está baneado.');

  switch (step.type) {
    case 'reserve':
      if (s.reservedBy === rival) return fail('Ese campeón ya está reservado por el otro equipo.');
      return { ok: true };
    case 'ban':
      if (s.reservedBy) return fail('No se puede banear un campeón reservado.');
      return { ok: true };
    case 'pick':
      if (s.reservedBy === rival) return fail('Ese campeón está reservado por el otro equipo.');
      return { ok: true };
  }
}
