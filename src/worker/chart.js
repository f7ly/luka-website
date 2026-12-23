// The Top 50's memory: today's places are written down once a day, and each song is told where it
// stood the last time (was), its best place so far (best) and how many days it has been in (days).
export async function withMoves(db, top, today = new Date().toISOString().slice(0, 10)) {
  const played = top.filter((x) => x.listeners > 0);
  if (!played.length) return top;
  const since = new Date(Date.parse(today) - 60 * 864e5).toISOString().slice(0, 10);
  const rows = (await db.select('app_chart_days', 'select=day,track_id,rank&day=gte.' + since + '&track_id=in.(' + played.map((x) => x.id).join(',') + ')&order=day.desc&limit=3000').catch(() => null));
  if (!rows) return top;
  const before = rows.filter((r) => String(r.day).slice(0, 10) < today);
  // The last day that was written down, for any song: a song missing from it is new to the chart.
  const last = ((await db.select('app_chart_days', 'select=day&day=lt.' + today + '&order=day.desc&limit=1').catch(() => [])) || [])[0];
  const lastDay = last ? String(last.day).slice(0, 10) : '';
  if (!rows.some((r) => String(r.day).slice(0, 10) === today)) {
    await db.upsert('app_chart_days', top.map((x, i) => ({ day: today, track_id: x.id, rank: i + 1, listeners: x.listeners })).filter((x) => x.listeners > 0), { onConflict: 'day,track_id' }).catch(() => {});
  }
  const past = new Map();
  for (const r of before) { const k = Number(r.track_id); if (!past.has(k)) past.set(k, []); past.get(k).push({ day: String(r.day).slice(0, 10), rank: Number(r.rank) }); }
  return top.map((x, i) => {
    if (!x.listeners || !lastDay) return x;
    const mine = past.get(x.id) || [];
    const y = mine.find((r) => r.day === lastDay);
    return { ...x, was: y ? y.rank : null, best: Math.min(i + 1, ...mine.map((r) => r.rank)), days: mine.length + 1 };
  });
}
