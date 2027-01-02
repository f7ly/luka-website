// What you'd like to hear, worked out on the phone from what you've actually played: no server, no waiting,
// and it works with no connection. Plain functions (no database here), so they can be tested on their own.

export type Heard = {
  id: number; artist: number; plays: number; skips: number;
  /** Last time (ms), and how strong it is now: each play counts one, half as much every three weeks. */ last: number; score: number;
  /** Plays in each part of the day (night, morning, afternoon, evening). */ parts: number[];
};
export type Song = { id: number; artistId: number | null; createdAt: string; mood?: string; fromRelease?: boolean; order?: number };
/** How known a song is, 0 to 1 (a singer's songs are kept in that order: the lower the number, the more it's been heard). */
export const fameOf = (x: { order?: number }) => (Number(x.order) > 0 ? Math.max(0, Math.min(1, (700 - Number(x.order)) / 500)) : 0);
const DAY = 864e5;
const HALF = 21; // days
/** A score as it stands now. */
export const fade = (score: number, since: number, now = Date.now()) => score * Math.pow(0.5, Math.max(0, now - since) / DAY / HALF);
/** 0 night (12–5), 1 morning (5–12), 2 afternoon (12–18), 3 evening. */
export const partOf = (at: number) => { const h = new Date(at).getHours(); return h < 5 ? 0 : h < 12 ? 1 : h < 18 ? 2 : 3; };

