// Mixes made for the signed-in account from what it plays most (worked out on the server from the
// account's own listening, so they follow it to any phone). Kept for ten minutes per account.
import { api } from './api';

export type Mix = { artist_id: number; close: number[]; tracks: number[] };
export type ForYou = { mixes: Mix[]; recent: number[]; artists: number[] };

const cache = new Map<string, { at: number; data: Promise<ForYou> }>();
export function forYou(token: string | null, fresh = false): Promise<ForYou> {
  if (!token) return Promise.resolve({ mixes: [], recent: [], artists: [] });
  const hit = cache.get(token);
  if (hit && !fresh && Date.now() - hit.at < 600000) return hit.data;
  const data = api<ForYou>('/api/app/for-you', { token }).catch(() => { cache.delete(token); return { mixes: [], recent: [], artists: [] }; });
  cache.set(token, { at: Date.now(), data });
  return data;
}
