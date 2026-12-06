import { DRAFT_ORDER, stepLabel, TOTAL_STEPS } from '@draft/shared';
import { useRoom } from '../state/RoomProvider';

const TYPE_TEXT = { reserve: 'RESERVA', ban: 'BAN', pick: 'PICK' } as const;
const PHASE_TEXT = ['RESERVAS', 'FASE 1', 'FASE 2'] as const;

export function TurnBanner() {
  const { step, view, myTurn, seat } = useRoom();
  if (!step) {
    return (
      <div className="turn turn--done" key="done">
        <span className="turn__phase">DRAFT {view!.draftNumber} COMPLETO</span>
        <strong className="turn__title">¡Listos para jugar!</strong>
      </div>
    );
  }
  const name = view!.names[step.team];
  const hint =
    seat === 'spectator'
      ? 'Estás mirando como espectador'
      : myTurn
        ? step.type === 'reserve'
          ? 'Elige un campeón para reservar (solo tu equipo podrá elegirlo) o pulsa NO RESERVAR'
          : `Selecciona un campeón y pulsa ${TYPE_TEXT[step.type]}`
        : `Esperando a ${name}…`;
  return (
    <div className={`turn turn--${step.team} ${myTurn ? 'turn--mine' : ''}`} key={step.index}>
      <span className="turn__phase">
        DRAFT {view!.draftNumber} · {PHASE_TEXT[step.phase]} · PASO {step.index + 1}/{TOTAL_STEPS}
      </span>
      <strong className="turn__title">
        {myTurn ? 'TU TURNO' : name} — {TYPE_TEXT[step.type]}
        {step.type !== 'reserve' && ` ${step.slot + 1}`}
      </strong>
      <span className="turn__hint">{hint}</span>
    </div>
  );
}

export function DraftTimeline() {
  const { view } = useRoom();
  const current = view?.draft.step ?? 0;
  return (
    <ol className="timeline" aria-label="Orden del draft">
      {DRAFT_ORDER.map((s) => {
        const state = s.index < current ? 'done' : s.index === current ? 'current' : 'todo';
        const groupStart = s.index === 2 || s.index === 14 ? 'tl--gap' : '';
        return (
          <li key={s.index} className={`tl tl--${s.team} tl--${s.type} is-${state} ${groupStart}`} title={`${s.index + 1}. ${stepLabel(s)}`}>
            <span className="tl__n">{s.index + 1}</span>
            <span className="tl__t">{s.type === 'ban' ? 'B' : s.type === 'reserve' ? '★' : 'P'}</span>
          </li>
        );
      })}
    </ol>
  );
}
