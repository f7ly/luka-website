// Stories (24 hours), like Instagram: the tray of people and artists you follow (yours first), what
// you've seen, and posting one (it goes up in the background; the tray shows it on its way).
import { Platform } from 'react-native';
import { Image } from 'expo-image';
import { useSyncExternalStore } from 'react';
import { api, peek } from './api';
import { keepAhead } from './mediaCache';
import { noteStorySeen, storiesSeenLocal } from './localData';
import { ONE_FILE, PIECE, put, putInPieces, type File } from './waveUpload';
import type { Overlay } from './waveDraft';
import type { StoryLayout, StorySticker } from '../components/StoryLayers';

export type Story = {
  id: number; kind: 'photo' | 'video'; media: string; poster: string; duration: number; trackId: number | null; soundStart: number; caption: string; at: string; seen: boolean; mine: boolean;
  overlays?: Overlay[]; stickers?: StorySticker[]; closeFriends?: boolean; videoMuted?: boolean; replies?: boolean; filter?: string; liked?: boolean; layout?: StoryLayout | null; drawing?: string;
  /** Yours, still going up (shown from the phone meanwhile), or it couldn't go up. */ uploading?: boolean; failed?: boolean;
  /** Yours: how many saw it (and liked it), and the last few faces. */ views?: number; likes?: number; /** The faces of the ones who liked it (for the hearts floating up). */ likers?: { name: string; avatar: string }[]; viewers?: { name: string; avatar: string }[];
};
export type StoryOwner = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean };
export type StoryGroup = { key: string; owner: StoryOwner; mine: boolean; stories: Story[]; allSeen: boolean; latest: string; muted?: boolean; closeFriends?: boolean };

let groups: StoryGroup[] = [];
let posting: 'up' | 'failed' | null = null;
let version = 0;
const watchers = new Set<() => void>();
const changed = () => { version++; watchers.forEach((w) => w()); };
const subscribe = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };

export const storiesNow = () => groups;
/** A story going up right now ('up'), just failed, or nothing. */
export const storyPostingNow = () => posting;
export const useStories = () => useSyncExternalStore(subscribe, () => groups, () => groups);
export const useStoryPosting = () => useSyncExternalStore(subscribe, () => posting, () => posting);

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

export function loadStories(token: string | null) {
  if (!token) { groups = []; changed(); return Promise.resolve(); }
  const cached = peek<{ groups: StoryGroup[] }>('/api/app/w/stories', token);
  if (cached && !groups.length) { groups = withPending(withLocalSeen(cached.groups || [])); changed(); }
  return api<{ groups: StoryGroup[] }>('/api/app/w/stories', { token }).then((r) => { groups = withPending(withLocalSeen(r.groups || [])); changed(); fetchAhead(groups.filter((g) => !g.mine)); }).catch(() => {});
}

/** Stories you haven't seen, onto the phone ahead of time (pictures and videos), so each one opens
 *  at once with no loading. Videos are kept until the story's 24 hours are over. */
