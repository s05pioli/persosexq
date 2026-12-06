import { getStep, stepLabel, type StepType } from '@draft/shared';
import { iconUrl } from '../data/ddragon';
import { useRoom } from '../state/RoomProvider';

const VERB: Record<StepType, string> = { reserve: 'reservó', ban: 'baneó', pick: 'eligió' };

export function HistoryLog() {
  const { view, nameOf } = useRoom();
  const log = view!.log;
  return (
    <section className="history" aria-label="Historial de acciones">
      <h3 className="history__title">
        Historial <span>{log.length}</span>
      </h3>
      {log.length === 0 ? (
        <p className="history__empty">Aún no hay acciones.</p>
      ) : (
        <ol className="history__list">
          {[...log].reverse().map((e) => {
            const step = getStep(e.step);
            return (
              <li key={e.id} className={`hl hl--${e.team} hl--${e.kind}`}>
                <span className="hl__step">{step ? stepLabel(step) : ''}</span>
                {e.championId ? <img src={iconUrl(e.championId)} alt="" /> : <span className="hl__noimg" />}
                <span className="hl__text">
                  <b>{view!.names[e.team]}</b> {e.championId ? `${VERB[e.kind]} ${nameOf(e.championId)}` : 'no reservó'}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
