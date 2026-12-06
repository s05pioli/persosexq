import { memo } from 'react';
import type { ChampionStatus } from '@draft/shared';
import { iconUrl, type Champion } from '../data/ddragon';
import { useRoom } from '../state/RoomProvider';
import { LockIcon, ShieldIcon } from './icons';

interface CardProps {
  champion: Champion;
  status: ChampionStatus;
  selected: boolean;
  /** Text explaining why the champion is unavailable, if it is. */
  reason: string;
  onSelect: (id: string | null) => void;
}

const ChampionCard = memo(function ChampionCard({ champion, status, selected, reason, onSelect }: CardProps) {
  const { pickedBy, bannedBy, reservedBy, locked } = status;
  const disabled = Boolean(pickedBy || bannedBy || locked);
  const cls = [
    'champ',
    pickedBy && `is-picked is-picked--${pickedBy}`,
    bannedBy && 'is-banned',
    locked && 'is-locked',
    reservedBy && `is-reserved is-reserved--${reservedBy}`,
    selected && 'is-selected',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      className={cls}
      onClick={() => onSelect(selected ? null : champion.id)}
      disabled={disabled}
      aria-pressed={selected}
      title={`${champion.name}${reason ? ` — ${reason}` : ''}`}
    >
      <span className="champ__frame">
        <img src={iconUrl(champion.id)} alt="" loading="lazy" draggable={false} />
        {reservedBy && (
          <span className="champ__shields">
            <ShieldIcon className={`shield shield--${reservedBy}`} />
          </span>
        )}
        {locked && (
          <span className="champ__lock">
            <LockIcon />
          </span>
        )}
        {pickedBy && <span className={`champ__tag champ__tag--${pickedBy}`}>PICK</span>}
      </span>
      <span className="champ__name">{champion.name}</span>
    </button>
  );
});

export function ChampionGrid({ champions, statusOf }: { champions: Champion[]; statusOf: (id: string) => ChampionStatus }) {
  const { selectedId, select, view } = useRoom();
  const names = view!.names;
  const prev = view!.draftNumber - 1;
  const reasonOf = (s: ChampionStatus) =>
    s.locked
      ? `Bloqueado: pick del Draft ${prev}`
      : s.pickedBy
        ? `Elegido por ${names[s.pickedBy]}`
        : s.bannedBy
          ? `Baneado por ${names[s.bannedBy]}`
          : s.reservedBy
            ? `Reservado por ${names[s.reservedBy]}`
            : '';
  if (!champions.length) return <p className="grid-empty">Ningún campeón coincide con los filtros.</p>;
  return (
    <div className="grid">
      {champions.map((c) => {
        const status = statusOf(c.id);
        return (
          <ChampionCard
            key={c.id}
            champion={c}
            status={status}
            reason={reasonOf(status)}
            selected={selectedId === c.id}
            onSelect={select}
          />
        );
      })}
    </div>
  );
}
