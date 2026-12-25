// Stitch: a wave that opens with up to five seconds of somebody else's. Nothing is copied: the phone plays the part from
// the wave itself, so it stops showing the moment that wave (or its maker) is no longer there for you, or reuse is off.
const LONGEST = 5;
/** What a new wave keeps: which wave, from where, how long; null when it isn't allowed. */
export async function stitchIn(data, { db, num, canSee, mayReuse }) {
  const id = Number(data?.id); if (!id || !(await canSee(id))) return null;
  const w = ((await db.select('app_waves', 'select=id,kind,account_id,artist_id,status,visibility,allow_reuse,duration,edits&id=eq.' + id + '&limit=1')) || [])[0];
  if (!w || w.kind === 'photo' || w.status !== 'live' || (w.visibility && w.visibility !== 'everyone') || !(await mayReuse(w))) return null;
  // Cut into several clips: what its maker took out would show.
  if (w.edits?.clips?.length > 1) return null;
  const from = num(data.from, 0, 600, 0); const seconds = Math.max(1, num(data.seconds, 1, LONGEST, LONGEST));
  return { id, from: Math.max(0, Math.min(from, Math.max(0, (Number(w.duration) || 0) - 1))), seconds };
}
/** The parts to play for these waves. */
export async function stitchesOf(rows, { db, me, authors, settingsOf, blockedWith, publicFile }) {
  const ids = [...new Set(rows.map((w) => Number(w.stitch?.id)).filter(Boolean))]; if (!ids.length) return () => ({});
  const from = ((await db.select('app_waves', 'select=id,account_id,artist_id,video_path,poster_path,track_id,sound_start,sound_volume,video_volume,width,height,edits&status=eq.live&visibility=eq.everyone&allow_reuse=not.is.false&kind=eq.video&id=in.(' + ids.join(',') + ')').catch(() => [])) || []);
  const [who, conf, blocked] = await Promise.all([authors(from), settingsOf(from.map((w) => w.account_id)), blockedWith()]);
  const by = new Map(from.filter((w) => { const c = conf(w.account_id); return Number(w.account_id) === me || (!blocked.has(Number(w.account_id)) && !c.private && c.duets !== 'none'); }).map((w) => [Number(w.id), w]));
  return (w) => {
    const s = by.get(Number(w.stitch?.id)); if (!s) return {}; const p = who(s); const e = s.edits || {};
    return { stitch: { waveId: Number(s.id), video: publicFile(s.video_path), poster: publicFile(s.poster_path), from: (Number(e.trimStart) || 0) + (Number(w.stitch.from) || 0) * (Number(e.speed) || 1), seconds: Number(w.stitch.seconds) || LONGEST, speed: Number(e.speed) || 1, filter: e.filter || '', width: Number(s.width) || 0, height: Number(s.height) || 0,
      trackId: Number(s.track_id) || null, soundStart: (Number(s.sound_start) || 0) + (Number(w.stitch.from) || 0), soundVolume: Number(s.sound_volume ?? 1), videoVolume: Number(s.video_volume ?? 1), name: p.name, username: p.username } };
  };
}
