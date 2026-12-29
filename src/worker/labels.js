// The small labels under a profile's name: Artist for artist accounts, Special Access for who it was given to
// in LuKa Studio. Kept in a table of its own (app_special_access), apart from the colour of the verified mark.

/** Which of these accounts have Special Access. */
export async function specialOnes(db, ids) {
  const list = [...new Set(ids.map(Number).filter(Boolean))];
  if (!list.length) return new Set();
  const read = () => db.select('app_special_access', 'select=account_id&account_id=in.(' + list.join(',') + ')');
  return new Set(((await read().catch(read).catch(() => [])) || []).map((r) => Number(r.account_id)));
}

/** The app's own account (@LuKaWaves): the only one that says Official. Nobody can give it or take it. */
const OFFICIAL = 19;
export const isOfficial = (account) => Number(account) === OFFICIAL;

/** A company (a record label), given in LuKa Studio or by the app's own account. */
export const isCompany = (db, id) => (id ? db.select('app_companies', 'select=account_id&account_id=eq.' + Number(id) + '&limit=1').then((r) => Boolean(r?.length)).catch(() => false) : Promise.resolve(false));

/** The one label a profile shows: Official on the app's own account, Special Access or Company where it was given, else Artist on an artist's account. */
export async function labelsOf(db, account, artistPage = false) {
  const id = Number(account) || 0;
  if (isOfficial(id)) return ['official'];
  const [special, company, byHand, page] = await Promise.all([
    specialOnes(db, [id]), isCompany(db, id),
    // Given or hidden from someone's profile (powers.js): a look, nothing is allowed by it.
    id ? db.select('app_artist_labels', 'select=shown&account_id=eq.' + id + '&limit=1').then((r) => r?.[0]).catch(() => null) : null,
    artistPage || !id ? [] : db.select('app_artists', 'select=id&account_id=eq.' + id + '&listener_page=eq.0&limit=1').catch(() => []),
  ]);
  return special.has(id) ? ['special'] : company ? ['company'] : (byHand ? byHand.shown : artistPage || page?.length) ? ['artist'] : [];
}

/** The app owner's own accounts. (app_artists.owner is only a mark: other pages wear it too.) */
export const ownersOf = async (db) => ((await db.select('app_listeners', 'select=id&owner_account=is.true&order=id.asc').catch(() => [])) || []).map((r) => Number(r.id));

/** The same line on a page outside the app: @username · Artist (or Special Access, or Official). */
const LABEL = { artist: 'Artist', special: 'Special Access', official: 'Official', company: 'Company' };
export const HANDLE_STYLE = '@font-face{font-family:LM;src:url(/assets/fonts/spacegrotesk-500medium.woff2) format("woff2");font-weight:500;font-display:swap}.at{display:flex;align-items:center;max-width:100%;color:rgba(255,255,255,.62);font-size:15px;line-height:20px;margin:3px 0 0;white-space:nowrap}.at bdi{direction:ltr;overflow:hidden;text-overflow:ellipsis}.at b{flex:none;direction:ltr;font-family:LM,sans-serif;font-weight:500}.at i{flex:none;width:2.2px;height:2.2px;border-radius:50%;background:currentColor;margin:1px 5.2px 0}';
/** The app's own account's mark on those pages (they're dark), as large as the others. */
export const OFFICIAL_MARK = '<img src="/assets/brand/official-dark.svg" alt="✓" width="22" height="22" style="flex:none;vertical-align:middle">';
/** A company's mark there: a note. */
export const MUSIC_MARK = '<svg viewBox="0 0 24 24" width="21" height="21" role="img" aria-label="✓" style="flex:none;vertical-align:middle"><g fill="#fff"><rect x="3" y="3" width="18" height="18" rx="2.6"/><rect x="3" y="3" width="18" height="18" rx="2.6" transform="rotate(30 12 12)"/><rect x="3" y="3" width="18" height="18" rx="2.6" transform="rotate(60 12 12)"/></g><path fill="#000" d="M12.4 6.4v6.35a2.45 2.45 0 1 0 1.35 2.2V9.1h2.35V6.4z"/></svg>';
/** `name` comes escaped. */
export const handleLine = (name, labels = []) => [name ? `<bdi>@${name}</bdi>` : '', ...labels.map((l) => `<b>${LABEL[l]}</b>`)].filter(Boolean).join('<i></i>');

/** LuKa Studio, the owner alone: gives it (PUT) or takes it back (DELETE). Written in the activity log by the same step. */
export async function handleSpecialAccess({ path, method, db, role, json }) {
  const at = path.match(/^\/api\/admin\/app\/listeners\/(\d+)\/special$/);
  if (!at || !['PUT', 'DELETE'].includes(method)) return null;
  if (role !== 'owner') return json({ error: 'Only the owner can do this.' }, 403);
  const now = await db.rpc('app_set_special_access', { p_account: Number(at[1]), p_on: method === 'PUT' });
  if (now === null || now === undefined) return json({ error: 'Not found.' }, 404);
  return json({ ok: true, special: Boolean(now) });
}

/** The same for Company, and its mark. */
export async function handleCompany({ path, method, db, role, json, bump }) {
  const at = path.match(/^\/api\/admin\/app\/listeners\/(\d+)\/company$/);
  if (!at || !['PUT', 'DELETE'].includes(method)) return null;
  if (role !== 'owner') return json({ error: 'Only the owner can do this.' }, 403);
  const said = await db.rpc('app_set_company', { p_account: Number(at[1]), p_on: method === 'PUT', p_by: 'LuKa Studio' });
  if (said !== 'ok' && said !== 'same') return json({ error: said === 'gone' ? 'Not found.' : 'Not allowed.' }, said === 'gone' ? 404 : 400);
  await bump();
  return json({ ok: true, company: method === 'PUT' });
}
