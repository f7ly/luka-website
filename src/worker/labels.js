// The small labels under a profile's name: Artist for artist accounts, Special Access for who it was given to
// in LuKa Studio. Kept in a table of its own (app_special_access), apart from the colour of the verified mark.

/** Which of these accounts have Special Access. */
export async function specialOnes(db, ids) {
  const list = [...new Set(ids.map(Number).filter(Boolean))];
  if (!list.length) return new Set();
  const read = () => db.select('app_special_access', 'select=account_id&account_id=in.(' + list.join(',') + ')');
  return new Set(((await read().catch(read).catch(() => [])) || []).map((r) => Number(r.account_id)));
}

/** A profile's labels, in the order they show. */
export async function labelsOf(db, account, artistPage = false) {
  const id = Number(account) || 0;
  const [special, page, own] = await Promise.all([
    specialOnes(db, [id]),
    artistPage || !id ? [] : db.select('app_artists', 'select=id&account_id=eq.' + id + '&listener_page=eq.0&limit=1').catch(() => []),
    artistPage || !id ? [] : db.select('app_listeners', 'select=id&id=eq.' + id + '&owner_account=is.true&limit=1').catch(() => []),
  ]);
  return [...(artistPage || page?.length || own?.length ? ['artist'] : []), ...(special.has(id) ? ['special'] : [])];
}

/** The same labels on a page outside the app. */
export const LABEL = { artist: 'Artist', special: 'Special Access' };

/** LuKa Studio, the owner alone: gives it (PUT) or takes it back (DELETE). Written in the activity log by the same step. */
export async function handleSpecialAccess({ path, method, db, role, json }) {
  const at = path.match(/^\/api\/admin\/app\/listeners\/(\d+)\/special$/);
  if (!at || !['PUT', 'DELETE'].includes(method)) return null;
  if (role !== 'owner') return json({ error: 'Only the owner can do this.' }, 403);
  const now = await db.rpc('app_set_special_access', { p_account: Number(at[1]), p_on: method === 'PUT' });
  if (now === null || now === undefined) return json({ error: 'Not found.' }, 404);
  return json({ ok: true, special: Boolean(now) });
}
