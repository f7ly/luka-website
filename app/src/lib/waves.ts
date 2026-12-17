// LuKa Waves on the phone: the waves' shape, the calls to the server, and small helpers.
import { useSyncExternalStore } from 'react';
import { api, peek } from './api';

export type WaveAuthor = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; following: boolean };
export type Wave = {
  id: number; kind?: 'video' | 'photo'; video: string; poster: string; caption: string;
  trackId: number | null; /** The song Content ID heard in its own sound. */ matchedTrackId?: number | null; soundStart: number; soundVolume: number; videoVolume: number;
  duration: number; width: number; height: number;
  views: number; likes: number; comments: number; saves: number; shares: number;
  allowComments: boolean; at: string; author: WaveAuthor; liked: boolean; saved: boolean; mine: boolean;
  visibility?: 'everyone' | 'followers' | 'friends' | 'me'; tags?: string[]; allowDownload?: boolean; reposted?: boolean;
  title?: string; location?: string; ai?: boolean; photos?: string[]; allowReuse?: boolean; pinned?: boolean;
  edits?: { filter?: string; speed?: number; trimStart?: number; trimEnd?: number };
  overlays?: { text: string; x: number; y: number; color: string; style: 'plain' | 'box' | 'outline' | 'emoji'; size: number }[];
};
export type WaveComment = { id: number; body: string; at: string; mine: boolean; person: { id: number; name: string; username: string; avatar: string; verified: boolean } };
export type Sounds = { hot: number[]; saved: number[]; recent: number[]; counts: Record<string, number> };

export const MAX_WAVE_SECONDS = 60;

// This session's taste: who and what you just finished, liked, saved, shared or skipped. It goes with
// every For You page, so the next waves turn toward it at once, like TikTok.
const known = new Map<number, Wave>();
const remember = (list: Wave[]) => { for (const w of list) known.set(w.id, w); if (known.size > 600) known.delete(known.keys().next().value as number); };
const taste = { people: new Map<string, number>(), sounds: new Map<string, number>(), tags: new Map<string, number>() };
const personKey = (w: Wave) => (w.author.artistId ? 'a' + w.author.artistId : 'p' + w.author.id);
export function noteTaste(w: Wave | null | undefined, by: number) {
  if (!w || w.mine || !by) return;
  const add = (m: Map<string, number>, k: string, v: number) => { m.delete(k); m.set(k, Math.round(((m.get(k) || 0) + v) * 10) / 10); if (m.size > 40) m.delete(m.keys().next().value as string); };
  add(taste.people, personKey(w), by);
  if (w.trackId) add(taste.sounds, String(w.trackId), by * 0.7);
  for (const tg of w.tags || []) add(taste.tags, tg, by * 0.6);
}
const packed = (m: Map<string, number>, max: number) => [...m].filter(([, v]) => v).slice(-max).map(([k, v]) => `${k.replace(/[,:]/g, '')}:${v}`).join(',');
export const feed = (tab: 'foryou' | 'following', token: string | null, opts: { skip?: number[]; before?: string } = {}) => {
  const q = new URLSearchParams({ tab });
  if (opts.skip?.length) q.set('skip', opts.skip.slice(-300).join(','));
  if (tab === 'foryou') {
    if (taste.people.size) q.set('people', packed(taste.people, 40));
    if (taste.sounds.size) q.set('sounds', packed(taste.sounds, 30));
    if (taste.tags.size) q.set('tags', packed(taste.tags, 30));
  }
  if (opts.before) q.set('before', opts.before);
  return api<{ waves: Wave[]; signIn?: boolean }>(`/api/app/w/feed?${q}`, { token }).then((r) => { remember(r.waves || []); return r; });
};
export const listOf = (kind: 'person' | 'artist' | 'sound', id: number, token: string | null) => api<{ waves: Wave[]; count: number }>(`/api/app/w/${kind}/${id}`, { token });
export const savedWaves = (token: string | null) => api<{ waves: Wave[] }>('/api/app/w/saved', { token });
export const oneWave = (id: number, token: string | null) => api<{ wave: Wave }>(`/api/app/w/waves/${id}`, { token });
export const soundsList = (token: string | null) => api<Sounds>('/api/app/w/sounds', { token });

export const toggle = (id: number, what: 'like' | 'save' | 'not-interested' | 'repost', on: boolean, token: string | null) =>
  (noteTaste(known.get(id), (on ? 1 : -1) * ({ like: 1.5, save: 2, repost: 2, 'not-interested': 4 }[what] * (what === 'not-interested' ? -1 : 1))),
  api(`/api/app/w/waves/${id}/${what}`, { method: on ? 'POST' : 'DELETE', token }).catch(() => {}));
