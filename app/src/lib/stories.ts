// Stories (24 hours), like Instagram: the tray of people and artists you follow (yours first), what
// you've seen, and posting one (it goes up in the background; the tray shows it on its way).
import { useSyncExternalStore } from 'react';
import { api, peek } from './api';
import { put, type File } from './waveUpload';

export type Story = { id: number; kind: 'photo' | 'video'; media: string; poster: string; duration: number; trackId: number | null; soundStart: number; caption: string; at: string; seen: boolean; mine: boolean };
export type StoryOwner = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean };
export type StoryGroup = { key: string; owner: StoryOwner; mine: boolean; stories: Story[]; allSeen: boolean; latest: string };

let groups: StoryGroup[] = [];
let posting: 'up' | 'failed' | null = null;
let version = 0;
const watchers = new Set<() => void>();
const changed = () => { version++; watchers.forEach((w) => w()); };
const subscribe = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };

export const storiesNow = () => groups;
export const useStories = () => useSyncExternalStore(subscribe, () => groups, () => groups);
export const useStoryPosting = () => useSyncExternalStore(subscribe, () => posting, () => posting);

export function loadStories(token: string | null) {
  if (!token) { groups = []; changed(); return Promise.resolve(); }
  const cached = peek<{ groups: StoryGroup[] }>('/api/app/w/stories', token);
  if (cached && !groups.length) { groups = cached.groups || []; changed(); }
  return api<{ groups: StoryGroup[] }>('/api/app/w/stories', { token }).then((r) => { groups = r.groups || []; changed(); }).catch(() => {});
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
  api(`/api/app/w/stories/${id}/view`, { method: 'POST', token }).catch(() => {});
}

// Opened from a profile: that person's stories, handed to the viewer.
let handed: StoryGroup[] = [];
export const handStories = (list: StoryGroup[]) => { handed = list; };
export const handedStories = () => handed;
export const storiesOf = (kind: 'person' | 'artist', id: number, token: string | null) =>
  api<{ groups: StoryGroup[] }>(`/api/app/w/stories/of/${kind}/${id}`, { token }).then((r) => r.groups || []).catch(() => [] as StoryGroup[]);

export async function deleteStory(id: number, token: string | null) {
  groups = groups.map((g) => ({ ...g, stories: g.stories.filter((s) => s.id !== id) })).filter((g) => g.stories.length);
  changed();
  await api(`/api/app/w/stories/${id}`, { method: 'DELETE', token }).catch(() => {});
}

type NewStory = { main: File; ext: string; poster: File | null; kind: 'photo' | 'video'; duration: number; trackId: number | null; soundStart: number; caption: string; asArtist: boolean };
/** Up in the background: the files to their signed addresses, then the story itself. */
export async function postStory(story: NewStory, token: string | null) {
  posting = 'up'; changed();
  try {
    type Slot = { url: string; path: string };
    const slots = await api<{ video: Slot; poster: Slot }>('/api/app/w/upload', { method: 'POST', body: { ext: story.ext, more: 0 }, token });
    await Promise.all([
      put(slots.video.url, story.main, () => {}),
      story.poster ? put(slots.poster.url, story.poster, () => {}) : Promise.resolve(),
    ]);
    await api('/api/app/w/stories', { method: 'POST', token, body: {
      media: slots.video.path, poster: story.poster ? slots.poster.path : '', duration: story.duration,
      trackId: story.trackId, soundStart: story.soundStart, caption: story.caption, asArtist: story.asArtist,
    } });
    posting = null; changed();
    await loadStories(token);
    return true;
  } catch (problem) {
    posting = 'failed'; changed();
    setTimeout(() => { if (posting === 'failed') { posting = null; changed(); } }, 6000);
    throw problem;
  }
}
export const storiesVersion = () => version;
