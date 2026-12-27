// The player's queue, the parts that are only counting.
/** Up to `most` songs of a long list to keep on the phone, always with the one that's on, and its place among them. */
export function keptSpot<T>(list: T[], index: number, most = 300): { list: T[]; index: number } {
  const from = Math.max(0, Math.min(index - 50, list.length - most));
  return { list: list.slice(from, from + most), index: index - from };
}
/** Shuffle off: the list as it was. A song that came from outside it (added, or picked to follow) goes before it. */
export const backInOrder = <T>(base: T[], now: T): T[] => (base.includes(now) ? base : [now, ...base]);
/** The list's own order with a song added: after `now` (last without it); one already in it stays where it is. */
export const putIn = <T>(base: T[], x: T, now?: T): T[] => {
  if (base.includes(x)) return base;
  const at = now === undefined ? -1 : base.indexOf(now);
  return at < 0 ? [...base, x] : [...base.slice(0, at + 1), x, ...base.slice(at + 1)];
};
/** The next songs to hand to the phone's player: from `from`, never past `most` in all, and only while they're files. */
export function nextRun<T>(list: T[], start: number, from: number, file: (x: T) => boolean, most = 40): number {
  let end = from - 1;
  while (end < list.length - 1 && end - start < most && file(list[end + 1])) end++;
  return end;
}
/** Where the song that was on is now, when some of the list has gone since: itself, or what came after it. -1: nothing's left. */
export function placeAgain(was: number[], index: number, now: number[]): number {
  // Nothing's gone: the very same place (a song can be in the list twice).
  if (was.length === now.length && index >= 0 && index < now.length && now[index] === was[index]) return index;
  const here = new Map(now.map((id, i) => [id, i]));
  for (let i = Math.max(0, index); i < was.length; i++) { const at = here.get(was[i]); if (at !== undefined) return at; }
  return now.length - 1;
}
/** Puts a song among the coming ones in the phone's player. Its own `insert` starts the song that's on from the beginning,
 *  so what comes after the place is taken off and put back: neither touches what's playing. `at`: its place there; `after`: what follows it. */
export function slipIn<S>(player: { add: (s: S) => void; remove: (i: number) => void }, at: number, count: number, song: S, after: S[]) {
  for (let i = count - 1; i >= at; i--) player.remove(i);
  player.add(song); after.forEach((x) => player.add(x));
}
