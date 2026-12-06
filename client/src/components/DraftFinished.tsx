import { picksOf } from '@draft/shared';
import { iconUrl } from '../data/ddragon';
import { navigate } from '../router';
import { useRoom } from '../state/RoomProvider';

/** Shown when the draft is complete: it is already saved; start the next one. */
export function DraftFinished() {
  const { view, step, seat, nextDraft, nameOf } = useRoom();
  if (step || !view) return null;
  const picks = picksOf(view.draft);
  const isPlayer = seat === 'blue' || seat === 'red';
  return (
    <div className="finished">
      <div>
        <b>Draft {view.draftNumber} guardado en el historial.</b>
        <span className="muted"> Estos {picks.length} picks quedarán bloqueados en el Draft {view.draftNumber + 1}:</span>
      </div>
      <div className="locked__list">
        {picks.map((id) => (
          <img key={id} src={iconUrl(id)} alt={nameOf(id)} title={nameOf(id)} />
        ))}
      </div>
      <div className="finished__actions">
        <button className="btn btn--ghost" onClick={() => navigate(`/r/${view.id}/historial`)}>Ver historial</button>
        {isPlayer && (
          <button className="btn btn--gold" onClick={nextDraft}>
            SIGUIENTE DRAFT
          </button>
        )}
      </div>
    </div>
  );
}
