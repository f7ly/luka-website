// Songs and artist pages that are hidden or banned: the app's own account still has them, among the rest, to bring back.
import { useSyncExternalStore } from 'react';

type Rows = { artists: any[]; tracks: any[] };
const NONE: Rows = { artists: [], tracks: [] };
let rows = NONE; const watching = new Set<() => void>(); const asking = new Set<() => void>();
export function setHiddenMusic(next: Rows | null) {
  const now = next && Array.isArray(next.tracks) && Array.isArray(next.artists) ? next : NONE;
  if (JSON.stringify(now) === JSON.stringify(rows)) return;
  rows = now.tracks.length || now.artists.length ? now : NONE; watching.forEach((tell) => tell());
}
const subscribe = (tell: () => void) => { watching.add(tell); return () => { watching.delete(tell); }; };
export const useHiddenMusic = () => useSyncExternalStore(subscribe, () => rows, () => rows);
/** Something was hidden, shown or changed: read again. */
export const againHidden = () => asking.forEach((ask) => ask());
export const onAgain = (ask: () => void) => { asking.add(ask); return () => { asking.delete(ask); }; };
