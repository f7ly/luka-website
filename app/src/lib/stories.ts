// Stories (24 hours), like Instagram: the tray of people and artists you follow (yours first), what
// you've seen, and posting one (it goes up in the background; the tray shows it on its way).
import { Platform } from 'react-native';
import { Image } from 'expo-image';
import { useSyncExternalStore } from 'react';
import { api, peek } from './api';
import { adoptMedia, keepAhead } from './mediaCache';
import { noteStorySeen, storiesSeenLocal } from './localData';
import { ONE_FILE, PIECE, put, putInPieces, type File, type Trip, SLOTS_LAST, newKey, ownCopy, steady, trip } from './waveUpload';
import { isDrop, whenBack } from './net';
import { droppedKeys, forgetPost, sendDrops } from './postDrops';
import type { Original } from './originals';
import type { Overlay } from './waveDraft';
import { onWho, whoNow } from './who';
import type { StoryLayout, StorySticker } from '../components/StoryLayers';

export type Story = {
  /** What's been said under it: how many, and the last. */ comments?: number; comment?: { id: number; body: string; name: string; avatar: string };
  /** Hidden or banned (the app's own account sees it still). */ hidden?: boolean;
  id: number; kind: 'photo' | 'video'; media: string; poster: string; duration: number; trackId: number | null; /** The song Content ID heard in its own sound. */ matchedTrackId?: number | null; /** Another wave's original sound heard in it. */ original?: Original; soundStart: number; caption: string; at: string; seen: boolean; mine: boolean;
  overlays?: Overlay[]; stickers?: StorySticker[]; closeFriends?: boolean; /** Yours, for the people who follow you. */ forFollowers?: boolean; /** Yours, sent only to people in Messages. */ onlySent?: boolean; videoMuted?: boolean; replies?: boolean; /** Its owner doesn't let it be sent in Messages, or added to another's story. */ noSend?: boolean; noReshare?: boolean; filter?: string; liked?: boolean; layout?: StoryLayout | null; drawing?: string;
  /** Yours, still going up (shown from the phone meanwhile), or it couldn't go up. */ uploading?: boolean; failed?: boolean;
  /** Yours: how many saw it (and liked it), and the last few faces. */ views?: number; likes?: number; /** The faces of the ones who liked it (for the hearts floating up). */ likers?: { name: string; avatar: string }[]; viewers?: { name: string; avatar: string }[];
};
export type StoryOwner = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean };
export type StoryGroup = { key: string; owner: StoryOwner; mine: boolean; stories: Story[]; allSeen: boolean; latest: string; muted?: boolean; closeFriends?: boolean; /** A highlight: its number and name (the owner's own key beside it). */ highlight?: number; title?: string; ownerKey?: string };

let groups: StoryGroup[] = [];
// Each account's own: a story of one is never shown on, or sent from, another account on this phone.
const posting = new Map<number, 'up' | 'failed'>();
const setPosting = (owner: number, state: 'up' | 'failed' | null) => { if (state) posting.set(owner, state); else posting.delete(owner); };
let version = 0;
const watchers = new Set<() => void>();
const changed = () => { version++; watchers.forEach((w) => w()); };
const subscribe = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };

export const storiesNow = () => groups;
/** A story going up right now ('up'), just failed, or nothing. */
export const storyPostingNow = () => posting.get(whoNow()) || null;
export const anyStoryUp = () => [...posting.values()].includes('up');
export const useStories = () => useSyncExternalStore(subscribe, () => groups, () => groups);
export const useStoryPosting = () => useSyncExternalStore((f) => { const a = subscribe(f); const b = onWho(f); return () => { a(); b(); }; }, storyPostingNow, storyPostingNow);

/** What you watched with no connection (still on its way to the server) stays watched. */
function withLocalSeen(list: StoryGroup[]) {
  const ids = list.flatMap((g) => g.stories.filter((s) => !s.seen && !s.mine).map((s) => s.id));
  const local = storiesSeenLocal(ids);
  if (!local.size) return list;
  return list.map((g) => {
    const stories = g.stories.map((s) => (local.has(s.id) ? { ...s, seen: true } : s));
    return { ...g, stories, allSeen: stories.every((s) => s.seen || s.mine) };
  });
}

