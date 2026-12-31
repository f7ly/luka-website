// A finger is on a wave's progress line: nothing else moves until it lifts (not the feed, the tabs, the page behind).
import { createContext, useSyncExternalStore } from 'react';

let held = false; const watchers = new Set<() => void>();
export const setSeeking = (on: boolean) => { if (held === on) return; held = on; watchers.forEach((w) => w()); };
export const seekingNow = () => held;
export const useSeeking = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, seekingNow, seekingNow);
// What's over the wave steps away: all of it while the line is held, while it plays at 2x and under the list a long press
// opens; under a panel ('foot') everything but the tabs at the top.
type Bare = '' | 'foot' | 'all'; let bare: Bare = ''; const bareNow = (): Bare => (held ? 'all' : bare); const bareWatchers = new Set<() => void>();
export const setBare = (b: Bare) => { if (bare === b) return; bare = b; bareWatchers.forEach((w) => w()); };
export const useBare = () => useSyncExternalStore((w) => { watchers.add(w); bareWatchers.add(w); return () => { watchers.delete(w); bareWatchers.delete(w); }; }, bareNow, bareNow);
// A swipe sideways has begun: nothing under it goes up or down until the finger lifts.
let sideways = false; const sideWatchers = new Set<() => void>();
export const setSideways = (on: boolean) => { if (sideways === on) return; sideways = on; sideWatchers.forEach((w) => w()); };
export const useSideways = () => useSyncExternalStore((w) => { sideWatchers.add(w); return () => { sideWatchers.delete(w); }; }, () => sideways, () => sideways);
/** How far sideways a finger goes before the page follows it, and how far up or down before the page is left to scroll: whichever comes first has it. */
export const SIDE_FROM = 14; export const SIDE_LOST = 10;
/** The feed's own scroll, which waits for the line. */
export const FeedScroll = createContext<any>(null);
/** The page's swipe sideways, for what moves sideways by itself in a wave (its photos). */
export const FeedAcross = createContext<any>(null);
/** Leaving a page of waves that was opened by itself. */
export const FeedBack = createContext<(() => void) | null>(null);
// Of a wave with many photos, the last one is showing: only then does a swipe go on to the next tab, or the maker.
let last = false; const lastWatchers = new Set<() => void>();
export const setLastPhoto = (on: boolean) => { if (last === on) return; last = on; lastWatchers.forEach((w) => w()); };
export const useLastPhoto = () => useSyncExternalStore((w) => { lastWatchers.add(w); return () => { lastWatchers.delete(w); }; }, () => last, () => last);
/** Calls at most once every `ms`, the last one never lost. `now` takes away what's waiting. */
export function calmly<A>(ms: number, call: (a: A) => void) {
  let last = 0; let timer: ReturnType<typeof setTimeout> | null = null; let next: A;
  const go = () => { timer = null; last = Date.now(); call(next); };
  return { call: (a: A) => { next = a; if (timer) return; const left = ms - (Date.now() - last); if (left <= 0) go(); else timer = setTimeout(go, left); }, stop: () => { if (timer) clearTimeout(timer); timer = null; } };
}
