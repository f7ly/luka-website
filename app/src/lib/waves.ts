// LuKa Waves on the phone: the waves' shape, the calls to the server, and small helpers.
import { api, peek } from './api';

export type WaveAuthor = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; following: boolean };
export type Wave = {
  id: number; kind?: 'video' | 'photo'; video: string; poster: string; caption: string;
  trackId: number | null; soundStart: number; soundVolume: number; videoVolume: number;
  duration: number; width: number; height: number;
  views: number; likes: number; comments: number; saves: number; shares: number;
  allowComments: boolean; at: string; author: WaveAuthor; liked: boolean; saved: boolean; mine: boolean;
  visibility?: 'everyone' | 'followers' | 'friends' | 'me'; tags?: string[]; allowDownload?: boolean; reposted?: boolean;
  title?: string; location?: string; ai?: boolean; photos?: string[]; allowReuse?: boolean;
  edits?: { filter?: string; speed?: number; trimStart?: number; trimEnd?: number };
  overlays?: { text: string; x: number; y: number; color: string; style: 'plain' | 'box' | 'outline' | 'emoji'; size: number }[];
};
export type WaveComment = { id: number; body: string; at: string; mine: boolean; person: { id: number; name: string; username: string; avatar: string; verified: boolean } };
export type Sounds = { hot: number[]; saved: number[]; recent: number[]; counts: Record<string, number> };

export const MAX_WAVE_SECONDS = 60;

export const feed = (tab: 'foryou' | 'following', token: string | null, opts: { skip?: number[]; before?: string } = {}) => {
  const q = new URLSearchParams({ tab });
  if (opts.skip?.length) q.set('skip', opts.skip.slice(-300).join(','));
  if (opts.before) q.set('before', opts.before);
  return api<{ waves: Wave[]; signIn?: boolean }>(`/api/app/w/feed?${q}`, { token });
};
export const listOf = (kind: 'person' | 'artist' | 'sound', id: number, token: string | null) => api<{ waves: Wave[]; count: number }>(`/api/app/w/${kind}/${id}`, { token });
export const savedWaves = (token: string | null) => api<{ waves: Wave[] }>('/api/app/w/saved', { token });
export const oneWave = (id: number, token: string | null) => api<{ wave: Wave }>(`/api/app/w/waves/${id}`, { token });
export const soundsList = (token: string | null) => api<Sounds>('/api/app/w/sounds', { token });

export const toggle = (id: number, what: 'like' | 'save' | 'not-interested' | 'repost', on: boolean, token: string | null) =>
  api(`/api/app/w/waves/${id}/${what}`, { method: on ? 'POST' : 'DELETE', token }).catch(() => {});
export const saveSound = (trackId: number, on: boolean, token: string | null) =>
  api(`/api/app/w/sounds/${trackId}/save`, { method: on ? 'POST' : 'DELETE', token }).catch(() => {});
export const reportView = (id: number, seconds: number, done: boolean, token: string | null) =>
  api(`/api/app/w/waves/${id}/view`, { method: 'POST', body: { seconds: Math.round(seconds * 10) / 10, done }, token }).catch(() => {});
export const reportShare = (id: number, token: string | null) => api(`/api/app/w/waves/${id}/share`, { method: 'POST', token }).catch(() => {});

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
