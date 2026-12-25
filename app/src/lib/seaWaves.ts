// How the faces and their notes float over the Inbox's picture. The same clock and the same waves as the drawing itself
// (seaDraw.js), so a face sits on the water, or on the silk, all the way through.
export type Look = 'sea' | 'silk';
const T = 2 * Math.PI, DAY = 864e5;
/** Everyone has the same one on the same day, in Riyadh: the sea at night, then the silk. */
export const lookOf = (now: number): Look => (Math.floor((now + 3 * 36e5) / DAY) % 2 ? 'silk' : 'sea');
/** Until the other one comes. */
export const untilNext = (now: number) => DAY - ((now + 3 * 36e5) % DAY);
/** Where the picture's loop of ten seconds is. */
export const clockAt = (now: number) => { 'worklet'; return (now % 10000) / 10000; };
/** The middle of a face, how far down the page the picture begins, and where the page goes on: all from the page's top. */
export const LEVEL = { sea: { face: 219, down: 0, end: 296 }, silk: { face: 198, down: 38, end: 318 } } as const;
const top = (x: number, t: number) => { 'worklet'; return 196 + 11 * Math.sin((T * x) / 360 + 0.3 - T * 2 * t) + 4 * Math.sin((T * x) / 170 + 1.4 - T * t); };
/** `x`: its middle across the page (of 393), `i`: its place in the row. */
export function faceAt(look: Look, x: number, i: number, t: number) {
  'worklet';
  if (look === 'sea') { const a = T * 2 * t + x * 0.017; return { y: 4.5 * Math.sin(a) + 1.6 * Math.sin(T * 3 * t + i * 2), turn: 3.2 * Math.cos(a) }; }
  return { y: top(x, t) - 196, turn: Math.atan((top(x + 20, t) - top(x - 20, t)) / 40) * 46 };
}
export function noteAt(i: number, t: number) {
  'worklet';
  const a = T * 2 * t + i * 1.65 - 0.75;
  return { y: 2.6 * Math.sin(a), turn: 2.2 * Math.sin(a + 0.9), scale: 1 + 0.018 * Math.sin(a + 0.4) };
}
