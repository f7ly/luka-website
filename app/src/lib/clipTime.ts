// A song's own video plays over the song's sound: where the picture has to be, and when it's worth moving it.
/** Longer than this it's the whole video and follows the song; shorter ones go round and round. */
export const WHOLE = 45;
/** Where the song is now, from where it was when last heard of. */
export const nowAt = (was: number, heardAt: number, playing: boolean, now: number) => was + (playing ? Math.max(0, Math.min(2, (now - heardAt) / 1000)) : 0);
/** Where to move the picture to, or null when it's close enough (a jump is seen). */
export function moveTo(song: number, clip: number, length: number, playing: boolean): number | null {
  if (!(length > 0)) return null;
  const to = Math.max(0, Math.min(song, length - 0.1));
  return Math.abs(to - clip) > (playing ? 0.45 : 0.08) ? to : null;
}
/** A little off is caught up by playing a touch faster or slower, which isn't seen, so lips stay with the words. */
export function paceFor(song: number, clip: number): number {
  const off = song - clip;
  return Math.abs(off) < 0.04 ? 1 : off > 0 ? 1.08 : 0.92;
}
