// An artist's radio: their songs mixed with songs of the artists their followers also follow
// (two of theirs, then one from someone close), so it keeps going like a station.
import { api } from './api';
import type { Track } from './catalog';

const near = new Map<number, Promise<number[]>>();
/** The artists closest to this one (asked once per artist while the app is open). */
export function relatedArtists(id: number): Promise<number[]> {
  if (!near.has(id)) near.set(id, api<{ artists: number[] }>(`/api/app/artists/${id}/related`).then((r) => r.artists || []).catch(() => { near.delete(id); return []; }));
  return near.get(id)!;
}

const nearNow = new Map<number, number[]>();
/** The closest artists if they're already known (asked for otherwise, ready next time). */
export function relatedNow(id: number): number[] {
  if (!nearNow.has(id)) relatedArtists(id).then((r) => { if (r.length) nearNow.set(id, r); });
  return nearNow.get(id) || [];
}

const alikeKept = new Map<number, number[]>();
const asking = new Set<number>();
/** Songs that go with one (what the same people play, and what it's about), once the server has said. */
export function alikeNow(id: number): number[] {
  if (id > 0 && !alikeKept.has(id) && !asking.has(id)) {
    asking.add(id);
    api<{ tracks: number[] }>(`/api/app/tracks/${id}/alike`).then((r) => { alikeKept.set(id, r.tracks || []); if (alikeKept.size > 60) alikeKept.delete(alikeKept.keys().next().value as number); }).catch(() => {}).finally(() => asking.delete(id));
  }
  return alikeKept.get(id) || [];
}

export async function radioQueue(artistId: number, tracks: Track[]): Promise<Track[]> {
  const mix = <X,>(arr: X[]) => arr.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  const close = await relatedArtists(artistId);
  const own = mix(tracks.filter((x) => x.artistId === artistId));
  const others = mix(tracks.filter((x) => close.includes(x.artistId)));
  const queue: Track[] = [];
  for (let i = 0, j = 0; queue.length < 80 && (i < own.length || j < others.length);) {
    if (i < own.length) queue.push(own[i++]);
    if (i < own.length && queue.length < 80) queue.push(own[i++]);
    if (j < others.length && queue.length < 80) queue.push(others[j++]);
  }
  return queue;
}

/** Soft colours for radio cards, one per artist. */
const TINTS = ['#8fd3c1', '#a39be2', '#c8a2e8', '#e4d46c', '#f1a7a7', '#9ec9f2', '#b4e0a0', '#f2b97f'];
export const radioTint = (id: number) => TINTS[Math.abs(id) % TINTS.length];
