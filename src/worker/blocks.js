// Someone who blocks you isn't there for you any more: their account can't be found, by its page, its name or in
// Messages ("Account not found"), and nothing says why. What you wrote to each other stays with you.
const nums = (rows, k) => new Set((rows || []).map((r) => Number(r[k])).filter(Boolean));
/** The people who blocked this account (of `ids`, or all). */
/** Accounts their owners paused: not there for anyone until they sign in again. */
export const pausedOnes = async (db, me = 0) => { const s = nums(await db.select('app_paused', 'select=account_id&limit=5000').catch(() => []), 'account_id'); s.delete(Number(me)); return s; };
export async function blockersOf(db, me, ids = null) {
  if (ids && !ids.length) return new Set();
  const off = await pausedOnes(db, me); const want = ids ? new Set(ids.map(Number)) : null;
  if (want) for (const x of off) if (!want.has(x)) off.delete(x);
  if (!me) return off;
  const by = nums(await db.select('app_message_blocks', 'select=blocker_id&blocked_id=eq.' + Number(me) + (ids ? '&blocker_id=in.(' + ids.join(',') + ')' : '') + '&limit=5000').catch(() => []), 'blocker_id');
  return new Set([...by, ...off]);
}
/** What's left of them to see: their @username, and nobody behind it. */
export const nobody = (id, username = '') => ({ id: Number(id), name: '', username: username || '', avatar: '', verified: false, gone: true });
