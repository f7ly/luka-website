// The opening, second by second: everything in it is worked out from one clock, so the picture and its sound can't drift apart.
// Measures are points on a screen 393 wide; they grow with the screen (see `unitOf`).

/** The flag over the words. False takes it away, and the words move up into its place. */
export const FLAG = true;

export const calm = (t: number, power: number) => { 'worklet'; return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), power); };
export const part = (t: number) => { 'worklet'; return Math.min(1, Math.max(0, t)); };
/** Slow, fast, slow. */
export const ease = (t: number) => { 'worklet'; const v = part(t); return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2; };

/** One point of the drawing on this screen. A tablet's isn't blown up. */
export const unitOf = (width: number) => Math.min(width / 393, 1.35);

export const LOGO = { size: 190, /** Its middle, down the screen. */ at: 0.43 };
export const WORDS = { size: 34, /** Under the logo's middle. */ under: 150, rise: 65.5 };
export type Kind = 'first' | 'daily';
/** How fast the logo's own movement runs; when each word begins; when the waves start uncovering the app, and when they have; the end. */
export const TIMES = {
  first: { logo: 1.75, music: 0.48, waves: 0.96, wash: 2.7, washed: 3.75, open: 5.55, opened: 6.55, zoom: 5.8, end: 6.75 },
  daily: { logo: 2.4, music: 0.35, waves: 0.7, wash: 1.85, washed: 2.8, open: 1.85, opened: 2.8, zoom: 2.1, end: 3 },
} as const;

// ---- The waves across the screen: four bands, thicker going down ----
/** assets/opening-*.svg: the bands, a whole wave wider than the screen; the first one's middle line is `above` down. */
export const SEA = { wave: 1.02, above: 24, height: 208, swing: 21.83, tall: 159.4 };
export const BANDS = [{ y: 0, thick: 5.46 }, { y: 25.1, thick: 14.2 }, { y: 63.3, thick: 25.1 }, { y: 116.8, thick: 42.6 }];
export const PHASE = 0.4;
/** A straight line through them that's always behind the bands: what's over them ends here, unseen. */
export const SEAM = 80;
/** How far along they've run: from 0 to one whole wave to the left. */
export const runAt = (t: number, wave: number) => { 'worklet'; const v = (t * 2.2) / (2 * Math.PI); return -(v - Math.floor(v)) * wave; };

const over = (u: number) => { 'worklet'; return -(159.4 + 49) * u; };
/** Where the first band's line is while they wash the screen: from under it to over it. */
export function washAt(t: number, kind: Kind, height: number, u: number) {
  'worklet';
  const from = height + 27.3 * u; const { wash, washed } = TIMES[kind];
  return from + (over(u) - from) * ease((t - wash) / (washed - wash));
}
/** The second time, in the first opening: they come up, rest at the bottom, then rise off the app. */
export function restAt(t: number, height: number, u: number) {
  'worklet';
  const from = height + 27.3 * u; const rest = height - (159.4 - 30.6) * u;
  const y = from + (rest - from) * calm((t - 3.4) / 1.1, 3);
  return y + (over(u) - y) * ease((t - TIMES.first.open) / (TIMES.first.opened - TIMES.first.open));
}

// ---- The logo and the words ----
/** The logo rocks once it's nearly settled. */
export const leanAt = (t: number) => { 'worklet'; return Math.sin(Math.max(0, t - 1.4) * 1.7) * part((t - 1.4) / 0.8); };
/** How far the logo and its words have gone up with the waves. */
export const liftAt = (t: number, kind: Kind) => { 'worklet'; const { wash, washed } = TIMES[kind]; return ease((t - wash) / (washed - wash)); };
/** A letter: how clear, and how far under its place (in its own size). `ride`: it bobs as if on a wave. */
export function letterAt(t: number, start: number, index: number, ride: number) {
  'worklet';
  const a = t - start - index * 0.035;
  return { clear: calm(a / 0.55, 2), down: (1 - calm(a / 0.8, 3)) * 0.55 + ride * (1 - calm(a / 1.5, 2)) * Math.sin(a * 9) };
}

// ---- Who made it ----
/** The flag only after the waves have gone past its place. */
export const FLAG_AT = 3.33;
export const FLAG_SIZE = { width: 93, height: 62, round: 7 };
export const LINES = [
  { text: 'صُنع بيد', size: 22, weight: 'regular', clear: 0.62, under: 50, start: 3.39 },
  { text: 'مواطن سعودي', size: 46, weight: 'bold', clear: 1, under: 104, start: 3.51 },
  { text: 'LuKa | لوكا', size: 20, weight: 'medium', clear: 0.62, under: 150, start: 3.65 },
] as const;
export const cameAt = (t: number, start: number) => { 'worklet'; return calm((t - start) / 0.75, 3); };
/** They go where they stand, before the waves get to them. */
export const leftAt = (t: number) => { 'worklet'; return 1 - part((t - 5.4) / 0.38); };

/** The app under the waves: a little closer, settling into its size. */
export const zoomAt = (t: number, kind: Kind) => { 'worklet'; return t < TIMES[kind].open ? 1 : 1.05 - 0.05 * calm((t - TIMES[kind].zoom) / (TIMES[kind].end - TIMES[kind].zoom), 3); };

// ---- Reduce Motion: the same words for the same time, only coming and going ----
export const stillOne = (t: number, kind: Kind) => { 'worklet'; const end = kind === 'first' ? 3.1 : TIMES.daily.wash + 0.3; return part(t / 0.5) * (1 - part((t - (end - 0.4)) / 0.4)); };
export const stillPage = (t: number, kind: Kind) => { 'worklet'; return 1 - part((t - TIMES[kind].open - 0.25) / 0.6); };
