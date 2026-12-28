// The song on the phone's lock screen. The phone shows it only while the app's sound isn't "mixed with others", and any video of the
// app (the song's own, a wave) puts that back when it stops, and wipes what's written there when it's gone, buttons too. So it's put
// right again after each of those moments.
import { API_BASE } from './api';

/** Its cover as the lock screen draws it: whole, no black bands. */
export function lockCover(track: { cover?: string; coverRatio?: number | null }, other = '') {
  const id = /i\.ytimg\.com\/vi\/([\w-]{11})\/(?:hq|sd|maxres|mq)/.exec(track.cover || '')?.[1]; const r = Number(track.coverRatio) || 16 / 9;
  return (id && r > 1.6 ? `${API_BASE}/media/song/${id}.jpg` : track.cover || other) || undefined;
}
// The film stops a moment after the screen goes off, and the next song's film comes in after the song.
export const AFTER = [0, 500, 1800];
/** Does it now and twice more, unless it's asked again first. */
export function keeper(put: () => void) {
  let waits: ReturnType<typeof setTimeout>[] = []; const stop = () => { waits.forEach(clearTimeout); waits = []; };
  return { again: () => { stop(); waits = AFTER.map((ms) => setTimeout(put, ms)); }, stop };
}
