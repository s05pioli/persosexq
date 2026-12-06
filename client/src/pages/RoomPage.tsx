import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { championStatus, type ChampionStatus } from '@draft/shared';
import { ActionBar } from '../components/ActionBar';
import { ChampionGrid } from '../components/ChampionGrid';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { FilterBar, type Filters } from '../components/FilterBar';
import { DraftFinished } from '../components/DraftFinished';
import { HistoryLog } from '../components/HistoryLog';
import { LockedStrip } from '../components/LockedStrip';
import { TeamShuffle } from '../components/TeamShuffle';
import { ResetVoteBanner } from '../components/ResetVoteBanner';
import { TeamPanel } from '../components/TeamPanel';
import { DraftTimeline, TurnBanner } from '../components/TurnBanner';
import type { Champion } from '../data/ddragon';
import { navigate, roomUrl } from '../router';
import { RoomProvider, useRoom } from '../state/RoomProvider';
import { notify } from '../state/toasts';

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function RoomPage({ roomId, champions, version }: { roomId: string; champions: Champion[]; version: string }) {
  return (
    <RoomProvider roomId={roomId} champions={champions}>
      <RoomScreen version={version} />
    </RoomProvider>
  );
}

function RoomScreen({ version }: { version: string }) {
  const room = useRoom();
  const { view, joinError } = room;

  if (joinError)
    return (
      <div className="splash">
        <p>{joinError}</p>
        <button className="btn" onClick={() => navigate('/')}>Volver al inicio</button>
      </div>
    );
  if (!view)
    return (
      <div className="splash">
        <div className="spinner" />
        Entrando a la sala {room.roomId}…
        <ConnectionBadge />
      </div>
    );
  return <Board version={version} />;
}

function Board({ version }: { version: string }) {
  const r = useRoom();
  const view = r.view!;
  const [filters, setFilters] = useState<Filters>({ query: '', role: null, availableOnly: false });
  const query = normalize(useDeferredValue(filters.query).trim());

  const statuses = useMemo(() => {
    const map = new Map<string, ChampionStatus>();
    r.champions.forEach((c) => map.set(c.id, championStatus(view.draft, c.id)));
    return map;
  }, [r.champions, view.draft]);
  const statusOf = useCallback((id: string) => statuses.get(id)!, [statuses]);

  const visible = useMemo(
    () =>
      r.champions.filter((c) => {
        if (query && !normalize(c.name).includes(query) && !normalize(c.id).includes(query)) return false;
        if (filters.role && !c.roles.includes(filters.role)) return false;
        if (filters.availableOnly) {
          const s = statuses.get(c.id)!;
          if (s.pickedBy || s.bannedBy) return false;
        }
        return true;
      }),
    [r.champions, query, filters.role, filters.availableOnly, statuses],
  );

  useKeyboardShortcuts(visible);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(roomUrl(view.id));
      notify('Enlace copiado: compártelo con el otro equipo', 'success');
    } catch {
      notify(roomUrl(view.id), 'info');
    }
  };

  const rival = r.seat === 'blue' ? 'red' : r.seat === 'red' ? 'blue' : null;
  const waitingRival = rival && !view.seats[rival].taken;

  return (
    <div className={`app ${r.step ? `app--${r.step.team}` : 'app--done'} ${r.myTurn ? 'app--myturn' : ''}`}>
      <header className="topbar">
        <h1>
          <a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>
            <span>LoL</span> Draft
          </a>
        </h1>
        <button className="room-code" onClick={copyLink} title="Copiar enlace de invitación">
          Sala <b>{view.id}</b> <span>Copiar enlace</span>
        </button>
        <button className="room-code" onClick={() => navigate(`/r/${view.id}/historial`)} title="Drafts anteriores de esta sala">
          Historial <b>{view.savedDrafts}</b>
        </button>
        <DraftTimeline />
        <div className="topbar__right">
          <span className={`seat seat--${r.seat}`}>{r.seat === 'spectator' ? 'Espectador' : r.seat === 'blue' ? 'Eres Blue' : 'Eres Red'}</span>
          <ConnectionBadge />
          <span className="patch">Patch {version}</span>
        </div>
      </header>

      {waitingRival && (
        <div className="invite">
          Esperando al otro equipo. Comparte este enlace: <code>{roomUrl(view.id)}</code>
          <button className="btn" onClick={copyLink}>Copiar</button>
        </div>
      )}

      <ResetVoteBanner />

      <main className="board">
        <TeamPanel team="blue" />
        <section className="center">
          <TurnBanner />
          <DraftFinished />
          <TeamShuffle />
          <LockedStrip />
          <FilterBar filters={filters} onChange={setFilters} />
          <ChampionGrid champions={visible} statusOf={statusOf} />
        </section>
        <TeamPanel team="red" />
      </main>

      <footer className="bottombar">
        <ActionBar pool={visible} />
        <HistoryLog />
      </footer>
    </div>
  );
}

function useKeyboardShortcuts(pool: Champion[]) {
  const r = useRoom();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal')) return;
      const target = e.target as HTMLElement;
      const typing = target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'checkbox';
      if (e.key === 'Escape') return r.select(null);
      if (e.key === 'Enter' && r.selectedId && (!typing || target.closest('.search'))) {
        e.preventDefault();
        return r.lockIn();
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() === 'r') r.randomSelect(pool);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [r, pool]);
}
