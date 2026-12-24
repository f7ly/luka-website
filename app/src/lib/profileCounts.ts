// Follower numbers for the signed-in listener: saved on the phone and fetched as soon as the app
// opens, so the profile always shows them straight away.
import AsyncStorage from './storage';
import { api } from './api';

type Counts = { followers: number; following: number; labels?: string[] };
const KEY = 'luka.profileCounts';
export const countsCache = new Map<number, Counts>();

// The numbers from last time, read once when the app starts.
const loaded = AsyncStorage.getItem(KEY)
  .then((raw) => { const all = raw ? JSON.parse(raw) : {}; Object.entries(all).forEach(([id, c]) => countsCache.set(Number(id), c as Counts)); })
  .catch(() => {});

const save = () => AsyncStorage.setItem(KEY, JSON.stringify(Object.fromEntries(countsCache))).catch(() => {});

export function setProfileCounts(id: number, counts: Counts) {
  countsCache.set(id, counts);
  save();
}

/** Fetches fresh numbers (on app start, when the side menu opens, and when the profile opens). */
export async function preloadProfileCounts(id: number): Promise<Counts | null> {
  await loaded;
  try {
    const d = await api<{ person: Counts }>(`/api/app/people/${id}`);
    const next = { followers: d.person.followers || 0, following: d.person.following || 0, labels: d.person.labels || [] };
    setProfileCounts(id, next);
    return next;
  } catch { return countsCache.get(id) || null; }
}
