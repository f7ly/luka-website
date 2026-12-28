// Whether the app is open where this phone is. The server says so (451) to whatever is asked first; it's kept, so the app opens
// on that page the next time, and the first real answer opens the app again.
import { useSyncExternalStore } from 'react';
import storage, { readNow } from './storage';

const KEY = 'luka.closed';
let closed = readNow(KEY) === '1'; const watchers = new Set<() => void>();
export function heardStatus(status: number) {
  const now = status === 451; if (now === closed || (!now && status >= 500)) return;
  closed = now; (now ? storage.setItem(KEY, '1') : storage.removeItem(KEY)).catch(() => {}); watchers.forEach((w) => w());
}
export const useClosed = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => closed, () => closed);
