// The account's own lists (listen later, hidden songs), moods, and smart shuffle.
import AsyncStorage from './storage';
import { useSyncExternalStore } from 'react';
import { api } from './api';
import type { Track } from './catalog';
import { fameOf } from './taste';

export const MOODS = ['calm', 'happy', 'sad', 'energy', 'night', 'focus', 'love'] as const;
export type Mood = (typeof MOODS)[number];
export const moodEmoji: Record<Mood, string> = { calm: '🌙', happy: '☀️', sad: '🌧', energy: '⚡️', night: '🌃', focus: '🎧', love: '🤍' };

type Lists = { later: number[]; hidden: number[] };
let lists: Lists = { later: [], hidden: [] };
let token: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const keyOf = (t: string | null) => 'luka.lists.' + (t ? t.slice(-12) : 'none');

/** Called by the account when it changes: shows the saved copy, then the server's. */
export async function syncLists(nextToken: string | null) {
  token = nextToken;
  if (!nextToken) { lists = { later: [], hidden: [] }; emit(); return; }
  try { const saved = await AsyncStorage.getItem(keyOf(nextToken)); if (saved && token === nextToken) { lists = JSON.parse(saved); emit(); } } catch { /* ignore */ }
  try {
    const [later, hidden] = await Promise.all([
      api<{ ids: number[] }>('/api/app/x/later', { token: nextToken }),
      api<{ ids: number[] }>('/api/app/x/hidden', { token: nextToken }),
    ]);
    if (token !== nextToken) return;
    lists = { later: later.ids || [], hidden: hidden.ids || [] };
    emit();
    AsyncStorage.setItem(keyOf(nextToken), JSON.stringify(lists)).catch(() => {});
  } catch { /* offline: the saved copy stays */ }
}

async function toggle(which: keyof Lists, id: number) {
  if (!token) return false;
  const on = !lists[which].includes(id);
  lists = { ...lists, [which]: on ? [id, ...lists[which]] : lists[which].filter((x) => x !== id) };
  emit();
  AsyncStorage.setItem(keyOf(token), JSON.stringify(lists)).catch(() => {});
  await api(`/api/app/x/${which}/${id}`, { method: on ? 'POST' : 'DELETE', token }).catch(() => {});
  return on;
}
export const toggleLater = (id: number) => toggle('later', id);
export const toggleHidden = (id: number) => toggle('hidden', id);

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useLists = () => useSyncExternalStore(subscribe, () => lists, () => lists);

/**
 * Smart shuffle: the list mixed, with a song you might like after every third one
 * (same artists first, never one already in the list or hidden).
 */
export function smartMix(list: Track[], all: Track[]) {
  const inList = new Set(list.map((x) => x.id));
  const artists = new Set(list.map((x) => x.artistId));
  const pick = (from: Track[]) => from.filter((x) => !inList.has(x.id) && !lists.hidden.includes(x.id) && x.kind !== 'video').map((x) => [Math.random() + fameOf(x) * 0.5, x] as const).sort((a, b) => b[0] - a[0]).map(([, x]) => x);
  const extra = [...pick(all.filter((x) => artists.has(x.artistId))), ...pick(all.filter((x) => !artists.has(x.artistId)))];
  const mixed = [...list].sort(() => Math.random() - 0.5);
  const out: (Track & { suggested?: boolean })[] = [];
  mixed.forEach((x, i) => {
    out.push(x);
    if (i % 3 === 2 && extra.length) out.push({ ...extra.shift()!, suggested: true });
  });
  return out;
}

/** Days, hours and minutes left (for a pre-save countdown). */
export function timeLeft(at: string, now = Date.now()) {
  const ms = Math.max(0, new Date(at).getTime() - now);
  return { days: Math.floor(ms / 864e5), hours: Math.floor((ms % 864e5) / 36e5), minutes: Math.floor((ms % 36e5) / 6e4), seconds: Math.floor((ms % 6e4) / 1000), done: ms === 0 };
}
