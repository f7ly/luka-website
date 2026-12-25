// A finger is on a wave's progress line: nothing else moves until it lifts (not the feed, the tabs, the page behind).
import { createContext, useSyncExternalStore } from 'react';

let held = false; const watchers = new Set<() => void>();
export const setSeeking = (on: boolean) => { if (held === on) return; held = on; watchers.forEach((w) => w()); };
export const seekingNow = () => held;
export const useSeeking = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, seekingNow, seekingNow);
/** The feed's own scroll, which waits for the line. */
export const FeedScroll = createContext<any>(null);
/** Calls at most once every `ms`, the last one never lost. `now` takes away what's waiting. */
export function calmly<A>(ms: number, call: (a: A) => void) {
  let last = 0; let timer: ReturnType<typeof setTimeout> | null = null; let next: A;
  const go = () => { timer = null; last = Date.now(); call(next); };
  return { call: (a: A) => { next = a; if (timer) return; const left = ms - (Date.now() - last); if (left <= 0) go(); else timer = setTimeout(go, left); }, stop: () => { if (timer) clearTimeout(timer); timer = null; } };
}
