// How often a name (every 7 days) and a @username (every 30) can change, the same for people and artists' Waves profiles.
const DAY = 864e5;
const day = (iso) => new Date(iso).toISOString().slice(0, 10);
/** When each can change again: '' when it can now. */
export async function changeAfter(db, me) {
  const row = ((await db.select('app_listeners', 'select=name_at,username_at&id=eq.' + Number(me) + '&limit=1').catch(() => [])) || [])[0] || {};
  const next = (at, days) => { const t = at ? Date.parse(at) + days * DAY : 0; return t > Date.now() ? new Date(t).toISOString() : ''; };
  return { nameAfter: next(row.name_at, 7), usernameAfter: next(row.username_at, 30) };
}
/** Why this change can't be made yet, or ''. The first name or @username, and capitals alone, are free. */
export async function tooSoon(db, me, { name, username }) {
  if (!name && !username) return '';
  const a = await changeAfter(db, me);
  if (name && a.nameAfter) return 'You can change your name again after ' + day(a.nameAfter) + '.';
  if (username && a.usernameAfter) return 'You can change your username again after ' + day(a.usernameAfter) + '.';
  return '';
}
export const noteChange = (db, me, { name, username }) => {
  const at = new Date().toISOString();
  return name || username ? db.update('app_listeners', 'id=eq.' + Number(me), { ...(name ? { name_at: at } : {}), ...(username ? { username_at: at } : {}) }, { returning: false }).catch(() => {}) : null;
};
export const changed = (next, was) => next !== undefined && Boolean(was) && String(next).toLowerCase() !== String(was).toLowerCase();
