// The bell on someone's profile: you hear about each new wave of theirs. It's there for accounts you follow and for public
// ones; whether it still may ring is asked again each time a wave goes out.
import { blockersOf, sure } from './blocks.js';
import { followedAmong, followersAmong } from './ties.js';

const nums = (rows, k) => [...new Set((rows || []).map((r) => Number(r[k])).filter(Boolean))];
export const bellOn = async (db, me, owner) => ((await db.select('app_wave_bells', 'select=owner_id&account_id=eq.' + Number(me) + '&owner_id=eq.' + Number(owner) + '&limit=1').catch(() => [])) || []).length > 0;
const isPrivate = async (db, owner) => Boolean(((await sure(() => db.select('app_wave_settings', 'select=private&account_id=eq.' + Number(owner) + '&limit=1'))) || [])[0]?.private);

export async function handleBells({ path, method, db, me, reply, fail }) {
  const x = path.match(/^\/api\/app\/w\/bell\/(\d+)$/); if (!x) return null;
  const owner = Number(x[1]);
  if (method === 'GET') return reply({ on: await bellOn(db, me, owner) });
  if (method === 'DELETE') { await db.remove('app_wave_bells', 'account_id=eq.' + me + '&owner_id=eq.' + owner, { returning: false }); return reply({ on: false }); }
  if (method !== 'PUT') return fail('Not found.', 404);
  if (owner === me) return fail('Pick someone else.');
  const there = ((await db.select('app_listeners', 'select=id&id=eq.' + owner + '&limit=1')) || []).length > 0;
  const mine = ((await sure(() => db.select('app_message_blocks', 'select=blocked_id&blocker_id=eq.' + me + '&blocked_id=eq.' + owner + '&limit=1'))) || []).length > 0;
  if (!there || mine || (await blockersOf(db, me, [owner])).size) return fail('Not found.', 404);
  if (await isPrivate(db, owner) && !(await followedAmong(db, me, [owner])).has(owner)) return fail('This account is private.', 403);
  await db.upsert('app_wave_bells', [{ account_id: me, owner_id: owner }], { onConflict: 'account_id,owner_id', ignoreDuplicates: true, returning: false });
  return reply({ on: true });
}

/** A wave that's just out: who is told about it (not whoever hears about it already, in `told`). */
export async function bellsFor(db, w, { blocks = new Set(), told = new Set() } = {}) {
  const owner = Number(w.account_id); const seen = w.visibility || 'everyone';
  if (!owner || seen === 'me') return [];
  const ids = nums(await db.select('app_wave_bells', 'select=account_id&owner_id=eq.' + owner + '&limit=5000'), 'account_id').filter((x) => x !== owner && !blocks.has(x) && !told.has(x));
  if (!ids.length) return [];
  if (seen === 'friends') {
    const close = new Set(nums(await db.select('app_close_friends', 'select=friend_id&owner_id=eq.' + owner + '&friend_id=in.(' + ids.join(',') + ')'), 'friend_id'));
    return ids.filter((x) => close.has(x));
  }
  if (seen === 'everyone' && !(await isPrivate(db, owner))) return ids;
  const fans = await followersAmong(db, owner, ids);
  return ids.filter((x) => fans.has(x));
}
