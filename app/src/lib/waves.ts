// LuKa Waves on the phone: the waves' shape, the calls to the server, and small helpers.
import { useSyncExternalStore } from 'react';
import { api, peek } from './api';
import { originalTrack, type Original } from './originals';
import type { Edits } from '../components/WaveLook';
import type { Overlay } from './waveDraft';
import Storage, { readNow } from './storage';
import { keepList, keepWaves, keptList, noteWaveSeen, whenDropped } from './wavesDb';

export type WaveAuthor = { labels?: string[]; id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; following: boolean; /** A story of theirs is up. */ story?: 'new' | 'seen'; /** The picture behind their profile's top. */ behind?: string };
export type Wave = {
  id: number; kind?: 'video' | 'photo'; video: string; poster: string; caption: string;
  trackId: number | null; /** The song Content ID heard in its own sound. */ matchedTrackId?: number | null; /** Its original sound (its own, or another wave's). */ original?: import('./originals').Original; soundStart: number; soundVolume: number; videoVolume: number;
  duration: number; width: number; height: number;
  views: number; likes: number; comments: number; saves: number; shares: number;
  /** What's in the picture, for whoever can't see it. */ alt?: string; allowComments: boolean; at: string; author: WaveAuthor; liked: boolean; saved: boolean; mine: boolean; /** Yours only: being checked before it goes out, or taken down for breaking the rules. */ state?: 'checking' | 'blocked' | 'review' | /** (The app's own account.) */ 'hidden' | 'banned';
  visibility?: 'everyone' | 'followers' | 'friends' | 'me'; tags?: string[]; allowDownload?: boolean; reposted?: boolean;
  /** What's said in it, by the second; shown to everyone when its maker turned it on. */ words?: Said[]; wordsShow?: boolean;
  title?: string; location?: string; ai?: boolean; photos?: string[]; allowReuse?: boolean; pinned?: boolean;
  edits?: Edits;
  /** It opens with a part of someone else's wave. */ stitch?: Stitch;
  overlays?: Overlay[];
  /** A question on it (numbers come once you've answered). */
  poll?: { question: string; options: string[]; x: number; y: number; voted: number | null; results: number[] | null; total: number } | null;
  /** People tagged in it. */
  people?: { id: number; artistId?: number; name: string; username: string; avatar: string; verified?: boolean }[];
  /** Who shares it with its maker, who was asked (only its maker sees), and whether you are asked. */
  partners?: { id: number; artistId?: number; name: string; username: string; avatar: string; verified?: boolean }[];
  partnersAsked?: { id: number; artistId?: number; name: string; username: string; avatar: string; verified?: boolean }[];
  askedToJoin?: boolean;
  /** Asked before the tag shows: you, or (on your own) whoever hasn't answered. */ askedToTag?: boolean; peopleAsked?: { id: number; artistId?: number; name: string; username: string; avatar: string; verified?: boolean }[];
  /** Its maker keeps how many liked it to themselves. */ likesHidden?: boolean;
  /** The playlist it's in, and where. */
  series?: { id: number; name: string; at: number; count: number };
  /** "Repost to followers" comes up on it by itself. */
  nudge?: boolean;
  /** Why For You showed it (follow, tag:…, sound, …). */
  why?: string[];
  reposts?: number; /** A private account's: not passed on. */ noRepost?: boolean;
  /** What you said with your repost. */
  myNote?: string;
  /** People you follow who liked it. */
  likedBy?: { id: number; artistId?: number; name: string; avatar: string }[];
  /** People you follow who reposted it. */
  /** How many of the people you follow reposted it. */ repostedCount?: number; repostedBy?: { id: number; artistId?: number; name: string; avatar: string; /** What they said with it. */ note?: string }[];
  /** The comment it answers. */
  replyTo?: { id: number; waveId: number; name: string; avatar: string; text: string } | null;
};
export type Stitch = { waveId: number; video: string; poster: string; from: number; seconds: number; speed: number; filter?: string; width: number; height: number; trackId: number | null; soundStart: number; soundVolume: number; videoVolume: number; name: string; username: string };
export type FeedTab = 'foryou' | 'following' | 'friends' | 'community' | 'city';
export type WaveComment = { id: number; body: string; at: string; mine: boolean; person: { id: number; name: string; username: string; avatar: string; verified: boolean } };
export type Sounds = { hot: number[]; saved: number[]; recent: number[]; counts: Record<string, number>; /** The saved ones that are a wave's own sound (below zero in `saved`). */ originals?: Original[] };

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
// The version of For You this phone is on (the server keeps each watch with it, to compare them).
let feedVersion = '';
/** Start over (Content preferences › Refresh your For You feed). */
export function forgetTaste() { taste.people.clear(); taste.sounds.clear(); taste.tags.clear(); feedKept.foryou = []; feedAt.foryou = 0; }
// Whose waves these are (for keeping likes and counts on the phone).
let lastToken: string | null = null;
export const feed = (tab: FeedTab, token: string | null, opts: { skip?: number[]; before?: string } = {}) => {
  const q = new URLSearchParams({ tab });
  if (opts.skip?.length) q.set('skip', opts.skip.slice(-300).join(','));
  if (tab === 'foryou') {
    if (taste.people.size) q.set('people', packed(taste.people, 40));
    if (taste.sounds.size) q.set('sounds', packed(taste.sounds, 30));
    if (taste.tags.size) q.set('tags', packed(taste.tags, 30));
  }
  if (opts.before) q.set('before', opts.before);
  const region = tab === 'city' ? picked : null; if (region) q.set('city', region.en);
  lastToken = token;
  return api<{ waves: Wave[]; signIn?: boolean; version?: string; city?: City | null }>(`/api/app/w/feed?${q}`, { token }).then((r) => { if (tab === 'city' && region !== picked) throw new Error('another region'); remember(r.waves || []); if (r.city && !region) setCity(r.city); if (r.version) feedVersion = r.version; return r; });
};
// The city the feed was asked from (its name in both languages), for the tab that carries it.
export type City = { ar: string; en: string };
const keptCity = (key: string): City | null => { try { return JSON.parse(readNow(key) || 'null'); } catch { return null; } };
let city = keptCity('luka.waves.city'); let picked = keptCity('luka.waves.region');
const cityWatchers = new Set<() => void>(); const onCity = (w: () => void) => { cityWatchers.add(w); return () => { cityWatchers.delete(w); }; };
function setCity(next: City) { if (city?.en === next.en) return; city = next; Storage.setItem('luka.waves.city', JSON.stringify(next)).catch(() => {}); cityWatchers.forEach((w) => w()); }
/** The city that tab shows: the one picked, or the one you're in. */
export const useCity = () => useSyncExternalStore(onCity, () => picked || city, () => picked || city);
export const useRegion = () => useSyncExternalStore(onCity, () => picked, () => picked);
export const currentCity = () => city;
/** Another region (null: the one you're in): the tab begins again with its waves. */
export function pickRegion(next: City | null) {
  if (picked?.en === next?.en) return;
  picked = next; Storage.setItem('luka.waves.region', JSON.stringify(next)).catch(() => {});
  feedKept.city = []; feedAt.city = 0; delete readTo.city; for (const k of [...freshTabs]) if (k.endsWith('city')) freshTabs.delete(k);
  keepList(lastToken, 'city', []); cityWatchers.forEach((w) => w()); feedWatchers.forEach((f) => f('city'));
}
export type SoundWaves = { waves: Wave[]; count: number; /** The trdd's length. */ seconds?: number; /** The trdd is yours. */ mine?: boolean; /** The wave its artist put first (0: none). */ featured?: number };
export const listOf = (kind: 'person' | 'artist' | 'sound', id: number, token: string | null) => api<SoundWaves>(kind === 'sound' && id < 0 ? `/api/app/w/original/${-id}` : `/api/app/w/${kind}/${id}`, { token });
export const savedWaves = (token: string | null) => api<{ waves: Wave[] }>('/api/app/w/saved', { token });
export const oneWave = (id: number, token: string | null) => api<{ wave: Wave }>(`/api/app/w/waves/${id}`, { token });
/** Clips' own sounds among them can then be found by their number, like songs. */
export const knowSounds = <S extends Sounds | undefined>(r: S): S => { r?.originals?.forEach((o) => originalTrack(o)); return r; };
export const soundsList = (token: string | null) => api<Sounds>('/api/app/w/sounds', { token }).then(knowSounds);

