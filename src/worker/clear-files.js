// Once: the sound files of pages that are hidden and no longer pulled leave the storage, a hundred at a time.
// Which pages is said in the database (`files_to_clear`); nothing there, nothing happens.
const KEY = 'files_to_clear', EACH = 100, ROUND = 16;
/** False when there's nothing to do. A hundred that failed keep their links, and the rest go on. */
export async function clearFiles(db, storage) {
  const row = ((await db.select('app_private', 'select=value&key=eq.' + KEY + '&limit=1')) || [])[0];
  const ids = String(row?.value || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) return false;
  const pages = (await db.select('app_artists', 'select=id&published=eq.0&audio_ok=eq.0&id=in.(' + ids.join(',') + ')')) || [];
  if (pages.length !== ids.length) { console.error('clear files: a page is showing, stopped'); return false; }
  let after = 0, done = 0, failed = 0;
  for (let i = 0; i < ROUND; i++) {
    const part = (await db.select('app_tracks', 'select=id,media_url&artist_id=in.(' + ids.join(',') + ')&media_url=like./media/audio/*&id=gt.' + after + '&order=id.asc&limit=' + EACH)) || [];
    if (!part.length) break;
    after = Number(part[part.length - 1].id);
    try {
      await storage.removeMany(part.map((r) => r.media_url.slice(7)));
      await db.update('app_tracks', 'id=in.(' + part.map((r) => Number(r.id)).join(',') + ')', { media_url: '' }, { returning: false });
      done += part.length;
    } catch (e) { failed += part.length; console.error('clear files: ' + part[0].id + '-' + after + ' ' + (e?.message || e)); }
  }
  console.log('clear files: ' + done + ' gone, ' + failed + ' failed');
  return done + failed > 0;
}