export function fetchAhead(list: StoryGroup[], perGroup = 3) {
  const videos: { url: string; until: number }[] = [];
  const pictures: string[] = [];
  for (const g of list) {
    const unseen = g.stories.filter((s) => !s.seen && !s.mine);
    for (const s of (unseen.length ? unseen : g.stories.slice(-1)).slice(0, perGroup)) {
      const until = (Date.parse(s.at) || Date.now()) + 24 * 36e5;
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
  api<{ groups: StoryGroup[] }>(`/api/app/w/stories/of/${kind}/${id}`, { token }).then((r) => r.groups || []).catch(() => [] as StoryGroup[]);

// ---------- Highlights and the archive ----------
export type Highlight = { id: number; title: string; count: number; cover: string };
export type ArchivedStory = Story & { expired?: boolean };
export const highlightsOf = (kind: 'person' | 'artist', id: number, token: string | null) =>
  api<{ highlights: Highlight[] }>(`/api/app/w/highlights/of/${kind}/${id}`, { token }).then((r) => r.highlights || []).catch(() => [] as Highlight[]);
/** A highlight opened in the story viewer (its stories, oldest first). */
export async function watchHighlight(id: number, token: string | null) {
  const r = await api<{ group: StoryGroup }>(`/api/app/w/highlights/${id}`, { token });
  handed = [r.group];
  return r.group.key;
}
export const loadArchive = (token: string | null) =>
  api<{ stories: ArchivedStory[] }>('/api/app/w/stories/archive', { token }).then((r) => r.stories || []);
export const makeHighlight = (title: string, storyIds: number[], asArtist: boolean, token: string | null) =>
  api<{ highlight: { id: number; title: string } }>('/api/app/w/highlights', { method: 'POST', body: { title, storyIds, asArtist }, token }).then((r) => r.highlight);
export const changeHighlight = (id: number, change: { title?: string; add?: number[]; remove?: number[]; cover?: number }, token: string | null) =>
  api(`/api/app/w/highlights/${id}`, { method: 'PATCH', body: change, token });
export const deleteHighlight = (id: number, token: string | null) => api(`/api/app/w/highlights/${id}`, { method: 'DELETE', token });

/** One story by itself (from Messages), as a group of one, or null when it's gone. */
export const oneStory = (id: number, token: string | null) =>
  api<{ group: StoryGroup }>(`/api/app/w/stories/one/${id}`, { token }).then((r) => r.group || null).catch(() => null);
/** Yours, from its More menu: replies off or on, archive it now, or mention someone on it. */
export const changeStory = (id: number, change: { allowReplies?: boolean; archive?: boolean; mention?: { id: number; username: string } }, token: string | null) =>
  api(`/api/app/w/stories/${id}`, { method: 'PATCH', body: change, token });
/** Send a story to people in Messages. */
export const sendStory = (id: number, to: number[], token: string | null) =>
  api<{ sent: number }>(`/api/app/w/stories/${id}/send`, { method: 'POST', body: { to }, token });

export async function deleteStory(id: number, token: string | null) {
  groups = groups.map((g) => ({ ...g, stories: g.stories.filter((s) => s.id !== id) })).filter((g) => g.stories.length);
  changed();
  await api(`/api/app/w/stories/${id}`, { method: 'DELETE', token }).catch(() => {});
}

type NewStory = {
  main: File; ext: string; poster: File | null; kind: 'photo' | 'video'; duration: number; trackId: number | null; soundStart: number; caption: string; asArtist: boolean;
  overlays: Overlay[]; stickers: StorySticker[]; audience: 'everyone' | 'friends' | 'direct'; /** Also sent to these people in Messages. */ to?: number[]; videoMuted: boolean; allowReplies: boolean; filter: string; layout?: StoryLayout | null; drawing?: File | null;
};
/** Up in the background: the files to their signed addresses, then the story itself. */
async function bytesOf(uri?: string) {
  if (Platform.OS === 'web' || !uri || !/^file:/.test(uri)) return 0;
  try { return Number((await require('expo-file-system/legacy').getInfoAsync(uri, { size: true }))?.size) || 0; } catch { return 0; }
}

export async function postStory(story: NewStory, token: string | null) {
  posting = 'up'; changed();
  try {
    type Slot = { url: string; path: string };
    const size = await bytesOf(story.main.uri);
    const parts = size > ONE_FILE ? Math.ceil(size / PIECE) : 0;
    const slots = await api<{ video: Slot; poster: Slot; drawing?: Slot | null; parts?: Slot[] }>('/api/app/w/upload', { method: 'POST', body: { ext: story.ext, more: 0, drawing: Boolean(story.drawing), parts }, token });
    if (parts && (slots.parts?.length || 0) < parts) throw new Error('too big');
    await Promise.all([
      parts ? putInPieces(story.main.uri!, slots.parts!) : put(slots.video.url, story.main, () => {}),
      story.poster ? put(slots.poster.url, story.poster, () => {}) : Promise.resolve(),
      story.drawing && slots.drawing ? put(slots.drawing.url, story.drawing, () => {}) : Promise.resolve(),
    ]);
    await api('/api/app/w/stories', { method: 'POST', token, body: {
      media: slots.video.path, parts, poster: story.poster ? slots.poster.path : '', duration: story.duration,
      trackId: story.trackId, soundStart: story.soundStart, caption: story.caption, asArtist: story.asArtist,
      overlays: story.overlays, stickers: story.stickers, audience: story.audience, to: story.to || [], videoMuted: story.videoMuted, allowReplies: story.allowReplies, filter: story.filter, layout: story.layout || null, drawing: story.drawing && slots.drawing ? slots.drawing.path : '',
    } });
    posting = null; changed();
    return true;
  } catch (problem: any) {
    // The phone's own words (with the upload's address in them) go to the error log, not on screen.
    require('./errors').reportError(problem, { place: 'story upload' });
    // The server's own reason ("too many today") is shown; anything else gets a plain sentence.
    throw new Error(problem?.status && problem.status < 500 ? problem.message : 'story');
  }
}
const dropCopy = (story: NewStory) => {
  // The copy made for sending (from the photos) isn't needed any more.
  if (Platform.OS !== 'web' && /\/(story-send|story-drafts)\//.test(story.main.uri || '')) require('expo-file-system/legacy').deleteAsync(story.main.uri, { idempotent: true }).catch(() => {});
};

// Posting, like Instagram: no messages. It goes up in the background (tried twice); if it still can't,
// your ring in the tray says so and a tap sends it again, kept on the phone until then.
let waiting: NewStory[] = [];
let waitingToken: string | null = null;
let running = false;
// Like Instagram: what you post is on your story at once, from the phone ("Uploading…"), while it
// goes up; then the server's copy takes its place.
const pending = new Map<NewStory, Story>();
let myOwner: StoryOwner | null = null;
let localId = -1;
function withPending(list: StoryGroup[]): StoryGroup[] {
  const mine = [...pending.values()];
  if (!mine.length) return list;
  const at = list.findIndex((g) => g.mine);
  if (at >= 0) return list.map((g, i) => (i === at ? { ...g, stories: [...g.stories, ...mine], latest: mine[mine.length - 1].at } : g));
  if (!myOwner) return list;
  return [{ key: 'me', owner: myOwner, mine: true, stories: mine, allSeen: true, latest: mine[mine.length - 1].at }, ...list];
}
function refresh() { groups = withPending(groups.map((g) => ({ ...g, stories: g.stories.filter((s) => s.id > 0) })).filter((g) => g.stories.length || !g.mine)); changed(); }
function asLocal(n: NewStory): Story {
  return {
    id: localId--, kind: n.kind, media: n.main.uri || '', poster: n.poster?.uri || (n.kind === 'photo' ? n.main.uri || '' : ''), duration: n.duration,
    trackId: n.trackId, soundStart: n.soundStart, caption: n.caption, at: new Date().toISOString(), seen: true, mine: true,
    overlays: n.overlays, stickers: n.stickers, closeFriends: n.audience === 'friends', videoMuted: n.videoMuted, replies: n.allowReplies, filter: n.filter,
    layout: n.layout || null, drawing: n.drawing?.uri || '', uploading: true,
  };
}

export async function postStories(list: NewStory[], token: string | null, owner?: StoryOwner) {
  if (owner) myOwner = owner;
  // Sent only to people (not on your story): nothing to show on the tray.
  for (const n of list) if (n.audience !== 'direct') pending.set(n, asLocal(n));
  refresh();
  waiting = [...waiting, ...list];
  waitingToken = token;
  if (running) return;
  running = true;
  try { await sendWaiting(token); } finally { running = false; }
}
async function sendWaiting(token: string | null) {
  while (waiting.length) {
    const one = waiting[0];
    let ok = false;
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      try { await postStory(one, token); ok = true; } catch (problem: any) {
        // The server said no for a reason of its own (a limit): don't keep trying that one.
        if (problem?.message && problem.message !== 'story') { waiting.shift(); pending.delete(one); posting = 'failed'; refresh(); dropCopy(one); return; }
        if (attempt === 0) await new Promise((r) => setTimeout(r, 2500));
      }
    }
    if (!ok) {
      // Kept on your story, marked: a tap on it (or on your ring) sends it again.
      for (const n of waiting) { const s = pending.get(n); if (s) pending.set(n, { ...s, uploading: false, failed: true }); }
      posting = 'failed'; refresh(); return;
    }
    waiting.shift();
    pending.delete(one);
    await loadStories(token);
    // The file stays a moment (the story may be playing from it right now).
    setTimeout(() => dropCopy(one), 60000);
  }
}
export function retryStories() {
  if (!waiting.length) { posting = null; changed(); return; }
  for (const n of waiting) { const s = pending.get(n); if (s) pending.set(n, { ...s, uploading: true, failed: false }); }
  refresh();
  if (running) return;
  running = true;
  sendWaiting(waitingToken).finally(() => { running = false; });
}
export const storiesVersion = () => version;