export const toggle = (id: number, what: 'like' | 'save' | 'not-interested' | 'repost', on: boolean, token: string | null) =>
  (noteTaste(known.get(id), (on ? 1 : -1) * ({ like: 1.5, save: 2, repost: 2, 'not-interested': 4 }[what] * (what === 'not-interested' ? -1 : 1))),
  api(`/api/app/w/waves/${id}/${what}`, { method: on ? 'POST' : 'DELETE', token }).catch(() => {}));
/** Your like, save or repost (with or without words), on or off: there at once; one after another however fast it's
 *  tapped, so what's kept is always the last; then the numbers as the database has them; and put back as it was, with the
 *  reason, if it can't be. */
type Mark = 'like' | 'save' | 'repost'; type Numbers = { likes?: number; saves?: number; reposts?: number };
const FIELD = { like: ['liked', 'likes'], save: ['saved', 'saves'], repost: ['reposted', 'reposts'] } as const;
const turns = new Map<string, Promise<unknown>>();
export function setMark(w: Wave, what: Mark, on: boolean, token: string | null, note?: string): Promise<void> {
  const [flag, field] = FIELD[what]; const key = what + w.id; const had = Boolean(w[flag]); const n = Number(w[field]) || 0;
  const was: Partial<Wave> = { [flag]: had, [field]: n, ...(what === 'repost' ? { myNote: w.myNote || '' } : {}) };
  patchWave(w.id, { [flag]: on, [field]: Math.max(on ? 1 : 0, n + Number(on) - Number(had)), ...(what === 'repost' ? { myNote: on ? note ?? (w.myNote || '') : '' } : {}) });
  if (on !== had) noteTaste(known.get(w.id), (on ? 1 : -1) * (what === 'like' ? 1.5 : 2));
  // (Another account meanwhile: this was never about its marks.)
  const whose = lastToken; const put = (p: Partial<Wave>) => { if (lastToken === whose) patchWave(w.id, p); };
  const mine: Promise<void> = (turns.get(key) || Promise.resolve()).catch(() => {})
    .then(() => api<Numbers>(`/api/app/w/waves/${w.id}/${what}`, { method: on ? 'POST' : 'DELETE', token, ...(note !== undefined ? { body: { note } } : {}) }))
    .then((r) => { if (turns.get(key) === mine && typeof r?.[field] === 'number') put({ [field]: Math.max(r[field]!, on ? 1 : 0) }); }, (e) => { if (turns.get(key) === mine) put(was); throw e; })
    .finally(() => { if (turns.get(key) === mine) turns.delete(key); });
  turns.set(key, mine);
  return mine;
}
export const setRepost = (w: Wave, on: boolean, token: string | null, note?: string) => setMark(w, 'repost', on, token, note);
export const saveSound = (trackId: number, on: boolean, token: string | null) =>
  api(`/api/app/w/sounds/${trackId}/save`, { method: on ? 'POST' : 'DELETE', token }).catch(() => {});
