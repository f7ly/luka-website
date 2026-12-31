// The bottom bar's sums, on their own so they can be tried without a phone.

/** How far the page goes one way before the bar takes it as meant. */
export const MEANT = 14;
/** The bar after the page has moved to `y` (its end is at `max`): small once it goes on down, whole again once it comes back up or is at its top.
 *  `from` is where the page last turned; -1 when nobody has scrolled since the bar was made whole. */
export function sized(small: boolean, from: number, y: number, max: number): { small: boolean; from: number } {
  'worklet';
  // (Pulled past either end the page springs back by itself: that isn't a turn.)
  const at = Math.max(0, Math.min(y, Math.max(0, max)));
  if (at <= 4) return { small: false, from: at };
  if (from < 0) return { small, from: at };
  if (small) { const top = Math.max(from, at); return top - at > MEANT ? { small: false, from: at } : { small, from: top }; }
  const low = Math.min(from, at); return at - low > MEANT ? { small: true, from: at } : { small, from: low };
}

/** A finger at `x` over the room the bar has, as a place on the bar itself: it's drawn `scale` of its size about its middle. */
export function onBar(x: number, bar: number, scale: number) {
  'worklet';
  return (x - bar / 2) / scale + bar / 2;
}
export type Spot = { left: number; wide: number };
/** The place a finger at `x` is over: the one whose middle is nearest. */
export function nearest(spots: Spot[], x: number) {
  'worklet';
  let best = 0; let gap = Infinity;
  for (let i = 0; i < spots.length; i++) { const d = Math.abs(spots[i].left + spots[i].wide / 2 - x); if (d < gap) { gap = d; best = i; } }
  return best;
}
/** Where the oval starts so that it's under the finger and still inside the bar. */
export function under(x: number, oval: number, bar: number, edge: number) {
  'worklet';
  return Math.max(edge, Math.min(bar - edge - oval, x - oval / 2));
}
