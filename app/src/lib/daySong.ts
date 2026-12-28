// Which song today's is: the one kept, while it's still there; otherwise the server's; without an answer, one from the songs here.
type Song = { id: number; audioUrl: string; hidden?: string };
export const playable = (song?: Song) => Boolean(song?.audioUrl && !song.hidden);
/** One of these for this day and account: the same all day while the songs are the same. */
export function pickOf(list: Song[], seed: string) {
  const songs = list.filter(playable); if (!songs.length) return 0;
  return songs[[...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % songs.length].id;
}
/** `id` 0: wait for the songs. `keep`: write it down for today. */
export async function dayFor(o: { kept: number; loaded: () => boolean; find: (id: number) => Song | undefined; list: () => Song[]; ask: (not: number) => Promise<number>; seed: string }): Promise<{ id: number; keep: number }> {
  if (o.kept) { if (playable(o.find(o.kept))) return { id: o.kept, keep: o.kept }; if (!o.loaded()) return { id: 0, keep: o.kept }; }
  let not = o.kept;
  for (let i = 0; i < 2; i++) {
    const got = await o.ask(not).catch(() => 0); if (!got) break;
    if (playable(o.find(got))) return { id: got, keep: got };
    if (!o.loaded()) return { id: 0, keep: got };
    not = got;
  }
  // (Not written down: the server is asked again next time.)
  return { id: pickOf(o.list(), o.seed), keep: 0 };
}
