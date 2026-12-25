/** A moment of the song, in the clip: where the picture stands for it, or null when the clip has no such moment. */
export function clipMoment(song: number, o: { soundStart: number; from: number; speed: number; length: number }): number | null {
  const s = (song - o.soundStart) * o.speed;
  return s < -0.05 || (o.length > 0 && s >= o.length) ? null : o.from + Math.max(0, s);
}
