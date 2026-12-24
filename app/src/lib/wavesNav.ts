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

/** Friends' faces for the bar: whoever posted or has a story up. */
export type FriendFace = { id: number; name: string; avatar?: string };
let friendFaces: FriendFace[] = [];
export const setFriendFaces = (next: FriendFace[]) => { if (next.map((p) => p.id + (p.avatar || '')).join() === friendFaces.map((p) => p.id + (p.avatar || '')).join()) return; friendFaces = next; watchers.forEach((w) => w()); };
export const useFriendFaces = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => friendFaces, () => friendFaces);

/** Which page the bar is on: the feed (with Friends), your Inbox or your profile. All of them stand
 *  behind the one bar and stay as you left them; none is a page that slides in over the others. */
export type WavesPlace = 'feed' | 'inbox' | 'profile';
let place: WavesPlace = 'feed';
export const goWaves = (to: WavesPlace) => { if (place === to) return; place = to; watchers.forEach((w) => w()); };
export const placeNow = () => place;
export const useWavesPlace = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, placeNow, placeNow);