export const reportView = (id: number, seconds: number, done: boolean, token: string | null) =>
  (noteWaveSeen(token, id), noteTaste(known.get(id), done ? 1 : seconds < 2 ? -0.7 : seconds >= 5 ? 0.3 : 0),
  api(`/api/app/w/waves/${id}/view`, { method: 'POST', body: { seconds: Math.round(seconds * 10) / 10, done, feed: feedVersion || undefined }, token }).catch(() => {}));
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
export function patchWave(id: number, patch: Partial<Wave>) { changes.set(id, { ...(changes.get(id) || {}), ...patch }); version++; watchers.forEach((f) => f()); const w = known.get(id); if (w) keepWaves(lastToken, [{ ...w, ...changes.get(id) }]); }
// The same wave with the same changes stays the same object, so only the wave that changed is drawn again.
const merged = new WeakMap<Wave, { c: Partial<Wave>; w: Wave }>();
export const withChanges = (w: Wave): Wave => {
  const c = changes.get(w.id);
  if (!c) return w;
  const had = merged.get(w);
  if (had && had.c === c) return had.w;
  const next = { ...w, ...c };
  merged.set(w, { c, w: next });
  return next;
};
/** A grid hands its waves over when one is opened, so you can swipe on through the rest of it. */
let handed: { key: string; waves: Wave[] } | null = null;
export const handWaves = (waves: Wave[]) => { handed = { key: String(Date.now()), waves }; return handed.key; };
export const handedWaves = (key: string) => (handed && handed.key === key ? handed.waves : null);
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
export const feedKept: Record<FeedTab, Wave[]> = { foryou: [], following: [], friends: [], community: [], city: [] };
/** The wave each tab was left on, so going back to it carries on from there. */
export const feedAt: Record<FeedTab, number> = { foryou: 0, following: 0, friends: 0, community: 0, city: 0 };
// Tabs already brought up to date since the app opened.
const freshTabs = new Set<string>();
// How far back each tab has been read from the server: the next page starts there, whatever order the list is in.
const readTo: Partial<Record<FeedTab, string>> = {};
const noteRead = (tab: FeedTab, waves: Wave[]) => { const last = waves[waves.length - 1]?.at; if (last) readTo[tab] = last; };
export const pageAfter = (tab: FeedTab) => readTo[tab] || feedKept[tab][feedKept[tab].length - 1]?.at;
/** The next page at the end of a tab: how many of it weren't there yet. */
export function addPage(tab: FeedTab, waves: Wave[]) {
  noteRead(tab, waves); const seen = new Set(feedKept[tab].map((w) => w.id)); const more = waves.filter((w) => !seen.has(w.id));
  feedKept[tab] = [...feedKept[tab], ...more]; return more.length;
}
export const tabIsFresh = (tab: FeedTab, token: string | null) => freshTabs.has((token || '') + tab);
const feedWatchers = new Set<(tab: FeedTab) => void>();
/** Told when a tab's list changes behind the screen. */
export const onFeedKept = (f: (tab: FeedTab) => void) => { feedWatchers.add(f); return () => { feedWatchers.delete(f); }; };
/** Yours that aren't for everyone (Only me, Close friends, followers) have no place on the pages anyone sees. */
const mayShow = (tab: FeedTab, list: Wave[]) => list.filter((w) => { if (tab === 'friends') return !w.mine; const v = withChanges(w).visibility; return !v || v === 'everyone' || (tab === 'following' && !w.mine); });
/** The three tabs as they were left, straight from the phone (nothing is fetched). */
let filledFor: string | null | undefined;
// Deleted, hidden, or by someone you blocked: out of every tab, and the one on screen stays where it is.
whenDropped((gone) => {
  for (const tab of Object.keys(feedKept) as FeedTab[]) {
    const list = feedKept[tab]; const rest = list.filter((w) => !gone(w)); if (rest.length === list.length) continue;
    const before = list.slice(0, feedAt[tab] || 0).filter(gone).length;
    feedKept[tab] = rest; feedAt[tab] = Math.max(0, Math.min(rest.length - 1, (feedAt[tab] || 0) - before)); feedWatchers.forEach((f) => f(tab));
  }
});
export function fillFeeds(token: string | null) {
  if (filledFor === token) return;
  // Another account: its own lists, not the last one's.
  if (filledFor !== undefined) {
    for (const tab of ['foryou', 'following', 'friends', 'community', 'city'] as FeedTab[]) { feedKept[tab] = []; feedAt[tab] = 0; delete readTo[tab]; }
    // Nor what the last one liked, saved or watched.
    changes.clear(); known.clear(); stash.clear(); handed = null; taste.people.clear(); taste.sounds.clear(); taste.tags.clear(); feedVersion = ''; version++;
  }
  filledFor = token; lastToken = token;
  for (const tab of ['foryou', 'following', 'friends', 'community', 'city'] as FeedTab[]) if (!feedKept[tab].length) { const old = mayShow(tab, keptList(token, tab)); if (old.length) { feedKept[tab] = old; remember(old); } }
}
/** Puts the server's list in a tab. While you're watching, the wave on screen stays where it is and the
 *  new ones come after it (no jump); otherwise the new list simply takes over. */