/** A list shuffled the same way for the same seed (so a row stays put through the day). */
export function steady<T>(list: T[], seed: number): T[] {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
/** No artist twice in a row while another is left, and at most `max` songs each. */
export function spread<T extends { artistId: number | null }>(list: T[], max = 99): T[] {
  const count = new Map<number, number>();
  const left = list.filter((x) => { const n = (count.get(x.artistId || 0) || 0) + 1; count.set(x.artistId || 0, n); return n <= max; });
  const out: T[] = [];
  while (left.length) {
    const last = out[out.length - 1]?.artistId;
    let i = left.findIndex((x) => x.artistId !== last); if (i < 0) i = 0;
    out.push(left.splice(i, 1)[0]);
  }
  return out;
}

/** How much each artist is you, now: their songs' scores, follows and likes, less for songs skipped. */
export function artistTaste(heard: Heard[], likes: Set<number>, follows: Set<number>, byId: (id: number) => Song | undefined, now = Date.now()) {
  const out = new Map<number, number>();
  const add = (a: number | null | undefined, v: number) => { if (a) out.set(a, (out.get(a) || 0) + v); };
  for (const h of heard) add(h.artist, fade(h.score, h.last, now) - h.skips * 0.15);
  for (const id of likes) add(byId(id)?.artistId, 0.8);
  for (const a of follows) add(a, 1.5);
  return out;
}

export type Rows = { repeat: number[]; back: number[]; now: number[]; fresh: number[]; discover: number[] };
/** Home's rows: on repeat lately, loved but not heard for a while, right for this part of the day, new from
 *  your artists, and songs you've never played by artists close to your taste. */
export function rowsFor(heard: Heard[], songs: Song[], likes: Set<number>, follows: Set<number>, now = Date.now()): Rows {
  const index = new Map(songs.map((s) => [s.id, s]));
  const mine = heard.filter((h) => index.has(h.id));
  const strength = (h: Heard) => fade(h.score, h.last, now);
  const pick = (list: Heard[], max = 4) => spread(list.map((h) => index.get(h.id)!), max).map((s) => s.id).slice(0, 20);
  const repeat = pick(mine.filter((h) => h.plays >= 2 && now - h.last < 21 * DAY && h.skips <= h.plays).sort((a, b) => strength(b) - strength(a)));
  const back = pick(mine.filter((h) => (h.plays >= 3 || likes.has(h.id)) && now - h.last > 30 * DAY && h.skips <= h.plays / 2).sort((a, b) => b.plays + (likes.has(b.id) ? 3 : 0) - a.plays - (likes.has(a.id) ? 3 : 0)));
  const part = partOf(now);
  const share = (h: Heard) => { const all = h.parts.reduce((x, y) => x + y, 0); return all ? h.parts[part] / all : 0; };
  const nowRow = pick(mine.filter((h) => h.parts[part] >= 1 && share(h) > 0.34).sort((a, b) => share(b) * strength(b) - share(a) * strength(a)), 3);
  const taste = artistTaste(heard, likes, follows, (id) => index.get(id), now);
  const known = new Set(heard.map((h) => h.id));
  const day = Math.floor(now / DAY);
  const fresh = songs.filter((s) => (taste.get(s.artistId || 0) || 0) > 1 && now - Date.parse(s.createdAt) < 45 * DAY && !known.has(s.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // Unheard songs: more from the artists you like most, still some from the rest, the same all day.
  const artists = [...taste].filter(([, v]) => v > 0.3).sort((a, b) => b[1] - a[1]).slice(0, 12);
  const by = new Map<number, Song[]>();
  for (const s of songs) if (!known.has(s.id) && s.artistId) { const l = by.get(s.artistId); if (l) l.push(s); else by.set(s.artistId, [s]); }
  const discover: Song[] = [];
  artists.forEach(([a], i) => { // From the ones people know best, not just any of hundreds.
    const best = [...(by.get(a) || [])].sort((x, y) => fameOf(y) - fameOf(x)).slice(0, 40);
    discover.push(...steady(best, day * 31 + a).slice(0, i < 3 ? 5 : 2)); });
  return { repeat, back, now: nowRow, fresh: spread(fresh, 4).map((s) => s.id).slice(0, 20), discover: spread(steady(discover, day)).map((s) => s.id).slice(0, 24) };
}

/** What plays when a list ends: songs that went with this one before, the same artist, close artists and
 *  the same mood; fewer of what you skip, and nothing just heard. */
export function upNext(seed: Song, songs: Song[], heard: Heard[], opts: { likes: Set<number>; follows: Set<number>; skip: Set<number>; with?: Map<number, number>; near?: number[]; /** Songs the server says go with it, best first. */ alike?: number[]; count?: number; now?: number; random?: () => number }): number[] {
  const now = opts.now ?? Date.now(); const random = opts.random || Math.random; const count = opts.count || 12;
  const stats = new Map(heard.map((h) => [h.id, h]));
  const index = new Map(songs.map((s) => [s.id, s]));
  const taste = artistTaste(heard, opts.likes, opts.follows, (id) => index.get(id), now);
  const near = new Map((opts.near || []).map((a, i) => [a, 1 - i * 0.12]));
  const alike = new Map((opts.alike || []).map((id, i, all) => [id, 1 - (i / Math.max(1, all.length)) * 0.6]));
  const scored: { s: Song; v: number }[] = [];
  for (const s of songs) {
    if (opts.skip.has(s.id) || s.id === seed.id) continue;
    const h = stats.get(s.id);
    let v = 0;
    if (s.artistId === seed.artistId) v += 2.2;
    v += Math.max(0, near.get(s.artistId || 0) || 0) * 1.6;
    v += Math.min(1.5, Math.max(-1, (taste.get(s.artistId || 0) || 0) * 0.12));
    v += Math.min(2.5, (opts.with?.get(s.id) || 0) * 0.9);
    v += (alike.get(s.id) || 0) * 2.4;
    if (seed.mood && s.mood === seed.mood) v += 0.8;
    if (opts.likes.has(s.id)) v += 0.9;
    if (h) { v += Math.min(1, fade(h.score, h.last, now) * 0.25) - Math.min(2, h.skips * 0.6); if (now - h.last < 3 * 36e5) v -= 2.5; }
    if (v <= 0.2) continue;
    v += fameOf(s) * 0.9; // between songs that fit, the better known one
    scored.push({ s, v: v + random() * 1.4 }); // a little chance, so it isn't the same every time
  }
  scored.sort((a, b) => b.v - a.v);
  return spread(scored.slice(0, count * 4).map((x) => x.s), Math.max(3, Math.ceil(count / 2))).slice(0, count).map((s) => s.id);
}

export type Listen = { track: number; artist: number; at: number; seconds: number };
/** Days in a row with some listening, up to today (today not needed yet). */
export function streak(days: Set<string>, now = Date.now()) {
  const key = (t: number) => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  let n = 0; let t = now;
  if (!days.has(key(t))) t -= DAY;
  while (days.has(key(t))) { n++; t -= DAY; }
  return n;
}
/** Listening over a while, summed up: minutes, songs, artists, days, hours of the day. */
export function sumUp(list: Listen[], from: number, now = Date.now()) {
  const songs = new Map<number, { n: number; s: number }>(); const artists = new Map<number, { n: number; s: number }>();
  const hours = new Array<number>(24).fill(0); const perDay = new Map<string, number>(); const days = new Set<string>();
  const key = (t: number) => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  let seconds = 0; let before = 0; const span = now - from;
  for (const l of list) {
    if (l.seconds >= 20) days.add(key(l.at));
    if (l.at < from) { if (l.at >= from - span) before += l.seconds; continue; }
    seconds += l.seconds; hours[new Date(l.at).getHours()] += l.seconds;
    perDay.set(key(l.at), (perDay.get(key(l.at)) || 0) + l.seconds);
    const add = (m: typeof songs, id: number) => { const x = m.get(id) || { n: 0, s: 0 }; x.n += l.seconds >= 20 ? 1 : 0; x.s += l.seconds; m.set(id, x); };
    add(songs, l.track); if (l.artist) add(artists, l.artist);
  }
  const top = (m: typeof songs) => [...m].map(([id, x]) => ({ id, plays: x.n, minutes: Math.round(x.s / 60) })).sort((a, b) => b.minutes - a.minutes || b.plays - a.plays);
  const week = Array.from({ length: Math.min(31, Math.max(1, Math.round(span / DAY))) }, (_, i, ) => { const t = now - i * DAY; return { at: t, minutes: Math.round((perDay.get(key(t)) || 0) / 60) }; }).reverse();
  const byMonth = new Map<string, number>();
  for (const l of list) if (l.at >= from) { const d = new Date(l.at); const k = d.getFullYear() * 12 + d.getMonth() + ''; byMonth.set(k, (byMonth.get(k) || 0) + l.seconds); }
  const today = new Date(now); const last = today.getFullYear() * 12 + today.getMonth();
  const months = Array.from({ length: 12 }, (_, i) => { const m = last - 11 + i; return { at: new Date(Math.floor(m / 12), m % 12, 15).getTime(), minutes: Math.round((byMonth.get(String(m)) || 0) / 60) }; });
  return { months, minutes: Math.round(seconds / 60), before: Math.round(before / 60), songs: top(songs), artists: top(artists), hours: hours.map((x) => Math.round(x / 60)), days: week, streak: streak(days, now) };
}
