// What the phone's clock and battery stand on, said by the page itself when it isn't simply its own ground: white words on a dark
// ground, black ones on a light one, changing as the page goes by under them.
import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';

// Pages can be over one another (the player over a page): the last one to come in front is the one heard.
const saying: { dark: boolean }[] = []; let said: { dark: boolean } | null = null;
const told = new Set<() => void>();
const say = () => { const next = saying[saying.length - 1] || null; if (next?.dark === said?.dark && Boolean(next) === Boolean(said)) { said = next; return; } said = next; told.forEach((f) => f()); };
/** While this page is in front, the clock is over a dark ground (or a light one). */
export function useClockOver(dark: boolean | undefined) {
  useFocusEffect(useCallback(() => {
    if (dark === undefined) return;
    const mine = { dark }; saying.push(mine); say();
    return () => { const i = saying.indexOf(mine); if (i >= 0) saying.splice(i, 1); say(); };
  }, [dark]));
}
/** Undefined: no page said. */
export const useClockGround = () => useSyncExternalStore((f) => { told.add(f); return () => { told.delete(f); }; }, () => said?.dark, () => undefined);
