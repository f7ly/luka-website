// Waves' own bottom bar and its page talk through this: which feed is on, and a tap on one.
import { useSyncExternalStore } from 'react';
import type { FeedTab } from './waves';

let on: FeedTab = 'foryou';
const watchers = new Set<() => void>();
const taps = new Set<(tab: FeedTab) => void>();
export const setWavesTab = (tab: FeedTab) => { if (tab === on) return; on = tab; watchers.forEach((w) => w()); };
export const useWavesTab = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => on, () => on);
export const tapWaves = (tab: FeedTab) => taps.forEach((f) => f(tab));
export const onWavesTap = (f: (tab: FeedTab) => void) => { taps.add(f); return () => { taps.delete(f); }; };
