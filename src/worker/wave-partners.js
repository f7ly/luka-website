// Waves made together: the maker invites up to three people; whoever accepts is named beside the maker,
// and the wave shows on their profile and to their followers. Nothing shows until they accept.
export const MOST_PARTNERS = 3;
const idsIn = (rows, k) => (rows || []).map((r) => Number(r[k])).filter(Boolean);

/** Invites, once the wave is saved. `may` has already dropped blocked people and those who don't take mentions. */
export async function invitePartners(db, wave, me, name, may) {
  const list = may.slice(0, MOST_PARTNERS);
  if (!list.length) return;
  await db.insert('app_wave_partners', list.map((x) => ({ wave_id: wave, account_id: x, joined: false })), { returning: false });
  for (const to of list) await db.insert('app_alerts', { title: 'You were tagged', body: ((name || 'Someone') + ' wants to share a wave with you').slice(0, 140), listener_id: to, link: '/wave?id=' + wave }, { returning: false }).catch(() => {});
}
/** For waves going out: who shares each, and whether you're asked to. */
export async function partnersOf(db, waves, me, { faces, blockedWith }) {
  const rows = waves.length ? ((await db.select('app_wave_partners', 'select=wave_id,account_id,joined&wave_id=in.(' + waves.join(',') + ')&order=created_at.asc&limit=1000').catch(() => [])) || []) : [];
  if (!rows.length) return () => ({});
  const [face, blocked] = await Promise.all([faces(idsIn(rows, 'account_id')), blockedWith()]);
  return (id, owner) => {
    const own = rows.filter((r) => Number(r.wave_id) === id && !blocked.has(Number(r.account_id)));
    const card = (r) => { const p = face(Number(r.account_id)); return p && { id: p.id, artistId: p.artistId, name: p.name, username: p.username, avatar: p.avatar, verified: p.verified }; };
    const joined = own.filter((r) => r.joined).map(card).filter(Boolean);
    const asked = Boolean(me && own.some((r) => !r.joined && Number(r.account_id) === me));
    const waiting = owner === me ? own.filter((r) => !r.joined).map(card).filter(Boolean) : [];
    return { ...(joined.length ? { partners: joined } : {}), ...(asked ? { askedToJoin: true } : {}), ...(waiting.length ? { partnersAsked: waiting } : {}) };
  };
}
/** The waves these accounts share with others (accepted), newest first. */
export async function sharedWaves(db, accounts, limit = 200) {
  if (!accounts.length) return [];
  return idsIn(await db.select('app_wave_partners', 'select=wave_id&joined=eq.true&account_id=in.(' + accounts.slice(0, 500).join(',') + ')&order=created_at.desc&limit=' + limit).catch(() => []), 'wave_id');
}
export async function handlePartners({ path, method, db, me, viewer, reply, fail, ctx }) {
  const x = path.match(/^\/api\/app\/w\/waves\/(\d+)\/partners(?:\/(\d+))?$/);
  if (!x || !['POST', 'DELETE'].includes(method)) return null;
  if (!me) return fail('Sign in first.', 401);
  const id = Number(x[1]); const who = Number(x[2]) || me;
  const w = ((await db.select('app_waves', 'select=id,account_id,status&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
  const row = w ? ((await db.select('app_wave_partners', 'select=account_id,joined&wave_id=eq.' + id + '&account_id=eq.' + who + '&limit=1').catch(() => [])) || [])[0] : null;
  if (!row) return fail('This invite is gone.', 404);
  if (method === 'POST') {
    if (who !== me) return fail('Not yours.', 403);
    if (!row.joined) {
      await db.update('app_wave_partners', 'wave_id=eq.' + id + '&account_id=eq.' + me, { joined: true }, { returning: false });
      ctx.waitUntil(db.insert('app_alerts', { title: viewer?.name || 'LuKaWaves', body: 'Shares your wave now 🤝', listener_id: Number(w.account_id), link: '/wave?id=' + id }, { returning: false }).catch(() => {}));
    }
    return reply({ ok: true });
  }
  // Stepping out yourself, or the maker taking someone off.
  if (who !== me && Number(w.account_id) !== me) return fail('Not yours.', 403);
  await db.remove('app_wave_partners', 'wave_id=eq.' + id + '&account_id=eq.' + who, { returning: false });
  return reply({ ok: true });
}
