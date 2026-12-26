// What the phone's clock and battery stand on, said by the page itself when it isn't simply its own ground: white words on a dark
// ground, black ones on a light one, changing as the page goes by under them.
import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';

let said: { dark: boolean } | null = null;
const told = new Set<() => void>();
const say = (next: { dark: boolean } | null) => { if (next?.dark === said?.dark && Boolean(next) === Boolean(said)) { said = next; return; } said = next; told.forEach((f) => f()); };
/** While this page is in front, the clock is over a dark ground (or a light one). */
export function useClockOver(dark: boolean | undefined) {
  useFocusEffect(useCallback(() => {
    if (dark === undefined) return;
    const mine = { dark }; say(mine);
    // (The next page may have spoken already: only what's still this page's is taken back.)
    return () => { if (said === mine) say(null); };
  }, [dark]));
}
/** Undefined: no page said. */
export const useClockGround = () => useSyncExternalStore((f) => { told.add(f); return () => { told.delete(f); }; }, () => said?.dark, () => undefined);
