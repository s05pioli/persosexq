import { useState } from 'react';
import { ROSTER_SIZE } from '@draft/shared';
import { useRoom } from '../state/RoomProvider';

const parse = (text: string) =>
  text
    .split(/[\n,;]+/)
    .map((n) => n.trim())
    .filter(Boolean);

/** Before the first action of a draft: split 10 player names randomly into Blue 5 / Red 5. */
export function TeamShuffle() {
  const { view, seat, shuffleTeams } = useRoom();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => view!.lastNames.join('\n'));
  const [busy, setBusy] = useState(false);
  const isPlayer = seat === 'blue' || seat === 'red';
  const started = view!.log.length > 0;
  const roster = view!.roster;

  if (started || !isPlayer) return null;

  const names = parse(text);
  const editing = open || !roster;

  const submit = async () => {
    setBusy(true);
    const ok = await shuffleTeams(names);
    setBusy(false);
    if (ok) setOpen(false);
  };

  if (!editing) {
    return (
      <div className="shuffle shuffle--done">
        <span>
          Equipos sorteados: <b>{roster!.blue.join(', ')}</b> vs <b>{roster!.red.join(', ')}</b>
        </span>
        <button className="btn btn--ghost" onClick={() => setOpen(true)}>Volver a sortear</button>
      </div>
    );
  }

  return (
    <div className="shuffle">
      <div className="shuffle__head">
        <b>Sorteo de equipos</b>
        <span className="muted">Escribe {ROSTER_SIZE} jugadores (uno por línea): se reparten al azar 5 y 5.</span>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        placeholder={'Jugador 1\nJugador 2\n…'}
        aria-label="Nombres de los 10 jugadores"
      />
      <div className="shuffle__actions">
        <span className={`count ${names.length === ROSTER_SIZE ? 'is-ok' : ''}`}>
          {names.length}/{ROSTER_SIZE}
        </span>
        {roster && <button className="btn btn--ghost" onClick={() => setOpen(false)}>Cancelar</button>}
        <button className="btn btn--gold" disabled={busy || names.length !== ROSTER_SIZE} onClick={submit}>
          {busy ? 'Sorteando…' : 'SORTEAR'}
        </button>
      </div>
    </div>
  );
}
