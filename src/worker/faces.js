// Name, picture and badge of people, by account; an account that runs an artist page shows as that artist.
export function cardsOf(db, mediaUrl) {
  return async (ids) => {
    const list = [...new Set(ids)].filter(Boolean);
    if (!list.length) return new Map();
    const [rows, runs] = await Promise.all([
      db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=in.(' + list.join(',') + ')').then((r) => r || []).catch(() => []),
      db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner,account_id&listener_page=eq.0&account_id=in.(' + list.join(',') + ')').then((r) => r || []).catch(() => []),
    ]);
    // An account that runs an artist page shows as that artist (picture, name, @username, badge).
    const page = new Map(runs.map((a) => [Number(a.account_id), a]));
    return new Map(rows.map((p) => {
      const a = page.get(Number(p.id));
      return [Number(p.id), a
        ? { id: Number(p.id), name: a.name, username: a.username || '', avatar: mediaUrl(a.avatar_url || ''), verified: Boolean(Number(a.verified) || Number(a.owner)), owner: Boolean(Number(a.owner)), artistId: Number(a.id) }
        : { id: Number(p.id), name: p.name, username: p.username || '', avatar: mediaUrl(p.avatar_url || ''), verified: Boolean(Number(p.verified)) }];
    }));
  };
}
