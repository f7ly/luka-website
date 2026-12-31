// Waves' own bottom bar and its page talk through this: which feed is on, and a tap on one.
import { useSyncExternalStore } from 'react';
import { makeMutable } from 'react-native-reanimated';
import type { FeedTab } from './waves';

let on: FeedTab = 'foryou';
const watchers = new Set<() => void>();
const taps = new Set<(tab: FeedTab) => void>();
export const wavesTabNow = () => on;
export const setWavesTab = (tab: FeedTab) => { if (tab === on) return; on = tab; watchers.forEach((w) => w()); };
export const useWavesTab = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => on, () => on);
export const tapWaves = (tab: FeedTab) => taps.forEach((f) => f(tab));
export const onWavesTap = (f: (tab: FeedTab) => void) => { taps.add(f); return () => { taps.delete(f); }; };

/** Which page the bar is on: the feed (with Friends), your Inbox or your profile. All of them stand
 *  behind the one bar and stay as you left them; none is a page that slides in over the others. */
export type WavesPlace = 'feed' | 'inbox' | 'profile';
let place: WavesPlace = 'feed';
export const goWaves = (to: WavesPlace) => { if (place === to) return; place = to; watchers.forEach((w) => w()); };
export const placeNow = () => place;
export const useWavesPlace = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, placeNow, placeNow);

const homes = new Set<() => void>();
/** Waves as it opens: the feed, on For You. */
export function freshWaves() { place = 'feed'; on = 'foryou'; homes.forEach((f) => f()); watchers.forEach((w) => w()); }
export const onFreshWaves = (f: () => void) => { homes.add(f); return () => { homes.delete(f); }; };

/** How far a wave's maker has come in over the feed (0 to 1): the page under it, its bar too, moves a little the same way and is covered. */
export const sideAt = makeMutable(0);
/** How much of the way the page underneath goes. */
export const UNDER = 0.3;
/** How far a sheet over the feed has come up (0 to 1): the bar under it is out of its way. */
export const overAt = makeMutable(0);
