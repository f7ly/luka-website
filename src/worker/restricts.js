// Limiting someone without blocking them, and without them being told: what they write under your waves is seen only by
// the two of you, their messages come in silently, and they don't see that you're here or that you read them.
import { sure } from './blocks.js';

export const restrictedBy = async (db, owner) => new Set(((await sure(() => db.select('app_restricts', 'select=other_id&account_id=eq.' + Number(owner) + '&limit=1000'))) || []).map((r) => Number(r.other_id)));
export const isRestricted = async (db, owner, other) => ((await sure(() => db.select('app_restricts', 'select=other_id&account_id=eq.' + Number(owner) + '&other_id=eq.' + Number(other) + '&limit=1'))) || []).length > 0;
/** Which of these limited me. */
export const limitedMe = async (db, me, ids) => new Set(ids.length ? ((await sure(() => db.select('app_restricts', 'select=account_id&other_id=eq.' + Number(me) + '&account_id=in.(' + ids.join(',') + ')'))) || []).map((r) => Number(r.account_id)) : []);

export async function handleRestricts({ path, method, db, me, reply, fail, faces, blockedWith }) {
  if (path === '/api/app/w/restrict' && method === 'GET') {
    const off = await blockedWith(); const ids = [...await restrictedBy(db, me)].filter((x) => !off.has(x)); const face = await faces(ids);
    return reply({ people: ids.map(face).filter(Boolean) });
  }
  const x = path.match(/^\/api\/app\/w\/restrict\/(\d+)$/); if (!x) return null;
  const other = Number(x[1]);
  if (method === 'GET') {
    // (With whether your stories are hidden from them: the same menu says both.)
    const [on, hid] = await Promise.all([isRestricted(db, me, other), db.select('app_story_hidden', 'select=viewer_id&owner_id=eq.' + me + '&viewer_id=eq.' + other + '&limit=1').catch(() => [])]);
    return reply({ on, storyHidden: (hid || []).length > 0 });
  }
  if (other === me) return fail('Pick someone else.');
  if (method === 'PUT') await db.upsert('app_restricts', [{ account_id: me, other_id: other }], { onConflict: 'account_id,other_id', ignoreDuplicates: true, returning: false });
  else if (method === 'DELETE') await db.remove('app_restricts', 'account_id=eq.' + me + '&other_id=eq.' + other, { returning: false });
  else return fail('Not found.', 404);
  return reply({ on: method === 'PUT' });
}
