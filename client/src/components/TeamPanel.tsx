import { Fragment, useEffect, useState } from 'react';
import { BANS_PER_TEAM, PICKS_PER_TEAM, type Team } from '@draft/shared';
import { iconUrl, loadingArtUrl } from '../data/ddragon';
import { useRoom } from '../state/RoomProvider';
import { ShieldIcon } from './icons';

function TeamName({ team, editable }: { team: Team; editable: boolean }) {
  const { view, rename } = useRoom();
  const serverName = view!.names[team];
  const [value, setValue] = useState(serverName);
  useEffect(() => setValue(serverName), [serverName]);
  if (!editable) return <span className="team__name">{serverName}</span>;
  const commit = () => value.trim() && value.trim() !== serverName ? rename(value) : setValue(serverName);
  return (
    <input
      className="team__name"
      value={value}
      maxLength={24}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      aria-label="Nombre de tu equipo"
      title="Haz clic para renombrar tu equipo"
      spellCheck={false}
    />
  );
}

export function TeamPanel({ team }: { team: Team }) {
  const { view, step, seat, selectedId, nameOf, claimSeat } = useRoom();
  const draft = view!.draft[team];
  const isTurn = step?.team === team;
  const isMe = seat === team;
  const seatInfo = view!.seats[team];
  // My own selection is local; the rival's comes from the server as "hover".
  const preview = isTurn ? (isMe ? selectedId : view!.hover[team]) : null;
  const active = (type: 'reserve' | 'ban' | 'pick', slot = 0) => isTurn && step!.type === type && step!.slot === slot;

  const roster = view!.roster?.[team];
  const presence = !seatInfo.taken ? 'Esperando jugador…' : seatInfo.online ? 'Conectado' : 'Desconectado';

  const pickCard = (id: string | null, isActive: boolean, label: string) => {
    const shown = id ?? (isActive ? preview : null);
    return (
      <li className={`pick ${id && id === draft.reserved ? 'pick--reserved' : ''} ${isActive ? 'is-active' : ''} ${id ? 'is-locked' : ''}`}>
        {shown && (
          <div
            key={shown + (id ? '-locked' : '')}
            className={`pick__art ${id ? 'lock-in' : 'is-preview'}`}
            style={{ backgroundImage: `url(${loadingArtUrl(shown)})` }}
          />
        )}
        <div className="pick__label">
          <span className="pick__slot">{isActive ? (isMe ? 'TU TURNO…' : 'ELIGIENDO…') : label}</span>
          <span className="pick__name">{shown ? nameOf(shown) : ''}</span>
        </div>
      </li>
    );
  };

  return (
    <section className={`team team--${team} ${isTurn ? 'team--turn' : ''} ${isMe ? 'team--me' : ''}`} aria-label={view!.names[team]}>
      <header className="team__header">
        <span className="team__side">
          {team === 'blue' ? 'BLUE SIDE' : 'RED SIDE'}
          {isMe && <span className="you">TÚ</span>}
        </span>
        <TeamName team={team} editable={isMe} />
        <div className={`team__turn ${isTurn ? 'is-on' : ''}`}>
          {isTurn ? { reserve: 'RESERVANDO', ban: 'BANEANDO', pick: 'ELIGIENDO' }[step!.type] : 'ESPERANDO'}
        </div>
        <span className={`presence presence--${!seatInfo.taken ? 'empty' : seatInfo.online ? 'on' : 'off'}`}>{presence}</span>
        {seat === 'spectator' && !seatInfo.online && (
          <button className="btn claim" onClick={() => claimSeat(team)} title="Para cuando el jugador de este equipo cambia de dispositivo">
            Jugar como este equipo
          </button>
        )}
      </header>

      {roster && (
        <ul className="roster" aria-label="Jugadores">
          {roster.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <div className="team__bans">
        {Array.from({ length: BANS_PER_TEAM }, (_, i) => {
          const id = draft.bans[i];
          const isActive = active('ban', i);
          const p = isActive && !id ? preview : null;
          return (
            <div key={i} className={`ban ${isActive ? 'is-active' : ''}`} title={id ? nameOf(id) : `Ban ${i + 1}`}>
              {id && <img key={id} className="ban__img lock-in" src={iconUrl(id)} alt={nameOf(id)} />}
              {p && <img className="ban__img is-preview" src={iconUrl(p)} alt="" />}
              {!id && !p && <span className="ban__num">{i + 1}</span>}
            </div>
          );
        })}
      </div>

      <ReserveSlot team={team} preview={active('reserve') ? preview : null} />

      <ol className="team__picks">
        {Array.from({ length: PICKS_PER_TEAM }, (_, i) => (
          <Fragment key={i}>{pickCard(draft.picks[i], active('pick', i), `PICK ${i + 1}`)}</Fragment>
        ))}
      </ol>
    </section>
  );
}

/** The team's optional reserved champion and its state. */
function ReserveSlot({ team, preview }: { team: Team; preview: string | null }) {
  const { view, nameOf } = useRoom();
  const draft = view!.draft[team];
  const id = draft.reserved;
  const decided = view!.draft.step > (team === 'blue' ? 0 : 1);
  const picked = id !== null && draft.picks.includes(id);
  const shown = id ?? preview;
  const status = !decided ? (preview ? 'Eligiendo reserva…' : 'Reserva pendiente') : !id ? 'Sin reserva' : picked ? 'Elegido por su equipo' : 'Solo este equipo puede elegirlo';
  return (
    <div
      className={`reserve ${id ? 'has-champ' : ''} ${!decided && preview ? 'is-active' : ''}`}
      title="Campeón reservado: el rival no puede elegirlo ni banearlo"
    >
      <ShieldIcon />
      {shown && <img key={shown} className={`reserve__img ${id ? 'lock-in' : 'is-preview'}`} src={iconUrl(shown)} alt="" />}
      <span className="reserve__text">
        <b>{shown ? nameOf(shown) : 'RESERVA'}</b>
        <small>{status}</small>
      </span>
    </div>
  );
}