let asked: string | null = null;
export function loadStories(token: string | null) {
  wakeStories(token);
  // Another account's stories go at once.
  if (asked !== token) { asked = token; groups = []; }
  if (!token) { groups = []; changed(); return Promise.resolve(); }
  const cached = peek<{ groups: StoryGroup[] }>('/api/app/w/stories', token);
  if (cached && !groups.length) { groups = withPending(withLocalSeen(cached.groups || [])); changed(); }
  return api<{ groups: StoryGroup[] }>('/api/app/w/stories', { token }).then((r) => { if (asked !== token) return; groups = withPending(withLocalSeen(r.groups || [])); changed(); fetchAhead(groups); }).catch(() => {});
}

/** How long a story's file stays on the phone: its 24 hours, or for good when it's kept in a highlight. */
export const keepUntil = (at: string) => { const end = (Date.parse(at) || Date.now()) + 24 * 36e5; return end > Date.now() ? end : 0; };

/** Stories you haven't seen, onto the phone ahead of time (pictures and videos), so each one opens
 *  at once with no loading. Videos are kept until the story's 24 hours are over. */
export function fetchAhead(list: StoryGroup[], perGroup = 3) {
  const videos: { url: string; until: number }[] = [];
  const pictures: string[] = [];
  for (const g of list) {
    // Yours and a highlight's: from the first one; others': the ones you haven't seen.
    const unseen = g.mine || g.highlight ? g.stories.filter((s) => s.id > 0) : g.stories.filter((s) => !s.seen);
    for (const s of (unseen.length ? unseen : g.stories.slice(-1)).slice(0, perGroup)) {
      const until = keepUntil(s.at);
      if (s.kind === 'video') videos.push({ url: s.media, until });
      const still = s.kind === 'photo' ? s.media : s.poster;
      if (still) pictures.push(still);
    }
  }
  if (pictures.length) Image.prefetch(pictures.slice(0, 40), 'memory-disk').catch(() => {});
  if (videos.length) keepAhead(videos.slice(0, 20));
}

/** Seen: the ring turns grey at once; the owner is told behind. */
export function markSeen(id: number, token: string | null) {
  let hit = false;
  groups = groups.map((g) => {
    if (!g.stories.some((s) => s.id === id && !s.seen)) return g;
    hit = true;
    const stories = g.stories.map((s) => (s.id === id ? { ...s, seen: true } : s));
    return { ...g, stories, allSeen: stories.every((s) => s.seen || s.mine) };
  });
  if (hit) changed();
  noteStorySeen(id);
  api(`/api/app/w/stories/${id}/view`, { method: 'POST', token }).catch(() => {});
}

// Opened from a profile: that person's stories, handed to the viewer.
let handed: StoryGroup[] = [];
export const handStories = (list: StoryGroup[]) => { handed = list; };
export const handedStories = () => handed;
export const storiesOf = (kind: 'person' | 'artist', id: number, token: string | null) =>
  api<{ groups: StoryGroup[] }>(`/api/app/w/stories/of/${kind}/${id}`, { token }).then((r) => withLocalSeen(r.groups || [])).catch(() => [] as StoryGroup[]);

// ---------- Highlights and the archive ----------
export type Highlight = { id: number; title: string; count: number; cover: string; coverId?: number; /** Something in it you haven't opened. */ fresh?: boolean; /** Its stories, ready to play. */ group?: StoryGroup };
export type ArchivedStory = Story & { expired?: boolean };
const highlightsPath = (kind: 'person' | 'artist', id: number) => `/api/app/w/highlights/of/${kind}/${id}?full=1`;
/** What's on the phone already (shown at once), then the server's. */
export const highlightsKept = (kind: 'person' | 'artist', id: number, token: string | null) => peek<{ highlights: Highlight[] }>(highlightsPath(kind, id), token)?.highlights || null;
export const highlightsOf = (kind: 'person' | 'artist', id: number, token: string | null) =>
  api<{ highlights: Highlight[] }>(highlightsPath(kind, id), { token }).then((r) => r.highlights || []);
