// Someone who blocks you isn't there for you any more: their account can't be found, by its page, its name or in
// Messages ("Account not found"), and nothing says why. What you wrote to each other stays with you.
import { isOfficial } from './labels.js';
const nums = (rows, k) => new Set((rows || []).map((r) => Number(r[k])).filter(Boolean));
/** Who is blocked and what is private is never guessed: a read that fails is asked once more, and if that fails too
 *  the page is refused ("Try again") instead of showing what it shouldn't. */
export async function sure(ask) {
  try { return await ask(); } catch { await new Promise((ok) => setTimeout(ok, 120)); }
  try { return await ask(); } catch (problem) { throw Object.assign(new Error('Try again.'), { status: 503, unsure: true, cause: problem }); }
}
/** Accounts their owners paused: not there for anyone until they sign in again. (The app's own account sees them, and the
 *  hidden and banned ones, so it can bring them back.) */
export const pausedOnes = async (db, me = 0) => { if (isOfficial(me)) return new Set(); const s = nums(await sure(() => db.select('app_paused', 'select=account_id&limit=5000')), 'account_id'); s.delete(Number(me)); return s; };
/** The people who blocked this account (of `ids`, or all), and the paused ones. */
export async function blockersOf(db, me, ids = null) {
  if (ids && !ids.length) return new Set();
  const want = ids ? new Set(ids.map(Number)) : null;
  const [off, rows] = await Promise.all([pausedOnes(db, me),
    me ? sure(() => db.select('app_message_blocks', 'select=blocker_id&blocked_id=eq.' + Number(me) + (ids ? '&blocker_id=in.(' + ids.join(',') + ')' : '') + '&limit=5000')) : []]);
  if (want) for (const x of off) if (!want.has(x)) off.delete(x);
  if (!me) return off;
  const by = isOfficial(me) ? new Set() : nums(rows, 'blocker_id');
  return new Set([...by, ...off]);
}
/** Of these accounts, the private ones that haven't let `me` in (following them, or the artist page they run). They
 *  show their name, picture, numbers and buttons, and nothing else. */
export async function lockedOnes(db, me, ids) {
  const list = [...new Set((ids || []).map(Number).filter((x) => x && x !== Number(me)))]; if (!list.length || isOfficial(me)) return new Set();
  const shut = nums(await sure(() => db.select('app_wave_settings', 'select=account_id&private=is.true&account_id=in.(' + list.join(',') + ')')), 'account_id');
  if (!shut.size || !me) return shut;
  const some = [...shut].join(',');
  const [people, pages] = await Promise.all([
    db.select('app_people_follows', 'select=followee_id&follower_id=eq.' + Number(me) + '&followee_id=in.(' + some + ')').catch(() => []),
    db.select('app_artists', 'select=id,account_id&listener_page=eq.0&account_id=in.(' + some + ')').then((r) => r || []).catch(() => []),
  ]);
  for (const x of nums(people, 'followee_id')) shut.delete(x);
  const runs = pages.filter((a) => shut.has(Number(a.account_id)));
  if (runs.length) {
    const follows = nums(await db.select('app_follows', 'select=artist_id&listener_id=eq.' + Number(me) + '&artist_id=in.(' + runs.map((a) => Number(a.id)).join(',') + ')').catch(() => []), 'artist_id');
    for (const a of runs) if (follows.has(Number(a.id))) shut.delete(Number(a.account_id));
  }
  return shut;
}
/** What's left of them to see: their @username, and nobody behind it. */
export const nobody = (id, username = '') => ({ id: Number(id), name: '', username: username || '', avatar: '', verified: false, gone: true });
/** Whether there is a block between two people, whoever made it. */
export const blockBetween = async (db, a, b) => Boolean(Number(a) && Number(b) && Number(a) !== Number(b) && ((await sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + Number(a) + ',blocked_id.eq.' + Number(b) + '),and(blocker_id.eq.' + Number(b) + ',blocked_id.eq.' + Number(a) + '))&limit=1'))) || []).length);
/** Everyone with a block between them and this account, either way. */
export async function apartFrom(db, me) {
  if (!me) return new Set();
  const rows = (await sure(() => db.select('app_message_blocks', 'select=blocker_id,blocked_id&or=(blocker_id.eq.' + Number(me) + ',blocked_id.eq.' + Number(me) + ')&limit=5000'))) || [];
  return new Set(rows.map((r) => (Number(r.blocker_id) === Number(me) ? Number(r.blocked_id) : Number(r.blocker_id))));
}
