import { useEffect, useMemo, useState } from 'react';
import { getStep, stepLabel, TEAMS, type DraftRecord, type DraftSummary, type StepType } from '@draft/shared';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { iconUrl, type Champion } from '../data/ddragon';
import { request, socket } from '../net/socket';
import { navigate } from '../router';

const VERB: Record<StepType, string> = { reserve: 'reservó', ban: 'baneó', pick: 'eligió' };
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** History of a series: every finished draft and its details. */
export function HistoryPage({ roomId, champions }: { roomId: string; champions: Champion[] }) {
  const byId = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const nameOf = (id: string | null) => (id ? (byId.get(id)?.name ?? id) : '—');
  const [list, setList] = useState<DraftSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<DraftRecord | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const r = await request<{ drafts: DraftSummary[] }>((ack) => socket.emit('history:list', { roomId }, ack));
      if (!alive) return;
      if (!r.ok) return setError(r.reason);
      setList(r.drafts);
      setSelected((s) => s ?? r.drafts[0]?.number ?? null);
    };
    if (socket.connected) load();
    socket.on('connect', load);
    return () => {
      alive = false;
      socket.off('connect', load);
    };
  }, [roomId]);

  useEffect(() => {
    if (selected === null) return;
    let alive = true;
    setDetail(null);
    request<{ draft: DraftRecord }>((ack) => socket.emit('history:get', { roomId, number: selected }, ack)).then((r) => {
      if (alive) r.ok ? setDetail(r.draft) : setError(r.reason);
    });
    return () => {
      alive = false;
    };
  }, [roomId, selected]);

  const Icons = ({ ids }: { ids: string[] }) =>
    ids.length ? (
      <div className="icons">
        {ids.map((id) => (
          <span key={id} className="icons__item" title={nameOf(id)}>
            <img src={iconUrl(id)} alt="" />
            {nameOf(id)}
          </span>
        ))}
      </div>
    ) : (
      <span className="muted">—</span>
    );

  return (
    <div className="hist">
      <header className="hist__head">
        <button className="btn btn--ghost" onClick={() => navigate(`/r/${roomId}`)}>← Volver a la sala</button>
        <h1>
          Historial · Sala <span>{roomId}</span>
        </h1>
        <ConnectionBadge />
      </header>

      {error && <p className="hist__error">{error}</p>}
      {!list && !error && <div className="splash splash--inline"><div className="spinner" />Cargando historial…</div>}
      {list && list.length === 0 && <p className="muted hist__empty">Todavía no hay drafts terminados en esta sala.</p>}

      {list && list.length > 0 && (
        <div className="hist__body">
          <ol className="hist__list">
            {list.map((d) => (
              <li key={d.number}>
                <button className={`hist__item ${selected === d.number ? 'is-on' : ''}`} onClick={() => setSelected(d.number)}>
                  <b>Draft {d.number}</b>
                  <span>{fmtDate(d.finishedAt)}</span>
                  <span className="hist__vs">
                    <i className="dot dot--blue" />{d.names.blue} vs <i className="dot dot--red" />{d.names.red}
                  </span>
                </button>
              </li>
            ))}
          </ol>

          <section className="hist__detail">
            {!detail ? (
              <div className="splash splash--inline"><div className="spinner" /></div>
            ) : (
              <>
                <h2>
                  Draft {detail.number} <small>{fmtDate(detail.finishedAt)}</small>
                </h2>
                <div className="hist__teams">
                  {TEAMS.map((t) => {
                    const r = detail.teams[t];
                    return (
                      <div key={t} className={`hist__team hist__team--${t}`}>
                        <h3>{r.name}</h3>
                        {r.players.length > 0 && <p className="muted">Jugadores: {r.players.join(', ')}</p>}
                        <h4>Reserva</h4>
                        {r.reserved ? <Icons ids={[r.reserved]} /> : <span className="muted">Sin reserva</span>}
                        <h4>Picks</h4>
                        <Icons ids={r.picks} />
                        <h4>Bans</h4>
                        <Icons ids={r.bans} />
                      </div>
                    );
                  })}
                </div>

                <h4>Bloqueados para el siguiente draft (picks de este draft)</h4>
                <Icons ids={detail.lockedForNext} />
                {detail.lockedAtStart.length > 0 && (
                  <>
                    <h4>Bloqueados durante este draft (picks del Draft {detail.number - 1})</h4>
                    <Icons ids={detail.lockedAtStart} />
                  </>
                )}

                <h4>Acciones en orden</h4>
                <ol className="hist__log">
                  {detail.log.map((e, i) => {
                    const s = getStep(e.step);
                    return (
                      <li key={e.id} className={`hl hl--${e.team}`}>
                        <span className="hist__n">{i + 1}</span>
                        <span className="hl__step">{s ? stepLabel(s) : ''}</span>
                        {e.championId ? <img src={iconUrl(e.championId)} alt="" /> : <span className="hl__noimg" />}
                        <span className="hl__text">
                          <b>{detail.teams[e.team].name}</b> {e.championId ? `${VERB[e.kind]} ${nameOf(e.championId)}` : 'no reservó'}
                        </span>
                        <span className="muted">{fmtTime(e.at)}</span>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