const highlightWatchers = new Set<() => void>();
/** Called when a highlight of yours was made or changed anywhere in the app. */
export const onHighlights = (w: () => void) => { highlightWatchers.add(w); return () => { highlightWatchers.delete(w); }; };
const highlightsChanged = () => highlightWatchers.forEach((w) => w());
/** Opens a profile's highlights in the viewer, all of them handed over, so a swipe goes to the next. */
export async function handHighlights(list: Highlight[], id: number, token: string | null) {
  let ready = list.filter((h) => h.group?.stories.length).map((h) => h.group!);
  if (!ready.some((g) => g.highlight === id)) ready = [(await api<{ group: StoryGroup }>(`/api/app/w/highlights/${id}`, { token })).group];
  handed = ready;
  return 'h' + id;
}
export const highlightSeen = (id: number, token: string | null) => { api(`/api/app/w/highlights/${id}/seen`, { method: 'POST', token }).catch(() => {}); };
export const orderHighlights = (ids: number[], token: string | null) => api('/api/app/w/highlights/order', { method: 'PUT', body: { ids }, token }).then(highlightsChanged);
export const loadArchive = (token: string | null) =>
  api<{ stories: ArchivedStory[] }>('/api/app/w/stories/archive', { token }).then((r) => r.stories || []);
export const makeHighlight = (title: string, storyIds: number[], asArtist: boolean, token: string | null, cover?: number) =>
  api<{ highlight: { id: number; title: string } }>('/api/app/w/highlights', { method: 'POST', body: { title, storyIds, asArtist, cover }, token }).then((r) => { highlightsChanged(); return r.highlight; });
export const changeHighlight = (id: number, change: { title?: string; add?: number[]; remove?: number[]; cover?: number; /** All of it, in its order. */ stories?: number[] }, token: string | null) =>
  api(`/api/app/w/highlights/${id}`, { method: 'PATCH', body: change, token }).then(highlightsChanged);
export const deleteHighlight = (id: number, token: string | null) => api(`/api/app/w/highlights/${id}`, { method: 'DELETE', token }).then(highlightsChanged);

/** One story by itself (from Messages), as a group of one, or null when it's gone. */
export const oneStory = (id: number, token: string | null) =>
  api<{ group: StoryGroup }>(`/api/app/w/stories/one/${id}`, { token }).then((r) => r.group || null).catch(() => null);
/** Yours, from its More menu: replies off or on, archive it now, or mention someone on it. */
export const changeStory = (id: number, change: { allowReplies?: boolean; archive?: boolean; mention?: { id: number; username: string } }, token: string | null) =>
  api(`/api/app/w/stories/${id}`, { method: 'PATCH', body: change, token });
/** Send a story to people in Messages. */
export const sendStory = (id: number, to: number[], token: string | null) =>
  api<{ sent: number }>(`/api/app/w/stories/${id}/send`, { method: 'POST', body: { to }, token });

// ---------- Who saw yours ----------
export type Viewer = StoryOwner & { at: string; liked?: boolean; reaction?: string | null; following?: boolean; followsYou?: boolean };
export type StickerResult = { at: number; type: 'poll' | 'quiz' | 'slider' | 'question'; title: string; answer?: number; emoji?: string; count?: number; average?: number | null;
  options?: { label: string; count: number; people: StoryOwner[] }[]; people?: (StoryOwner & { value: number })[]; answers?: (StoryOwner & { key: number; text: string })[] };
export type Viewers = { count: number; likes: number; people: Viewer[]; replies?: (Viewer & { key: number; text: string; kind: string })[]; stickers?: StickerResult[] };
export type StoryNumbers = { views: number; likes: number; reactions: number; followers: number; replies: number; sent: number; hours: { at: string; n: number }[];
  steps: { forward: number; back: number; exits: number; nexts: number; done: number; replays: number; profile: number; link: number; shares: number; people: number; seconds: number } };
export type StoryMonth = { stories: number; views: number; people: number; likes: number; average: number; best: number | null; fans: (StoryOwner & { n: number })[] };
export const storyMonth = (token: string | null) => api<StoryMonth>('/api/app/w/stories/month', { token });
// Kept while the app is open: the list is there at once each time, and refreshes behind.
export const viewersKept = new Map<number, Viewers>();
export const viewersOfStory = (id: number, token: string | null) => api<Viewers>(`/api/app/w/stories/${id}/viewers`, { token }).then((r) => { viewersKept.set(id, r); return r; });
export const numbersOfStory = (id: number, token: string | null) => api<StoryNumbers>(`/api/app/w/stories/${id}/numbers`, { token });

