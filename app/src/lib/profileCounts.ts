// Follower numbers for the signed-in listener, kept so the profile opens with them already there.
import { api } from './api';

export const countsCache = new Map<number, { followers: number; following: number }>();

/** Fetches the numbers ahead of time (when the side menu opens). */
export function preloadProfileCounts(id: number) {
  api<{ person: { followers: number; following: number } }>(`/api/app/people/${id}`)
    .then((d) => countsCache.set(id, { followers: d.person.followers || 0, following: d.person.following || 0 }))
    .catch(() => {});
}
