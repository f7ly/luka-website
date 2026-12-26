// Original sounds (a wave's own sound, when it isn't one of the app's songs), as songs of a kind:
// numbered below zero (−the wave they come from), so choosing, playing and showing them needs nothing new.
import type { Track } from './catalog';

export type Original = { waveId: number; by: string; cover: string; url: string; seconds: number; /** This wave was made with it (it plays with the video, instead of being in it). */ played: boolean; /** Others may use it. */ open: boolean };
const known = new Map<number, { o: Original; track: Track }>();
export function originalTrack(o?: Original | null): Track | undefined {
  if (!o) return undefined;
  const had = known.get(o.waveId);
  if (had && had.o.url === o.url && had.o.by === o.by && had.o.cover === o.cover) { had.o = o; return had.track; }
  const track = { id: -o.waveId, kind: 'frequency', title: o.by, description: '', audioUrl: o.url, externalUrl: '', cover: o.cover, source: 'upload', order: 0, createdAt: '', artistId: null, youtubeId: '' } as unknown as Track;
  known.set(o.waveId, { o, track });
  return track;
}
export const knownOriginal = (id: number) => known.get(-id)?.track;
export const originalOf = (id: number) => known.get(-id)?.o;
