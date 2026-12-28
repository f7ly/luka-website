// Where a story's bar is (0 to 1), kept by the clock here. The bar itself moves on the phone's other thread: asked where it
// is right after being told where to go, it still says the place before, and then it ran to its end in a blink, five times a second.
export function storyBar(now: () => number = Date.now) {
  let at = 0; let since = 0; let full = 1; let going = false;
  const where = () => (going ? Math.min(1, at + (now() - since) / 1000 / full) : at);
  return {
    where,
    /** Stays at this place. */
    put(to: number) { at = Math.max(0, Math.min(1, to)); going = false; },
    /** Stops where it is. */
    hold() { at = where(); going = false; },
    /** Goes on from where it is, over a story this long; says from where, and how long is left (ms). */
    go(seconds: number) { at = where(); since = now(); full = Math.max(0.5, seconds); going = true; return { from: at, left: Math.max(50, (1 - at) * full * 1000) }; },
    /** A video that's really at `place`: is the bar too far from it? */
    off(place: number, seconds: number) { return Math.abs(where() - place) * seconds > 0.35; },
  };
}
