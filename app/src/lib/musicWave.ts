// How the waves of the music's pages move: slowly while nothing plays, faster and taller with a song. Each of their lines sways a
// little on its own, never so far that two of them touch. All in the points of the pictures in assets/waves.
export const LONG = 440; // from one crest to the next
export const WAVE = { tall: 102, up: 72, /** Halfway down it. */ middle: 51 };
/** The pictures: where each one's top is, how tall it is, and the line it gets taller and lower about. */
export const DOWN_LINES = [{ top: -20, tall: 54, mid: 17 }, { top: 9, tall: 39, mid: 28.5 }, { top: 26, tall: 45, mid: 48.5 }, { top: 52, tall: 52, mid: 78 }];
export const UP_LINES = [{ top: 0, tall: 39, mid: 19.5 }, { top: 14, tall: 43, mid: 35.5 }, { top: 40, tall: 50, mid: 57 }];
const SWAY = [2, 5, 9, 14]; const BOB = [0, 0.5, 1, 1.5];

/** A frame later: `lively` goes from 0 (nothing plays) to 1 (a song does) and back. */
export function livelier(lively: number, playing: boolean, seconds: number) {
  'worklet';
  return lively + ((playing ? 1 : 0) - lively) * (1 - Math.exp(-seconds / 0.5));
}
/** Points a second. */
export function speedOf(lively: number) { 'worklet'; return 14 + 40 * lively; }
/** Where line `i` is, `ran` points along and `time` seconds in; as the pictures are at the very start. */
export function lineAt(i: number, line: { top: number; tall: number; mid: number }, crest: number, ran: number, time: number, lively: number) {
  'worklet';
  const along = crest + ran + SWAY[i] * Math.sin((2 * Math.PI * time) / (7 + i * 1.6)); const high = 0.86 + 0.24 * lively;
  return { x: (((along % LONG) + LONG) % LONG) - LONG, y: line.top + BOB[i] * Math.sin((2 * Math.PI * time) / (5 + i * 0.9)) + (line.mid - line.top - line.tall / 2) * (1 - high), high };
}
