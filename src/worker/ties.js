// Who follows whom. An artist is followed through their page (app_follows), everyone else by their account
// (app_people_follows): asked here, both count, so an artist's followers are never missed.
const nums = (rows, k) => [...new Set((rows || []).map((r) => Number(r[k])).filter(Boolean))];
const clean = (ids, me) => [...new Set((ids || []).map(Number).filter((x) => x && x !== Number(me)))];
const pagesOf = (db, ids) => db.select('app_artists', 'select=id,account_id&listener_page=eq.0&account_id=in.(' + ids.join(',') + ')').then((r) => r || []);

/** Of these accounts, the ones that follow `me` (or the page I run). */
export async function followersAmong(db, me, ids) {
  const list = clean(ids, me); if (!me || !list.length) return new Set();
  const [people, pages] = await Promise.all([
    db.select('app_people_follows', 'select=follower_id&followee_id=eq.' + Number(me) + '&follower_id=in.(' + list.join(',') + ')'), pagesOf(db, [Number(me)])]);
  const fans = pages.length ? await db.select('app_follows', 'select=listener_id&artist_id=in.(' + nums(pages, 'id').join(',') + ')&listener_id=in.(' + list.join(',') + ')') : [];
  return new Set([...nums(people, 'follower_id'), ...nums(fans, 'listener_id')]);
}
/** Of these accounts, the ones `me` follows (them, or the page they run). */
export async function followedAmong(db, me, ids) {
  const list = clean(ids, me); if (!me || !list.length) return new Set();
  const [people, pages] = await Promise.all([
    db.select('app_people_follows', 'select=followee_id&follower_id=eq.' + Number(me) + '&followee_id=in.(' + list.join(',') + ')'), pagesOf(db, list)]);
  const mine = pages.length ? new Set(nums(await db.select('app_follows', 'select=artist_id&listener_id=eq.' + Number(me) + '&artist_id=in.(' + nums(pages, 'id').join(',') + ')'), 'artist_id')) : new Set();
  return new Set([...nums(people, 'followee_id'), ...nums(pages.filter((p) => mine.has(Number(p.id))), 'account_id')]);
}
/** Everyone who follows `me` (or the page I run), newest first. */
export async function followersOf(db, me, limit = 300) {
  const [people, pages] = await Promise.all([
    db.select('app_people_follows', 'select=follower_id,created_at&followee_id=eq.' + Number(me) + '&order=created_at.desc&limit=' + limit), pagesOf(db, [Number(me)])]);
  const fans = pages.length ? await db.select('app_follows', 'select=listener_id,created_at&artist_id=in.(' + nums(pages, 'id').join(',') + ')&order=created_at.desc&limit=' + limit) : [];
  const all = [...(people || []).map((r) => [Number(r.follower_id), r.created_at]), ...(fans || []).map((r) => [Number(r.listener_id), r.created_at])].sort((a, b) => String(b[1]).localeCompare(String(a[1])));
  return clean(all.map(([x]) => x), me).slice(0, limit);
}
/** The page an account runs (what following it means), or 0. */
export const pageRunBy = (db, account) => pagesOf(db, [Number(account)]).then((r) => Number(r[0]?.id) || 0);
