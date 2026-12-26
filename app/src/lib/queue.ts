// The player's queue, the parts that are only counting.
/** Up to `most` songs of a long list to keep on the phone, always with the one that's on, and its place among them. */
export function keptSpot<T>(list: T[], index: number, most = 300): { list: T[]; index: number } {
  const from = Math.max(0, Math.min(index - 50, list.length - most));
  return { list: list.slice(from, from + most), index: index - from };
}
/** Shuffle off: the list as it was. A song that came from outside it (added, or picked to follow) goes before it. */
export const backInOrder = <T>(base: T[], now: T): T[] => (base.includes(now) ? base : [now, ...base]);
/** The next songs to hand to the phone's player: from `from`, never past `most` in all, and only while they're files. */
export function nextRun<T>(list: T[], start: number, from: number, file: (x: T) => boolean, most = 40): number {
  let end = from - 1;
  while (end < list.length - 1 && end - start < most && file(list[end + 1])) end++;
  return end;
}
/** Where the song that was on is now, when some of the list has gone since: itself, or what came after it. -1: nothing's left. */
export function placeAgain(was: number[], index: number, now: number[]): number {
  const here = new Map(now.map((id, i) => [id, i]));
  for (let i = Math.max(0, index); i < was.length; i++) { const at = here.get(was[i]); if (at !== undefined) return at; }
  return now.length - 1;
}
