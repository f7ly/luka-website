// How big a song's picture is drawn, worked out in one place: its own shape (kept with the song, or read off the picture itself the
// first time it's seen), made as big as the room it's given, whole and never cut.
import { useSyncExternalStore } from 'react';

type Pictured = { cover?: string; coverRatio?: number | null };
const read = new Map<string, number>(); const told = new Set<() => void>();
/** A picture came in: what shape it turned out to be. */
export function sawPicture(uri: string | undefined, width: number, height: number) {
  if (!uri || !(width > 0) || !(height > 0) || read.has(uri)) return;
  read.set(uri, width / height); told.forEach((f) => f());
}
/** How much wider than high it's drawn: 1 for square and upright ones, a video's 16:9 at most. */
export function shapeOf(x: Pictured): number {
  const r = Number(x.coverRatio) || (/ytimg\.com|youtube\.com/.test(x.cover || '') ? 16 / 9 : read.get(x.cover || '') || 1);
  return r > 1.12 ? Math.min(r, 16 / 9) : 1;
}
/** The biggest size of that shape inside this room. */
export function sizeIn(shape: number, room: { width: number; height: number }) {
  const width = Math.min(room.width, room.height * shape);
  return { width: Math.round(width), height: Math.round(width / shape) };
}
/** Its size in this room, right again as soon as a picture nobody had measured is seen. */
export function useCoverSize(x: Pictured, room: { width: number; height: number }) {
  const shape = useSyncExternalStore((f) => { told.add(f); return () => { told.delete(f); }; }, () => shapeOf(x), () => shapeOf(x));
  return { shape, ...sizeIn(shape, room) };
}