export const saveSound = (trackId: number, on: boolean, token: string | null) =>
  api(`/api/app/w/sounds/${trackId}/save`, { method: on ? 'POST' : 'DELETE', token }).catch(() => {});
export const reportView = (id: number, seconds: number, done: boolean, token: string | null) =>
  (noteTaste(known.get(id), done ? 1 : seconds < 2 ? -0.7 : seconds >= 5 ? 0.3 : 0),
  api(`/api/app/w/waves/${id}/view`, { method: 'POST', body: { seconds: Math.round(seconds * 10) / 10, done }, token }).catch(() => {}));
export const reportShare = (id: number, token: string | null) => (noteTaste(known.get(id), 2), api(`/api/app/w/waves/${id}/share`, { method: 'POST', token }).catch(() => {}));

/** 1234 → 1.2K, 2500000 → 2.5M. */
export function short(n: number) {
  if (n < 1000) return String(n);
  if (n < 1e6) return (n / 1000).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, '') + 'K';
  return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
}
export const clock = (s: number) => { const v = Math.max(0, Math.round(s)); return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0'); };

// Changes made on one screen (a like, a save, a comment count) show on the others at once.
const changes = new Map<number, Partial<Wave>>();
const watchers = new Set<() => void>();
let version = 0;
export function patchWave(id: number, patch: Partial<Wave>) { changes.set(id, { ...(changes.get(id) || {}), ...patch }); version++; watchers.forEach((f) => f()); }
export const withChanges = (w: Wave): Wave => { const c = changes.get(w.id); return c ? { ...w, ...c } : w; };
export const subscribeWaves = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
export const wavesVersion = () => version;

/** Opens @username's Waves profile. */
export async function openMention(name: string, token: string | null, push: (to: any) => void) {
  try {
    const r = await api<{ kind: 'artist' | 'person'; id: number }>(`/api/app/w/profile/user/${encodeURIComponent(name)}`, { token });
    push({ pathname: '/wave-profile', params: { kind: r.kind, id: String(r.id) } });
  } catch { /* no one by that name */ }
}

/** The wave being opened in Edit post, so the screen fills in at once. */
const stash = new Map<number, Wave>();
export const stashWave = (w: Wave) => { stash.set(w.id, w); };
export const stashedWave = (id: number) => { const w = stash.get(id); return w ? withChanges(w) : null; };


/** The Waves tab's lists, kept while the app runs; the first page starts loading at launch so the
 *  tab opens with waves already there (the last ones seen show at once after a restart). */
export const feedKept: Record<'foryou' | 'following', Wave[]> = { foryou: [], following: [] };
export async function primeFeed(token: string | null) {
  if (feedKept.foryou.length) return;
  const old = peek<{ waves: Wave[] }>('/api/app/w/feed?tab=foryou', token);
  if (old?.waves?.length) feedKept.foryou = old.waves;
  try {
    const r = await feed('foryou', token);
    if (r.waves.length) feedKept.foryou = r.waves;
    const { Image } = require('expo-image');
    Image.prefetch(r.waves.slice(0, 4).map((w) => w.poster || (w.kind === 'photo' ? w.video : '')).filter(Boolean)).catch?.(() => {});
  } catch { /* the tab tries again */ }
}

// How the feed is watched, chosen in the share sheet like TikTok: playback speed, and Clear display
// (just the wave, no buttons or text, until you turn it back).
type Viewing = { speed: number; clear: boolean };
let viewing: Viewing = { speed: 1, clear: false };
const viewWatchers = new Set<() => void>();
export const setViewing = (patch: Partial<Viewing>) => { viewing = { ...viewing, ...patch }; viewWatchers.forEach((f) => f()); };
export const useViewing = () => useSyncExternalStore((f) => { viewWatchers.add(f); return () => { viewWatchers.delete(f); }; }, () => viewing, () => viewing);

/** Saves a wave (its video, or every photo) to the phone's photos. */
export async function downloadWave(w: Wave) {
  const FS = require('expo-file-system/legacy');
  const ML = require('expo-media-library/legacy');
  const ok = await ML.requestPermissionsAsync(true);
  if (!ok?.granted) return false;
  const files = w.kind === 'photo' ? (w.photos?.length ? w.photos : [w.video]) : [w.video];
  for (let i = 0; i < files.length; i++) {
    const to = FS.cacheDirectory + `wave-${w.id}-${i}` + (w.kind === 'photo' ? '.jpg' : '.mp4');
    const got = await FS.downloadAsync(files[i], to);
    await ML.saveToLibraryAsync(got.uri);
  }
  return true;
}