/** Off the tray on this phone at once; the way back, if the server says no. */
function takeOff(id: number) {
  const was = groups;
  const now = groups = groups.map((g) => ({ ...g, stories: g.stories.filter((s) => s.id !== id) })).filter((g) => g.stories.length);
  changed();
  return () => { if (groups === now) { groups = was; changed(); } else if (asked) loadStories(asked); };
}
/** Fails (and the story is back) when it couldn't be deleted. One still going up (or that couldn't) stops at once. */
export async function deleteStory(id: number, token: string | null) {
  if (id < 0) {
    const mine = [...pending.entries()].find(([, s]) => s.id === id)?.[0];
    if (mine) { dropWaiting(mine); return; }
    // It got there while you were being asked.
    const there = landed.get(id); if (!there) return;
    id = there;
  }
  const back = takeOff(id);
  try { await api(`/api/app/w/stories/${id}`, { method: 'DELETE', token }); } catch (problem) { back(); throw problem; }
}
/** Off your story now, kept in the archive. */
export async function archiveStory(id: number, token: string | null) {
  const back = takeOff(id);
  try { await changeStory(id, { archive: true }, token); } catch (problem) { back(); throw problem; }
}
/** Who a wave's story is for: the same people as the wave; one only for you doesn't go on a story. */
export const storyAudience = (visibility: 'everyone' | 'followers' | 'friends' | 'me') => (visibility === 'me' ? null : visibility);

type NewStory = {
  main: File; ext: string; poster: File | null; kind: 'photo' | 'video'; duration: number; trackId: number | null; soundStart: number; caption: string; asArtist: boolean;
  overlays: Overlay[]; stickers: StorySticker[]; audience: 'everyone' | 'followers' | 'friends' | 'direct'; /** The account posting it, and how it's shown. */ owner?: number; token?: string | null; by?: StoryOwner; /** This story's own number, the same however often it's tried: the server never puts it up twice. */ key?: string; /** Where its files were before the app made its own copies. */ from?: string[]; /** Where its files go: the next try carries on there. */ slots?: { at: number; got: any } | null; /** How often it has carried on by itself. */ tried?: number; /** It couldn't go up: it waits for you to try again (or delete it). */ failed?: boolean; /** Also sent to these people in Messages. */ to?: number[]; videoMuted: boolean; allowReplies: boolean; filter: string; layout?: StoryLayout | null; drawing?: File | null;
};
/** Up in the background: the files to their signed addresses, then the story itself. */
async function bytesOf(uri?: string, blob?: Blob | null) {
  if (blob) return blob.size;
  if (Platform.OS === 'web') { try { return uri ? (await (await fetch(uri)).blob()).size : 0; } catch { return 0; } }
  if (!uri || !/^file:/.test(uri)) return 0;
  try { return Number((await require('expo-file-system/legacy').getInfoAsync(uri, { size: true }))?.size) || 0; } catch { return 0; }
}

