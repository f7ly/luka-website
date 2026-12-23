/** An artist's profile in Waves is its own (name, @username, picture, bio): what LuKa Studio changes stays on the artist
 *  page, and the other way round. Rows asked for with WAVE_FACE come out with the Waves side in place. */
export const WAVE_FACE = ',wave_name,wave_username,wave_avatar,wave_bio';
export const waveFace = (a) => (a ? { ...a, name: a.wave_name || a.name, username: a.wave_username || a.username, avatar_url: a.wave_avatar || a.avatar_url, ...('bio' in a ? { bio: a.wave_bio ?? a.bio } : {}) } : a);

/** The first time LuKa Studio changes a page linked since: its Waves side keeps what it was showing. */
export const wavesStart = (a) => (a && a.account_id && !Number(a.listener_page) && !a.wave_name
  ? { wave_name: a.name, wave_username: a.username || null, wave_avatar: a.avatar_url || '', wave_bio: a.bio || '' } : {});

// Name, picture and badge of people, by account; an account that runs an artist page shows as that artist.
export function cardsOf(db, mediaUrl) {
  return async (ids) => {
    const list = [...new Set(ids)].filter(Boolean);
    if (!list.length) return new Map();
    const [rows, runs] = await Promise.all([
      db.select('app_listeners', 'select=id,name,username,avatar_url,verified&id=in.(' + list.join(',') + ')').then((r) => r || []),
      db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner,account_id' + WAVE_FACE + '&listener_page=eq.0&account_id=in.(' + list.join(',') + ')').then((r) => (r || []).map(waveFace)),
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
