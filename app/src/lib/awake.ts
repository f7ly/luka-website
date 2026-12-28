// Waves, stories and what's made from them are only heard while they're looked at: leaving the app (the
// home screen, another app, a locked phone) stops them at once. Only the music itself plays on outside.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

let here = AppState.currentState !== 'background'; let covered = false; let awake = here;
const heard = new Set<() => void>();
AppState.addEventListener('change', (state) => {
  // Control Center or a call sheet over the app isn't leaving it.
  here = state === 'inactive' ? here : state !== 'background';
  tell();
});
function tell() {
  const next = here && !covered;
  if (next === awake) return;
  awake = next;
  heard.forEach((f) => f());
}
/** While the opening is over the app, nothing under it is heard or played. */
export const cover = (on: boolean) => { covered = on; tell(); };
/** Something stands over the app: what's under it is ready, but not on yet. */
export const isCovered = () => covered;
const watch = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
export const isAwake = () => awake;
/** False from the moment the app is left until it's back. */
export const useAwake = () => useSyncExternalStore(watch, isAwake, isAwake);

type Plays = { pause: () => void };
/** These stop when the app is left. */
export function useQuietAway(...players: Plays[]) {
  const now = useRef(players); now.current = players;
  useEffect(() => watch(() => { if (!awake) now.current.forEach((p) => { try { p.pause(); } catch { /* gone */ } }); }), []);
}