/** The photos put on it as stickers. */
const photosOn = (n: { stickers: StorySticker[] }) => (n.stickers || []).filter((s): s is Extract<StorySticker, { type: 'photo' }> => s.type === 'photo');
/** Goes up; fails with why it couldn't. */
async function postStory(story: NewStory, token: string | null, go: Trip) {
  const owner = story.owner ?? whoNow();
  setPosting(owner, 'up'); changed();
  try {
    type Slot = { url: string; path: string };
    const size = await bytesOf(story.main.uri, story.main.blob);
    const parts = size > ONE_FILE ? Math.ceil(size / PIECE) : 0;
    const still = story.slots && Date.now() - story.slots.at < SLOTS_LAST;
    const photos = photosOn(story);
    const slots: { video: Slot; poster: Slot; drawing?: Slot | null; photos?: Slot[]; parts?: Slot[]; postedStory?: Story } = still ? story.slots!.got : await steady(() => go.race(api<any>('/api/app/w/upload', { method: 'POST', body: { what: 'story', key: story.key, ext: story.ext, more: 0, drawing: Boolean(story.drawing), photos: photos.length, parts }, token })), go);
    if (!still && !slots.postedStory) { story.slots = { at: Date.now(), got: slots }; keepWaiting(owner); }
    // (Up already: the last try got there, only its answer was lost.)
    if (slots.postedStory) { landed.set(pending.get(story)?.id || 0, slots.postedStory.id); return true; }
    if (parts && (slots.parts?.length || 0) < parts) throw new Error('too big');
    if ((slots.photos?.length || 0) < photos.length) { story.slots = null; throw new Error('no place for its photos'); }
    await Promise.all([
      parts ? putInPieces(story.main, slots.parts!, undefined, go) : steady(() => put(slots.video.url, story.main, () => {}, go), go),
      story.poster ? steady(() => put(slots.poster.url, story.poster!, () => {}, go), go) : Promise.resolve(),
      story.drawing && slots.drawing ? steady(() => put(slots.drawing!.url, story.drawing!, () => {}, go), go) : Promise.resolve(),
      ...photos.map((s, i) => steady(() => put(slots.photos![i].url, { uri: s.photo, type: 'image/jpeg' }, () => {}, go), go)),
    ]);
    const posted = await steady(() => go.race(api<{ story?: Story }>('/api/app/w/stories', { method: 'POST', token, body: {
      key: story.key, media: slots.video.path, parts, poster: story.poster ? slots.poster.path : '', duration: story.duration,
      trackId: story.trackId, soundStart: story.soundStart, caption: story.caption, asArtist: story.asArtist,
      overlays: story.overlays, stickers: story.stickers.map((s) => (s.type === 'photo' ? { ...s, photo: undefined, path: slots.photos![photos.indexOf(s)].path } : s)), audience: story.audience, to: story.to || [], videoMuted: story.videoMuted, allowReplies: story.allowReplies, filter: story.filter, layout: story.layout || null, drawing: story.drawing && slots.drawing ? slots.drawing.path : '',
    } })), go);
    if (posted?.story?.id) landed.set(pending.get(story)?.id || 0, posted.story.id);
    // Your own video plays from this phone, never downloaded again.
    if (posted?.story?.kind === 'video' && !parts && story.main.uri) await adoptMedia(posted.story.media, story.main.uri, Date.now() + 24 * 36e5);
    return true;
  } catch (problem: any) {
    if (go.why === 'cancelled') throw problem;
    // Its addresses ran out, or a file was turned down: new ones the next time.
    const refused = /^upload 4/.test(String(problem?.message)); if (refused) story.slots = null;
    if (go.why === 'stuck') problem = new Error('Network dropped');
    // The phone's own words (with the upload's address in them) go to the error log, not on screen.
    require('./errors').reportError(problem, { place: 'story upload' });
    // The server's own reason ("too many today") is shown; anything else gets a plain sentence.
    throw Object.assign(new Error(problem?.status && problem.status < 500 && !refused ? problem.message : 'story'), { drop: isDrop(problem) });
  }
}
const dropCopy = (story: NewStory) => {
  // The copy made for sending (from the photos) isn't needed any more.
  if (Platform.OS !== 'web') for (const uri of new Set([story.main, story.poster, story.drawing].map((f) => f?.uri || '').concat(photosOn(story).map((s) => s.photo), story.from || []))) if (/\/(story-send|story-keep|story-drafts)\//.test(uri)) require('expo-file-system/legacy').deleteAsync(uri, { idempotent: true }).catch(() => {});
};

// Posting, like Instagram: no messages. It goes up in the background (tried twice); if it still can't,
// your ring in the tray says so and a tap sends it again, kept on the phone until then.
let waiting: NewStory[] = [];
const running = new Set<number>();
// Like Instagram: what you post is on your story at once, from the phone ("Uploading…"), while it
// goes up; then the server's copy takes its place.
const pending = new Map<NewStory, Story>();
const waitingOf = (owner: number) => waiting.filter((n) => n.owner === owner);
// One that couldn't go doesn't hold up the ones after it.
const next = (owner: number) => waitingOf(owner).find((n) => !n.failed) as NewStory | undefined;
const trips = new Map<NewStory, Trip>(); const gone = new WeakSet<NewStory>();
/** What a story shown from the phone became on the server. */
const landed = new Map<number, number>();
const settlePosting = (owner: number) => setPosting(owner, running.has(owner) ? 'up' : waitingOf(owner).some((n) => n.failed) ? 'failed' : null);
/** All of this account's that couldn't go are to be tried again. */
const freshStart = (owner: number) => { for (const n of waitingOf(owner)) { n.failed = false; const s = pending.get(n); if (s) pending.set(n, { ...s, uploading: true, failed: false }); } };
/** Taken off the phone altogether, whatever it was doing; and off the server if it got there. */
function dropWaiting(n: NewStory) {
  const owner = n.owner || 0;
  gone.add(n); waiting = waiting.filter((x) => x !== n); pending.delete(n); keepWaiting(owner);
  trips.get(n)?.stop('cancelled');
  dropCopy(n); settlePosting(owner); refresh();
  forgetPost(owner, n.key, n.token || null);
}
/** The ones that couldn't go up and are on no story of yours (sent only to people): what a tap on the ring asks about. */
export const failedToSend = () => waitingOf(whoNow()).some((n) => n.failed && !pending.has(n));
export const dropFailedToSend = () => { for (const n of waitingOf(whoNow())) if (n.failed && !pending.has(n)) dropWaiting(n); };
let localId = -1;
function withPending(list: StoryGroup[]): StoryGroup[] {
  const own = [...pending.entries()].filter(([n]) => n.owner === whoNow());
  const mine = own.map(([, s]) => s); const by = own.find(([n]) => n.by)?.[0].by;
  if (!mine.length) return list;
  const at = list.findIndex((g) => g.mine);
  if (at >= 0) return list.map((g, i) => (i === at ? { ...g, stories: [...g.stories, ...mine], latest: mine[mine.length - 1].at } : g));
  if (!by) return list;
  return [{ key: 'me', owner: by, mine: true, stories: mine, allSeen: true, latest: mine[mine.length - 1].at }, ...list];
}
function refresh() { groups = withPending(groups.map((g) => ({ ...g, stories: g.stories.filter((s) => s.id > 0) })).filter((g) => g.stories.length || !g.mine)); changed(); }
function asLocal(n: NewStory): Story {
  return {
    id: localId--, kind: n.kind, media: n.main.uri || '', poster: n.poster?.uri || (n.kind === 'photo' ? n.main.uri || '' : ''), duration: n.duration,
    trackId: n.trackId, soundStart: n.soundStart, caption: n.caption, at: new Date().toISOString(), seen: true, mine: true,
    overlays: n.overlays, stickers: n.stickers, closeFriends: n.audience === 'friends', forFollowers: n.audience === 'followers', videoMuted: n.videoMuted, replies: n.allowReplies, filter: n.filter,
    layout: n.layout || null, drawing: n.drawing?.uri || '', uploading: true,
  };
}

/** Copies of their own, made before anything they came from (a draft) is thrown away. */
export async function ownFiles(list: NewStory[]): Promise<NewStory[]> {
  const made: NewStory[] = [];
  for (const n of list) {
    const name = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    made.push({ ...n, main: await ownCopy(n.main, name, 'story-keep/'), poster: n.poster ? await ownCopy(n.poster, name + '-cover', 'story-keep/') : null });
  }
  return made;
}
export async function postStories(list: NewStory[], token: string | null, owner?: StoryOwner) {
  const who = whoNow(); list = list.map((n) => ({ ...n, key: n.key || newKey(), failed: false, owner: who, token, by: owner || n.by }));
  // Sent only to people (not on your story): nothing to show on the tray.
  for (const n of list) if (n.audience !== 'direct') pending.set(n, asLocal(n));
  refresh();
  // (Ones that couldn't go before are tried with it, as this account is signed in now.)
  for (const n of waitingOf(who)) n.token = token;
  freshStart(who);
  waiting = [...waiting, ...list]; keepWaiting(who); refresh();
  await sendWaiting(who);
}
async function sendWaiting(owner: number) {
  if (running.has(owner)) return;
  running.add(owner);
  try { await sendEach(owner); } finally { running.delete(owner); settlePosting(owner); changed(); }
}
async function sendEach(owner: number) {
  for (let one = next(owner); one; one = next(owner)) {
    const token = one.token || null; const go = trip(); trips.set(one, go);
    // A file still in Photos can't be sent from there: the app's own copy goes.
    try {
      const name = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      if (!one.from) one.from = [one.main, one.poster, one.drawing].map((f) => f?.uri || '').concat(photosOn(one).map((s) => s.photo));
      one.main = await ownCopy(one.main, name, 'story-keep/');
      if (one.poster) one.poster = await ownCopy(one.poster, name + '-cover', 'story-keep/');
      if (one.drawing) one.drawing = await ownCopy(one.drawing, name + '-drawing', 'story-keep/');
      for (const [i, s] of photosOn(one).entries()) s.photo = (await ownCopy({ uri: s.photo, type: 'image/jpeg' }, name + '-photo' + i, 'story-keep/')).uri || s.photo;
      keepWaiting(owner);
    } catch (problem) { require('./errors').reportError(problem, { place: 'story copy' }); }
    let ok = false; let drop = false;
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      if (gone.has(one)) break;
      try { await postStory(one, token, go); ok = true; } catch (problem: any) {
        // Deleted, or nothing went for a minute.
        drop = Boolean(problem?.drop);
        if (go.why) break;
        // The server said no for a reason of its own (a limit): don't keep trying that one.
        if (problem?.message && problem.message !== 'story') break;
        if (attempt === 0) await go.race(new Promise((r) => setTimeout(r, 2500))).catch(() => {});
      }
    }
    go.end(); trips.delete(one);
    // Deleted on the way: on to the next.
    if (gone.has(one)) { dropCopy(one); continue; }
    if (!ok) {
      // Kept on your story, marked: it's sent again, or deleted, from there. The ones after it go on.
      one.failed = true; const s = pending.get(one); if (s) pending.set(one, { ...s, uploading: false, failed: true });
      refresh();
      // The network: it carries on by itself, from the last piece that arrived, when that's back.
      if (drop) { const n = one.tried || 0; whenBack(() => { if (!one.failed || !waiting.includes(one)) return; one.tried = n + 1; one.failed = false; const was = pending.get(one); if (was) pending.set(one, { ...was, uploading: true, failed: false }); refresh(); sendWaiting(owner); }, n); }
      continue;
    }
    const sent = one; waiting = waiting.filter((n) => n !== sent); keepWaiting(owner);
    pending.delete(sent);
    if (owner === whoNow()) await loadStories(token);
    // The file stays a moment (the story may be playing from it right now).
    setTimeout(() => dropCopy(sent), 60000);
  }
}
// Written down until they're up: if the app is closed on the way, they carry on the next time it opens.
const WAITING = 'luka.storiesWaiting';
function keepWaiting(owner: number) {
  const list = waitingOf(owner).filter((n) => n.main.uri && !n.main.blob).map((n) => ({ ...n, token: null, poster: n.poster?.uri ? { uri: n.poster.uri, type: n.poster.type } : null }));
  const store = require('./storage').default;
  (list.length ? store.setItem(WAITING + '.' + owner, JSON.stringify({ at: Date.now(), owner: list.find((n) => n.by)?.by, list })) : store.removeItem(WAITING + '.' + owner)).catch(() => {});
}
const woke = new Set<number>();
export async function wakeStories(token: string | null) {
  const who = whoNow();
  if (!who || woke.has(who) || !token) return; woke.add(who);
  const off = await droppedKeys(who); sendDrops(who, token);
  if (Platform.OS === 'web') return;
  try {
    const store = require('./storage').default; const key = WAITING + '.' + who;
    // Written down before each account had its own: for the account that made them; anyone else leaves them there.
    const old = await store.getItem(WAITING);
    if (old && Number(JSON.parse(old)?.owner?.id) === who) { if (!(await store.getItem(key))) await store.setItem(key, old); await store.removeItem(WAITING); }
    const kept = JSON.parse((await store.getItem(key)) || 'null');
    if (!kept?.list?.length || running.has(who) || waitingOf(who).length || Date.now() - kept.at > 7 * 864e5) return;
    const FS = require('expo-file-system/legacy'); const there: NewStory[] = [];
    const { here } = require('./waveDraft');
    for (const n of kept.list as NewStory[]) { if (n.key && off.includes(n.key)) continue; for (const f of [n.main, n.poster, n.drawing]) if (f?.uri) f.uri = here(f.uri); for (const s of photosOn(n)) s.photo = here(s.photo); if ((await FS.getInfoAsync(n.main.uri)).exists) there.push(n); }
    // (Moved to another account while it was read: they wait for the next time.)
    if (whoNow() !== who) { woke.delete(who); return; }
    if (there.length) await postStories(there, token, kept.owner || undefined); else store.removeItem(key);
  } catch { /* nothing to carry on */ }
}
export function retryStories() {
  const owner = whoNow(); const mine = waitingOf(owner);
  if (!mine.length) { setPosting(owner, null); changed(); return; }
  freshStart(owner); refresh();
  sendWaiting(owner);
}
/** Still going up right now (it plays over and over until it's there). */
export const goingUp = (id: number) => groups.some((g) => g.mine && g.stories.some((x) => x.id === id && x.uploading));
export const storiesVersion = () => version;
