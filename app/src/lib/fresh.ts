// Everything on screen stays as it really is, without pulling: a page is read again (quietly, nothing jumps) when
// something you did changed it, when the server says something changed for you, when you come back to it, and now
// and then while you're looking at it, for what other people do.
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { making, onMade } from './api';
import { onLive, liveOn, subscribeLive, type LiveNote } from './live';

export type Change = { mine: boolean; note?: LiveNote };
const watchers = new Set<(c: Change) => void>();
const tell = (c: Change) => watchers.forEach((f) => { try { f(c); } catch { /* one screen's problem stays there */ } });
export const onChange = (f: (c: Change) => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
onMade(() => tell({ mine: true }));
onLive((note) => { if (note.t === 'fresh' || note.t === 'alert') tell({ mine: false, note }); });
// The connection is back: something may have changed meanwhile.
let was = false;
subscribeLive(() => { const now = liveOn(); if (now && !was) tell({ mine: false }); was = now; });

/** Reads this page again whenever it may have changed. `on` false: it isn't being looked at. */
export function useFresh(load: () => unknown, { on = true, every = 20, mine = true, when }: { on?: boolean; /** Seconds between looks while it's open. */ every?: number; /** Whether what you do here counts too. */ mine?: boolean; when?: (c: Change) => boolean } = {}) {
  const now = useRef(load); now.current = load;
  const test = useRef(when); test.current = when;
  const seen = useRef(false); const stale = useRef(false); const last = useRef(Date.now());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const read = useCallback((wait: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null;
      // Something you just did is on its way: read once it's there, so it never jumps back.
      if (making()) { stale.current = true; return; }
      stale.current = false; last.current = Date.now(); now.current(); }, wait);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => onChange((c) => {
    if ((c.mine && !mine) || (test.current && !test.current(c))) return;
    if (seen.current) read(c.mine ? 150 : 350); else stale.current = true;
  }), [mine, read]);
  useFocusEffect(useCallback(() => {
    if (!on) return;
    seen.current = true;
    // Back on it: at once if something changed, or it's been a few seconds.
    if (stale.current || Date.now() - last.current > 4000) read(0);
    const tick = setInterval(() => { if (AppState.currentState !== 'background') read(0); }, every * 1000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') read(200); });
    return () => { seen.current = false; clearInterval(tick); sub.remove(); };
  }, [on, every, read]));
}
