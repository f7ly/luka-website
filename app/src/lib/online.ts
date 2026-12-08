// Whether LuKa's server answers right now (from the catalog's regular check): offline, the app
// plays from the songs downloaded on the phone.
import { useSyncExternalStore } from 'react';

let online = true;
const listeners = new Set<() => void>();
export function setOnline(next: boolean) {
  if (next === online) return;
  online = next;
  listeners.forEach((l) => l());
}
export const isOnline = () => online;
export const useOnline = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => online, () => online);
