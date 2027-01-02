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
/** How much wider than high it's drawn: its own shape, whatever that is (under 1: upright). A hair off square is square. */
export function shapeOf(x: Pictured): number {
  const r = Number(x.coverRatio) || (/ytimg\.com|youtube\.com/.test(x.cover || '') ? 16 / 9 : read.get(x.cover || '') || 1);
  return Math.abs(r - 1) < 0.03 ? 1 : r;
}
/** Close enough to square to be a circle where square ones are. */
export const isSquare = (shape: number) => shape > 0.88 && shape < 1.12;
/** The place a cover this high has in a list: as wide as a video's, so every name starts on the same line. */
export const placeOf = (high: number) => ({ width: Math.round((high * 16) / 9), height: high });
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
/** How wide a card this high is in a row of them: the picture's own width, with room for a name under an upright one. */
export const cardWidth = (x: Pictured, high = 150) => Math.max(Math.round(high * 0.74), sizeIn(shapeOf(x), { width: high * 2, height: high }).width);

const alone = new Set<string>();
/** This cover turned out to have no small copy: it's shown as it is from now on. */
export const noSmall = (uri: string | undefined) => { if (uri) alone.add(uri); };
/** The small copy of a cover (a tenth of the size), for rows and tiles: lists fill in at once. YouTube's own, or the one kept beside ours. */
export const smallCover = (uri: string | undefined) => (uri && alone.has(uri) ? uri : uri
  ?.replace(/(i\.ytimg\.com\/vi\/[\w-]+\/)(?:maxres|sd|hq)default\.jpg/, '$1mqdefault.jpg')
  .replace(/\/covers\/(track-\d+-[0-9a-f]{8}\.jpg)$/, '/covers/small/$1'));

/** A wave's or a story's picture where it stands small: its small copy, kept on the phone under its own name (its link changes twice a
 *  day, the picture doesn't). Anything else as it is. */
export function smallPicture(uri: string | null | undefined): { uri?: string; cacheKey?: string } {
  const m = String(uri || '').match(/^https?:\/\/[^?#]+(\/media\/waves\/[^?#]+\.(?:jpe?g|png|webp|heic))\?k=[\w.-]+$/i);
  return m ? { uri: uri + '&s=1', cacheKey: 'small' + m[1] } : { uri: uri || undefined };
}
/** A face off YouTube comes 800 across: for a small circle, the one it needs. */
export const smallFace = (uri: string, size: number) => (size <= 80 && /^https:\/\/yt3\.(?:ggpht|googleusercontent)\.com\//.test(uri) ? uri.replace(/=s\d{3,4}-/, '=s240-') : uri);
