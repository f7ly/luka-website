// The sums behind the camera and the editor: how long a video plays for once it's cut and its speed changed,
// how long to film, which moment its cover comes from, and where a photo lands in the row.
type Cut = { trimStart?: number; trimEnd?: number; speed?: number } | null | undefined;

/** How long it plays for, with its part and its speed. */
export const playedSeconds = (duration: number, e: Cut) => (e?.trimEnd ? e.trimEnd - (e.trimStart || 0) : duration || 0) / (e?.speed || 1);
/** How long to film for a wave of `seconds` at this speed: fast needs more of it, slow needs less (two minutes at most). */
export const filmLimit = (seconds: number, speed: number) => Math.min(120, seconds * (speed || 1)) || 60;
/** The moment a cover is taken from: just into the part that plays. */
export const stillAt = (from: number, to: number) => from + Math.min(0.5, Math.max(0, to - from) / 2);
/** Where the trimmer opens: never longer than what's allowed, never past the end. */
export const openTrim = (from: number, to: number, duration: number, max: number) => { const a = Math.max(0, Math.min(from, Math.max(0, duration - 1))); return { from: a, to: Math.min(to > a ? to : duration, a + max, duration) }; };
/** Which place in a row of photos a finger is over; `scrolled` is how far the row has been moved along. */
export const placeInRow = (x: number, left: number, scrolled: number, size: number, gap: number, count: number) => Math.max(0, Math.min(count - 1, Math.floor((x + scrolled - left + gap / 2) / (size + gap))));

/** Words with a time of their own stay on their moment when the part changes; ones whose moment was cut show all through. */
export function retime<O extends { from?: number; to?: number }>(list: O[], by: number, span: number): O[] {
  return list.map((o) => {
    if (!(Number(o.to) > 0)) return o;
    const from = Math.max(0, Math.round(((o.from || 0) - by) * 10) / 10); const to = Math.min(span, Math.round((Number(o.to) - by) * 10) / 10);
    return to - from < 0.5 ? { ...o, from: undefined, to: undefined } : { ...o, from, to };
  });
}
/** A voice that would begin after the end is brought back into the wave. */
export const voiceWithin = <V extends { from: number; seconds: number }>(v: V | undefined, length: number): V | undefined => (v && v.from >= length - 0.3 ? { ...v, from: Math.max(0, Math.round((length - v.seconds) * 10) / 10) } : v);

/** Reading a long list a page at a time: one page at once, and a page asked for before the list was changed is let go. */
export function pageTurns() {
  let turn = 0; let busy = false;
  return {
    /** Its number, or 0 when a page is already on its way. */
    begin(fresh: boolean) { if (!fresh && busy) return 0; if (fresh || !turn) turn += 1; busy = true; return turn; },
    now: (mine: number) => mine === turn,
    end(mine: number) { if (mine === turn) busy = false; },
  };
}
