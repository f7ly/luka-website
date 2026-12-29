// The people who aren't there for someone (a block between them, or an account that's away) aren't in any number either:
// what they liked, wrote, saved or passed on is taken off what's shown.
import { apartFrom, pausedOnes, sure } from './blocks.js';
import { isOfficial } from './labels.js';
const list = (x) => [...new Set([...x].map(Number).filter(Boolean))].sort((a, b) => a - b);
/** A number without theirs. */
export const less = (n, theirs) => Math.max(0, (Number(n) || 0) - (Number(theirs) || 0));
/** Everyone out of sight for `me`. (The app's own account: only who it blocked itself.) */
export async function awayFor(db, me) {
  if (isOfficial(me)) return new Set(((await sure(() => db.select('app_message_blocks', 'select=blocked_id&blocker_id=eq.' + Number(me) + '&limit=5000'))) || []).map((r) => Number(r.blocked_id)));
  const [off, apart] = await Promise.all([pausedOnes(db, me), apartFrom(db, me)]); return new Set([...off, ...apart]);
}
/** Who `me` blocked, and who is banned: no trace of these two in Messages. */
export async function shutOut(db, me) {
  const [mine, banned] = await Promise.all([sure(() => db.select('app_message_blocks', 'select=blocked_id&blocker_id=eq.' + Number(me) + '&limit=5000')),
    isOfficial(me) ? [] : sure(() => db.select('app_listeners', 'select=id&locked=eq.ban&limit=5000'))]);
  const out = new Set([...(mine || []).map((r) => Number(r.blocked_id)), ...(banned || []).map((r) => Number(r.id))]); out.delete(Number(me)); return out;
}
const NONE = { likes: 0, comments: 0, saves: 0, reposts: 0 };
/** What's theirs in each wave's numbers. */
export async function theirsIn(db, off, waves) {
  const ids = list(waves); if (!off.size || !ids.length) return () => NONE;
  const m = new Map(((await db.rpc('app_apart_counts', { p_off: list(off), p_waves: ids }).catch(() => [])) || []).map((r) => [Number(r.wave_id), r]));
  return (id) => m.get(Number(id)) || NONE;
}
/** How many of an account's likes are theirs. */
export const theirLikes = async (db, off, account, artist) => (off.size ? Number(await db.rpc('app_apart_likes', { p_off: list(off), p_account: Number(account) || 0, p_artist: Number(artist) || 0 }).catch(() => 0)) || 0 : 0);
/** And of each comment's. */
export async function theirsOn(db, off, comments) {
  const ids = list(comments); const m = new Map(); if (!off.size || !ids.length) return () => 0;
  for (const r of (await db.rpc('app_apart_comment_likes', { p_off: list(off), p_comments: ids }).catch(() => [])) || []) m.set(Number(r.comment_id), Number(r.likes));
  return (id) => m.get(Number(id)) || 0;
}
