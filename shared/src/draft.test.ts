import { describe, expect, it } from 'vitest';
import { DRAFT_ORDER, stepLabel, TOTAL_STEPS } from './draftOrder';
import { applyDraftAction, createInitialDraft, picksOf } from './draftReducer';
import { championStatus, isComplete, validate } from './rules';
import type { DraftAction, DraftState, StepType } from './types';

const act = (type: StepType, championId: string | null): DraftAction => ({ type, championId });

const run = (actions: DraftAction[], start: DraftState = createInitialDraft()) =>
  actions.reduce((s, a) => {
    const next = applyDraftAction(s, a);
    if (next === s) throw new Error(`Rejected ${JSON.stringify(a)}: ${JSON.stringify(validate(s, a))}`);
    return next;
  }, start);

/** Actions for steps [from, to) using champions c<index>; reserves skipped. */
const steps = (from: number, to: number, prefix = 'c') =>
  DRAFT_ORDER.slice(from, to).map((s) => act(s.type, s.type === 'reserve' ? null : `${prefix}${s.index}`));

describe('draft order', () => {
  it('matches the requested order exactly', () => {
    expect(DRAFT_ORDER.map(stepLabel)).toEqual([
      'Blue Reserve', 'Red Reserve',
      'Blue Ban 1', 'Red Ban 1', 'Blue Ban 2', 'Red Ban 2', 'Blue Ban 3', 'Red Ban 3',
      'Blue Pick 1', 'Red Pick 1', 'Red Pick 2', 'Blue Pick 2', 'Blue Pick 3', 'Red Pick 3',
      'Red Ban 4', 'Blue Ban 4', 'Red Ban 5', 'Blue Ban 5',
      'Red Pick 4', 'Blue Pick 4', 'Blue Pick 5', 'Red Pick 5',
    ]);
    expect(TOTAL_STEPS).toBe(22);
  });

  it('gives each team reserve, 3 bans, 3 picks, 2 bans, 2 picks in that order', () => {
    for (const team of ['blue', 'red'] as const) {
      expect(DRAFT_ORDER.filter((s) => s.team === team).map((s) => s.type)).toEqual([
        'reserve', 'ban', 'ban', 'ban', 'pick', 'pick', 'pick', 'ban', 'ban', 'pick', 'pick',
      ]);
    }
  });

  it('fills every slot and its 10 picks become the next locks', () => {
    const s = run(steps(0, TOTAL_STEPS));
    expect(isComplete(s)).toBe(true);
    expect(s.blue.bans).toEqual(['c2', 'c4', 'c6', 'c15', 'c17']);
    expect(s.red.bans).toEqual(['c3', 'c5', 'c7', 'c14', 'c16']);
    expect(s.blue.picks).toEqual(['c8', 'c11', 'c12', 'c19', 'c20']);
    expect(s.red.picks).toEqual(['c9', 'c10', 'c13', 'c18', 'c21']);
    expect(picksOf(s).sort()).toEqual(['c8', 'c11', 'c12', 'c19', 'c20', 'c9', 'c10', 'c13', 'c18', 'c21'].sort());
    for (const type of ['reserve', 'ban', 'pick'] as const) expect(validate(s, act(type, 'new')).ok).toBe(false);
  });
});

describe('turns and types', () => {
  it('only accepts the current step type and the team on turn', () => {
    const s0 = createInitialDraft();
    expect(validate(s0, act('pick', 'a')).ok).toBe(false);
    expect(validate(s0, act('ban', 'a')).ok).toBe(false);
    expect(validate(s0, act('reserve', 'a'), 'red')).toEqual({ ok: false, reason: 'No es tu turno.' });
    expect(validate(s0, act('reserve', 'a'), 'blue').ok).toBe(true);
  });

  it('null champion is only allowed to skip a reserve', () => {
    const s = run([act('reserve', null), act('reserve', null)]);
    expect(s.step).toBe(2);
    expect(s.blue.reserved).toBeNull();
    expect(validate(s, act('ban', null)).ok).toBe(false);
  });
});

describe('reserves', () => {
  // Blue reserves Ahri, red reserves Zed.
  const reserved = () => run([act('reserve', 'Ahri'), act('reserve', 'Zed')]);

  it('cannot reserve the rival reserve', () => {
    const s1 = run([act('reserve', 'Ahri')]);
    expect(validate(s1, act('reserve', 'Ahri')).ok).toBe(false);
  });

  it('a reserved champion cannot be banned by anyone', () => {
    const s = reserved(); // blue ban 1
    expect(validate(s, act('ban', 'Ahri')).ok).toBe(false);
    expect(validate(s, act('ban', 'Zed')).ok).toBe(false);
    expect(championStatus(s, 'Ahri')).toEqual({ pickedBy: null, bannedBy: null, reservedBy: 'blue', locked: false });
  });

  it('only the owner can pick its reserve', () => {
    const s = run(steps(2, 8), reserved()); // blue pick 1
    expect(validate(s, act('pick', 'Zed')).ok).toBe(false); // red's reserve
    const s2 = run([act('pick', 'Ahri')], s); // blue picks own reserve
    expect(s2.blue.picks[0]).toBe('Ahri');
    expect(validate(s2, act('pick', 'Zed'), 'red').ok).toBe(true); // red may pick its own
  });

  it('an unpicked reserve stays reserved for the whole draft', () => {
    const end = run(steps(2, TOTAL_STEPS, 'x'), reserved());
    expect(end.blue.reserved).toBe('Ahri');
    expect(picksOf(end)).not.toContain('Ahri');
  });
});

describe('history locks', () => {
  const locked = ['Jinx', 'Lux'];

  it('locked champions cannot be reserved, banned or picked by anyone', () => {
    const s0 = createInitialDraft(locked);
    expect(championStatus(s0, 'Jinx').locked).toBe(true);
    expect(validate(s0, act('reserve', 'Jinx')).ok).toBe(false);
    const sBan = run([act('reserve', null), act('reserve', null)], s0);
    expect(validate(sBan, act('ban', 'Lux')).ok).toBe(false);
    const sPick = run(steps(2, 8), sBan);
    expect(validate(sPick, act('pick', 'Jinx')).ok).toBe(false);
    expect(validate(sPick, act('pick', 'Ahri')).ok).toBe(true);
  });

  it('a draft keeps its locks through every step and they do not leak into picks', () => {
    const end = run(steps(0, TOTAL_STEPS), createInitialDraft(locked));
    expect(end.locked).toEqual(locked);
    expect(picksOf(end)).not.toContain('Jinx');
  });
});

describe('basic duplicates', () => {
  it('a banned champion cannot be picked; a picked one cannot be picked or banned', () => {
    const s = run(steps(0, 8)); // blue pick 1
    expect(validate(s, act('pick', 'c2')).ok).toBe(false);
    const s2 = run(steps(8, 14), s); // red ban 4
    expect(validate(s2, act('ban', 'c8')).ok).toBe(false);
    expect(validate(s2, act('ban', 'fresh')).ok).toBe(true);
  });
});
