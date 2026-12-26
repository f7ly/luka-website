// Original sounds: a wave whose sound isn't one of the app's songs has a sound of its own, named after
// its maker. Others can open it, see the waves with it, and make one with it.
const usable = (s) => s && s.own_sound_path && s.status === 'live' && (!s.visibility || s.visibility === 'everyone') && s.allow_reuse !== false;
// What its maker lets others do with what's theirs ("Reuse of content"; a private account's stays its own).
const lent = (s, conf, by, me) => { const c = conf(s.account_id); return Number(s.account_id) === me || (!c.private && c.duets !== 'none' && (c.duets !== 'followers' || Boolean(by?.following))); };
const COLUMNS = 'id,account_id,artist_id,own_sound_path,status,visibility,allow_reuse,duration,kind,poster_path,video_path';
/** The wave's own cover (its first photo, when it's photos): only where the wave itself can be seen, else its maker's picture. */
const coverOf = (s, by, seen, publicFile) => (seen && publicFile(s.poster_path || (s.kind === 'photo' ? s.video_path : ''))) || by.avatar;

/** The original sound of each wave that has one: its own, the one it was made with, or the one heard in it. */
export async function originalsFor(db, rows, { me, authors, publicFile, nums, settingsOf }) {
  const ids = nums(rows, 'id'); if (!ids.length) return new Map();
  const mine = (await db.select('app_waves', 'select=id,own_sound_path,sound_wave_id,matched_wave_id&id=in.(' + ids.join(',') + ')&or=(own_sound_path.not.is.null,sound_wave_id.not.is.null,matched_wave_id.not.is.null)').catch(() => [])) || [];
  if (!mine.length) return new Map();
  const from = (r) => Number(r.sound_wave_id || r.matched_wave_id || (r.own_sound_path ? r.id : 0));
  const sources = (await db.select('app_waves', 'select=' + COLUMNS + '&id=in.(' + [...new Set(mine.map(from))].join(',') + ')').catch(() => [])) || [];
  const [who, conf] = await Promise.all([authors(sources), settingsOf(sources.map((s) => s.account_id))]); const byId = new Map(sources.map((s) => [Number(s.id), s]));
  const out = new Map();
  for (const r of mine) {
    const s = byId.get(from(r)); if (!s) continue;
    // One made with it goes on playing it; taken down or closed to others, it's only not offered any more.
    if (!s.own_sound_path || (!usable(s) && !r.sound_wave_id && Number(s.id) !== Number(r.id))) continue;
    const by = who(s);
    out.set(Number(r.id), { waveId: Number(s.id), by: by.name, cover: coverOf(s, by, Number(s.id) === Number(r.id) || (s.status === 'live' && (!s.visibility || s.visibility === 'everyone') && !conf(s.account_id).private), publicFile), url: publicFile(s.own_sound_path), seconds: Number(s.duration) || 0, played: Boolean(r.sound_wave_id), open: usable(s) && lent(s, conf, by, me) });
  }
  return out;
}

/** Original sounds by the wave they come from (for a story one was heard in). */
export async function soundsByWave(db, ids, { me, authors, publicFile, settingsOf }) {
  const want = [...new Set(ids.filter(Boolean))]; if (!want.length) return new Map();
  const rows = ((await db.select('app_waves', 'select=' + COLUMNS + '&id=in.(' + want.join(',') + ')').catch(() => [])) || []).filter(usable);
  const [who, conf] = await Promise.all([authors(rows), settingsOf(rows.map((s) => s.account_id))]);
  return new Map(rows.map((s) => { const by = who(s); return [Number(s.id), { waveId: Number(s.id), by: by.name, cover: coverOf(s, by, !conf(s.account_id).private, publicFile), url: publicFile(s.own_sound_path), seconds: Number(s.duration) || 0, played: false, open: lent(s, conf, by, me) }]; }));
}

/** The wave whose sound this one is made with, when it may be used. */
export async function soundToUse(db, id, may) {
  const s = id ? ((await db.select('app_waves', 'select=' + COLUMNS + '&id=eq.' + Number(id) + '&limit=1').catch(() => [])) || [])[0] : null;
  return usable(s) && (await may(s)) ? Number(s.id) : null;
}