export function takeFeed(tab: FeedTab, waves: Wave[], token: string | null, quiet: boolean) {
  noteRead(tab, waves);
  const had = mayShow(tab, feedKept[tab]); waves = mayShow(tab, waves);
  if (had.length !== feedKept[tab].length) feedAt[tab] = Math.min(feedAt[tab] || 0, Math.max(0, had.length - 1));
  if (quiet && had.length) {
    const upTo = had.slice(0, (feedAt[tab] || 0) + 1);
    const latest = new Map(waves.map((w) => [w.id, w]));
    const have = new Set(upTo.map((w) => w.id));
    feedKept[tab] = [...upTo.map((w) => latest.get(w.id) || w), ...waves.filter((w) => !have.has(w.id))];
  } else { feedKept[tab] = waves; feedAt[tab] = 0; }
  freshTabs.add((token || '') + tab);
  keepList(token, tab, quiet ? waves : feedKept[tab]);
  feedWatchers.forEach((f) => f(tab));
}
/** For You as the phone keeps it: from the first one not reached yet, so the app opens on something new. `onward` false: in its own order. */
export function keepOrder(onward: boolean) {
  const list = feedKept.foryou; if (!list.length || !tabIsFresh('foryou', lastToken)) return;
  const from = onward ? (feedAt.foryou || 0) + 1 : 0;
  keepList(lastToken, 'foryou', [...list.slice(from), ...list.slice(0, from)]);
}
const prefetchPictures = (list: Wave[]) => { try { require('expo-image').Image.prefetch(list.slice(0, 5).flatMap((w) => [w.poster || (w.kind === 'photo' ? w.video : ''), w.author?.avatar]).filter(Boolean)).catch?.(() => {}); } catch { /* fine */ } };
export async function primeFeed(token: string | null) {
  fillFeeds(token);
  prefetchPictures(feedKept.foryou);
  if (!tabIsFresh('foryou', token)) {
    try {
      const r = await feed('foryou', token);
      if (token !== filledFor) return;
      if (r.waves.length && !tabIsFresh('foryou', token)) { takeFeed('foryou', r.waves, token, true); prefetchPictures(r.waves); }
    } catch { /* the tab tries again */ }
  }
  // The two beside it, so a swipe finds them ready.
  if (token) for (const tab of ['following', 'friends'] as FeedTab[]) {
    if (tabIsFresh(tab, token)) continue;
    try { const r = await feed(tab, token); if (token === filledFor && !tabIsFresh(tab, token)) { takeFeed(tab, r.waves, token, true); prefetchPictures(r.waves.slice(0, 2)); } } catch { /* later */ }
  }
}

