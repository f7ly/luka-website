// What's behind the numbers on an account's page in the control panel: what it played, follows, liked and wrote, the reports
// against it and its tickets. For the owner's accounts and @LuKaWaves alone; partners don't have it.
export const USES = ['listens', 'following', 'likes', 'comments', 'reports', 'tickets'];

export async function panelUse({ db, id, kind, from, json, faces, file, picture }) {
  const rows = (await db.rpc('app_panel_account_list', { p_id: id, p_kind: kind, p_from: Math.max(0, Number(from) || 0), p_most: 51 })) || []; const page = rows.slice(0, 50);
  const ids = [...new Set(page.map((r) => Number(r.account)).filter(Boolean))]; const them = ids.length ? await faces(ids) : new Map();
  // Songs and waves, people and artists have numbers of their own that can meet: each row gets one no other has.
  const APART = { artist: 1, wave: 1, chat: 1 };
  return json({ more: rows.length > 50, rows: page.map((r) => { const f = r.account ? them.get(Number(r.account)) : null; const song = r.kind === 'song';
    return { id: APART[r.kind] ? -Number(r.ref) : Number(r.ref), kind: r.kind, ref: Number(r.ref), at: r.at, ...(f?.name || r.kind === 'artist' ? { who: { id: Number(r.account) || 0, name: (r.kind === 'artist' ? r.title : '') || f?.name || '', avatar: f?.avatar || (r.kind === 'artist' ? picture(r.art || '') : ''), verified: f?.verified } } : {}),
      title: r.title || '', under: r.under || '', art: r.art && r.kind !== 'artist' ? (song ? picture(r.art) : file(r.art)) : '', text: String(r.text || '').slice(0, 200), ...(r.n ? { n: Number(r.n) } : {}), ...(r.wave ? { wave: Number(r.wave), open: Boolean(r.open), live: Boolean(r.live) } : {}),
      ...(r.reason ? { reason: r.reason } : {}), ...(r.handled === null || r.handled === undefined ? {} : { handled: Boolean(r.handled) }), ...(r.status ? { status: r.status } : {}) }; }) });
}
