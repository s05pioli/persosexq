import { useEffect, useState } from 'react';

/** Minimal router: "/" → lobby, "/r/ABC123" → room, "/r/ABC123/historial" → history. */
export function usePath(): string {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return path;
}

export function navigate(path: string) {
  if (path === window.location.pathname) return;
  window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export type Route = { page: 'lobby' } | { page: 'room' | 'history'; roomId: string };

export function parseRoute(path: string): Route {
  const m = path.match(/^\/r\/([A-Za-z0-9]{6})(\/historial)?\/?$/);
  if (!m) return { page: 'lobby' };
  return { page: m[2] ? 'history' : 'room', roomId: m[1].toUpperCase() };
}

export const roomUrl = (roomId: string) => `${window.location.origin}/r/${roomId}`;
