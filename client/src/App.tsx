import type { ReactNode } from 'react';
import { Toasts } from './components/Toasts';
import type { Champion } from './data/ddragon';
import { HistoryPage } from './pages/HistoryPage';
import { Lobby } from './pages/Lobby';
import { RoomPage } from './pages/RoomPage';
import { parseRoute, usePath } from './router';
import { useChampions } from './state/useChampions';

export default function App() {
  const route = parseRoute(usePath());
  return (
    <>
      {route.page === 'lobby' && <Lobby />}
      {route.page === 'room' && (
        <WithChampions>
          {(champions, version) => <RoomPage key={route.roomId} roomId={route.roomId} champions={champions} version={version} />}
        </WithChampions>
      )}
      {route.page === 'history' && (
        <WithChampions>{(champions) => <HistoryPage key={route.roomId} roomId={route.roomId} champions={champions} />}</WithChampions>
      )}
      <Toasts />
    </>
  );
}

function WithChampions({ children }: { children: (champions: Champion[], version: string) => ReactNode }) {
  const { state, retry } = useChampions();
  if (state.status === 'loading')
    return (
      <div className="splash">
        <div className="spinner" />
        Cargando campeones desde Data Dragon…
      </div>
    );
  if (state.status === 'error')
    return (
      <div className="splash">
        <p>No se pudo cargar la lista de campeones.</p>
        <code>{state.error}</code>
        <button className="btn" onClick={retry}>Reintentar</button>
      </div>
    );
  return <>{children(state.data.champions, state.data.version)}</>;
}
