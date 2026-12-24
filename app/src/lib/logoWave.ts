// The logo's shape and its movement, in the logo's own 1024 units and seconds: a disc cut by four waves,
//   y = Y + 52 × sin(2π × 1.35 × (x − 60) / 904 + phase)
export const BOX = { from: 132, size: 760 };
export const DISC = { middle: 512, radius: 372 };
export const SWING = 52;
/** One whole wave, across. */
export const LENGTH = 904 / 1.35;
/** Each cut: where it is, how thick, and where its wave starts. */
export const CUTS = [
  { y: 520, thick: 34, phase: 0.3 },
  { y: 604, thick: 54, phase: 0.7 },
  { y: 706, thick: 78, phase: 1.1 },
  { y: 832, thick: 150, phase: 1.5 },
];
/** assets/logo-wave.svg: everything under one wave, a whole wave wider than the logo. Its middle line is `above` down. */
export const STRIP = { width: BOX.size + LENGTH, height: 440, above: 60 };

export const TOTAL = 3.6;
const MOON = 1.9;
const MOON_FROM = 440;
const LINE_START = 0.3;
const LINE_STEP = 0.22;
const LINE_TIME = 1.3;
const TURNS = 2;
const LOW = 0.42;
/** How far the waves lean, each way, once at rest. */
const LEAN = 0.32;

function calm(t: number, power: number) {
  'worklet';
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), power);
}

/** How far under its place the moon still is. */
export function moonAt(t: number) {
  'worklet';
  return MOON_FROM * (1 - calm(t / MOON, 3));
}
/** How open a line is (0 to 1), from the middle out. */
export function openAt(t: number, line: number) {
  'worklet';
  return calm((t - LINE_START - line * LINE_STEP) / LINE_TIME, 3);
}
/** How tall the waves are, next to the logo at rest. */
export function heightAt(t: number) {
  'worklet';
  return LOW + (1 - LOW) * calm(t / TOTAL, 3);
}
/** How far along the waves still have to go, in radians; `lean` (-1 to 1) rocks them after. */
export function travelAt(t: number, lean: number) {
  'worklet';
  return -2 * Math.PI * TURNS * (1 - calm(t / TOTAL, 3)) + LEAN * lean;
}
/** Where the strip goes for a wave of this phase: from 0 to one whole wave to the left. */
export function slideAt(phase: number, travel: number) {
  'worklet';
  const along = (BOX.from - 60) / LENGTH + (phase + travel) / (2 * Math.PI);
  return -(along - Math.floor(along)) * LENGTH;
}
