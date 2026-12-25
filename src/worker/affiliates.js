// Affiliates: accounts tied to a main one. Everyone sees the main's picture beside their mark, so this is one small list
// for the whole app, the same for all; tying and untying is only for the app's own account (full-access.js).
const OFFICIAL = 19;

export async function handleAffiliates({ path, method, db, reply, faces }) {
  if (path !== '/api/app/w/affiliates' || method !== 'GET') return null;
  const rows = (await db.select('app_affiliates', 'select=account_id,main_id&order=created_at.asc&limit=1000')) || [];
  const ids = [...new Set([OFFICIAL, ...rows.flatMap((r) => [Number(r.account_id), Number(r.main_id)])])];
  const [face, out] = await Promise.all([faces(ids), Promise.all([
    db.select('app_listeners', 'select=id,locked&id=in.(' + ids.join(',') + ')'),
    db.select('app_paused', 'select=account_id&account_id=in.(' + ids.join(',') + ')'),
  ]).then(([a, b]) => new Set([...(a || []).filter((r) => r.locked).map((r) => Number(r.id)), ...(b || []).map((r) => Number(r.account_id))]))]);
  const card = (id) => { const f = out.has(id) ? null : face(id); return f?.name ? { id, ...(f.artistId ? { artistId: f.artistId } : {}), name: f.name, username: f.username, avatar: f.avatar, verified: f.verified, ...(f.owner ? { owner: true } : {}) } : null; };
  const links = rows.map((r) => ({ who: card(Number(r.account_id)), main: card(Number(r.main_id)) })).filter((x) => x.who && x.main);
  return reply({ links, official: card(OFFICIAL) });
}