// How the feed is watched, chosen in the share sheet like TikTok: playback speed, and Clear display
// (just the wave, no buttons or text, until you turn it back).
type Viewing = { speed: number; clear: boolean; /** Moves on to the next wave when one ends. */ auto: boolean; /** The words said: as each wave's maker chose, or always / never. */ words?: boolean };
export type Said = { f: number; t: number; w: string };
const WORDS = 'luka.waveWords';
require('./storage').default.getItem(WORDS).then((v: string | null) => { if (v) setViewing({ words: v === '1' }); }).catch(() => {});
/** Kept on the phone: turned on once, it's on for every wave that has words. */
export const setWords = (on: boolean) => { setViewing({ words: on }); require('./storage').default.setItem(WORDS, on ? '1' : '0').catch(() => {}); };
export const showsWords = (w: { words?: Said[]; wordsShow?: boolean }, v: { words?: boolean }) => Boolean(w.words?.length) && (v.words ?? Boolean(w.wordsShow));
let viewing: Viewing = { speed: 1, clear: false, auto: false };
const viewWatchers = new Set<() => void>();
export const setViewing = (patch: Partial<Viewing>) => { viewing = { ...viewing, ...patch }; viewWatchers.forEach((f) => f()); };
export const useViewing = () => useSyncExternalStore((f) => { viewWatchers.add(f); return () => { viewWatchers.delete(f); }; }, () => viewing, () => viewing);

