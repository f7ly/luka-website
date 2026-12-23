// The best hours to post, picked from when your people are in Waves (see app_wave_best_times).
// Three at most, never two beside each other, so they're real choices.
export function bestHours(times, count = 3) {
  const list = (times || []).map((x) => ({ day: Number(x.day), hour: Number(x.hour), score: Number(x.score) || 0 })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.day - b.day || a.hour - b.hour);
  const out = [];
  for (const x of list) {
    if (out.length >= count) break;
    const at = x.day * 24 + x.hour;
    if (out.every((o) => { const gap = Math.abs(o.day * 24 + o.hour - at); return Math.min(gap, 168 - gap) > 2; })) out.push(x);
  }
  const top = out[0]?.score || 1;
  return out.map((x) => ({ day: x.day, hour: x.hour, strength: Math.round((x.score / top) * 100) }));
}
/** The next time that hour comes round (Riyadh, no summer time), at least `after` ms from now. */
export function nextAt(day, hour, now = Date.now(), after = 15 * 60e3) {
  const local = new Date(now + 3 * 36e5);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hour) - 3 * 36e5;
  let at = start + (((day - local.getUTCDay()) + 7) % 7) * 864e5;
  if (at < now + after) at += 7 * 864e5;
  return new Date(at).toISOString();
}
export async function bestTimes(db, me) {
  const d = (await db.rpc('app_wave_best_times', { p_owner: me }).catch(() => null)) || {};
  const people = Number(d.people) || 0;
  // Two people aren't a pattern: say so instead of guessing.
  if (people < 3) return { people, times: [], grid: [] };
  const grid = Array.from({ length: 24 }, (_, h) => Math.round((d.times || []).filter((x) => Number(x.hour) === h).reduce((n, x) => n + Number(x.score), 0) * 100) / 100);
  return { people, times: bestHours(d.times).map((x) => ({ ...x, next: nextAt(x.day, x.hour) })), grid };
}
