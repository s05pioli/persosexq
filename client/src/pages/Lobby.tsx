import { useState, type FormEvent } from 'react';
import { ROOM_ID_LENGTH, type Team } from '@draft/shared';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { createRoom, saveToken } from '../net/socket';
import { navigate } from '../router';
import { notify } from '../state/toasts';

export function Lobby() {
  const [teamName, setTeamName] = useState('');
  const [side, setSide] = useState<Team>('blue');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await createRoom(side, teamName);
    setBusy(false);
    if (!r.ok) return notify(r.reason, 'error');
    saveToken(r.roomId, r.token);
    navigate(`/r/${r.roomId}`);
  };

  const onJoin = (e: FormEvent) => {
    e.preventDefault();
    const id = code.trim().toUpperCase();
    if (id.length !== ROOM_ID_LENGTH) return notify(`El código tiene ${ROOM_ID_LENGTH} caracteres.`, 'error');
    navigate(`/r/${id}`);
  };

  return (
    <div className="lobby">
      <header className="lobby__head">
        <h1>
          <span>LoL</span> Online Draft
        </h1>
        <p>Draft en tiempo real entre dos equipos, cada uno desde su dispositivo.</p>
        <ConnectionBadge />
      </header>

      <div className="lobby__cards">
        <form className="card" onSubmit={onCreate}>
          <h2>Crear sala</h2>
          <label className="field">
            Nombre de tu equipo
            <input value={teamName} onChange={(e) => setTeamName(e.target.value)} maxLength={24} placeholder={side === 'blue' ? 'Blue Side' : 'Red Side'} />
          </label>
          <div className="field">
            Tu lado
            <div className="side-pick">
              {(['blue', 'red'] as const).map((t) => (
                <button type="button" key={t} className={`side side--${t} ${side === t ? 'is-on' : ''}`} onClick={() => setSide(t)} aria-pressed={side === t}>
                  {t === 'blue' ? 'BLUE SIDE' : 'RED SIDE'}
                  <small>{t === 'blue' ? 'Empieza el draft' : 'Empieza la fase 2'}</small>
                </button>
              ))}
            </div>
          </div>
          <button className="btn btn--main btn--wide" disabled={busy}>
            {busy ? 'Creando…' : 'CREAR SALA'}
          </button>
        </form>

        <form className="card" onSubmit={onJoin}>
          <h2>Unirse a una sala</h2>
          <label className="field">
            Código de sala
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={ROOM_ID_LENGTH}
              placeholder="ABC123"
              className="code-input"
              autoCapitalize="characters"
            />
          </label>
          <p className="muted">O abre directamente el enlace que te compartió el otro equipo.</p>
          <button className="btn btn--wide">UNIRSE</button>
        </form>
      </div>

      <section className="rules">
        <h3>Orden del draft</h3>
        <p>
          Cada equipo: <b>1 reserva (opcional)</b> → <b>3 bans</b> → <b>3 picks</b> → <b>2 bans</b> → <b>2 picks</b>, con turnos alternados.
          El campeón reservado solo puede elegirlo su equipo. Cada sala es una serie: los picks de un draft quedan bloqueados en el siguiente
          y todos los drafts terminados se guardan en el historial.
        </p>
      </section>
    </div>
  );
}
