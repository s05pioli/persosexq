import { iconUrl } from '../data/ddragon';
import { useRoom } from '../state/RoomProvider';
import { LockIcon } from './icons';

/** Champions picked in the previous draft of the series: nobody can use them now. */
export function LockedStrip() {
  const { view, nameOf } = useRoom();
  const locked = view!.draft.locked;
  if (!locked.length) return null;
  return (
    <div className="locked" aria-label="Campeones bloqueados">
      <span className="locked__title">
        <LockIcon /> Bloqueados (picks del Draft {view!.draftNumber - 1})
      </span>
      <div className="locked__list">
        {locked.map((id) => (
          <img key={id} src={iconUrl(id)} alt={nameOf(id)} title={`${nameOf(id)} — elegido en el Draft ${view!.draftNumber - 1}`} />
        ))}
      </div>
    </div>
  );
}