/** Saves a wave (its video, or every photo) to the phone's photos. */
export async function downloadWave(w: Wave, made?: string[]) {
  const FS = require('expo-file-system/legacy');
  const ML = require('expo-media-library/legacy');
  const ok = await ML.requestPermissionsAsync(true);
  if (!ok?.granted) return false;
  // Already made here (with whose they are written on them).
  if (made) { for (const f of made) await ML.saveToLibraryAsync(f); return true; }
  const files = w.kind === 'photo' ? (w.photos?.length ? w.photos : [w.video]) : [w.video];
  for (let i = 0; i < files.length; i++) {
    const to = FS.cacheDirectory + `wave-${w.id}-${i}` + (w.kind === 'photo' ? '.jpg' : '.mp4');
    const got = await FS.downloadAsync(files[i], to);
    await ML.saveToLibraryAsync(got.uri);
  }
  return true;
}

// The dot on the bell: activity since you last looked, and people waiting to follow you.
type SystemNow = { unread: number; last: { kind: string; data: Record<string, any>; at: string } | null };
const NO_SYSTEM: SystemNow = { unread: 0, last: null };
type Kinds = { likes: number; comments: number; followers: number };
const NO_KINDS: Kinds = { likes: 0, comments: 0, followers: 0 };
let badge: { activity: number; requests: number; system: SystemNow; /** What the new activity is. */ kinds?: Kinds } = { activity: 0, requests: 0, system: NO_SYSTEM };
const badgeWatchers = new Set<() => void>();
const setBadge = (next: typeof badge) => { badge = next; badgeWatchers.forEach((f) => f()); };
export const useBadge = () => useSyncExternalStore((f) => { badgeWatchers.add(f); return () => { badgeWatchers.delete(f); }; }, () => badge, () => badge);
const badgeOf = (r?: Partial<typeof badge>) => ({ activity: r?.activity || 0, requests: r?.requests || 0, system: r?.system || NO_SYSTEM, kinds: r?.kinds || NO_KINDS });
let badgeFor: string | null = null;
export const loadBadge = (token: string | null) => {
  // Another account: its own numbers from the phone at once, never the last one's.
  if (token !== badgeFor) { badgeFor = token; setBadge(badgeOf(token ? peek<typeof badge>('/api/app/w/badge', token) : undefined)); }
  if (token) api<typeof badge>('/api/app/w/badge', { token }).then((r) => { if (token === badgeFor) setBadge(badgeOf(r)); }).catch(() => {});
};
export const systemSeen = (token: string | null) => { if (!badge.system.unread) return; setBadge({ ...badge, system: { ...badge.system, unread: 0 } }); if (token) api('/api/app/w/system/read', { method: 'POST', token }).catch(() => {}); };
export const activitySeen = (token: string | null) => { setBadge({ ...badge, activity: 0, kinds: NO_KINDS }); if (token) api('/api/app/w/activity/seen', { method: 'POST', token }).catch(() => {}); };

export type Collection = { id: number; name: string; public: boolean; count: number; covers: string[]; has?: boolean };
