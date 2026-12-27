/**
 * Adding an artist from LuKa Studio: what a link points at, and whether that channel is here already.
 * Nothing is saved until the channel has really been read (see readArtistLinks in app-api.js).
 */

/** The video a link opens (watch, Shorts, live, youtu.be), or nothing for a channel or a playlist. */
export function videoOf(link) {
  try {
    const url = new URL(link); const parts = url.pathname.split('/').filter(Boolean);
    if (url.searchParams.get('list')) return '';
    const id = /(^|\.)youtu\.be$/i.test(url.hostname) ? parts[0] : parts[0] === 'watch' ? url.searchParams.get('v') : /^(shorts|live|embed)$/.test(parts[0] || '') ? parts[1] : '';
    return /^[\w-]{11}$/.test(id || '') ? id : '';
  } catch { return ''; }
}

/** The names a channel goes by in saved links: its id (UC…) and its @handle. */
export function channelNames(...texts) {
  const out = new Set();
  for (const text of texts) {
    let said = String(text || ''); try { said = decodeURIComponent(said); } catch { /* as it is */ }
    for (const m of said.matchAll(/UC[\w-]{22}/g)) out.add(m[0]);
    for (const m of said.matchAll(/youtube\.com\/(@[^\s/?#]+)/gi)) out.add(m[1].toLowerCase());
  }
  return out;
}

/** The artist that already has this channel (or Spotify page). One that's in the app comes before a removed one. */
export async function sameArtist(db, { ids = [], row, self = 0 }) {
  const wanted = channelNames(...ids, row.channel_url, row.topic_url);
  const all = (await db.select('app_artists', 'select=id,name,removed,channel_id,channel_url,topic_url,spotify_id&order=id.asc')) || [];
  const found = all.filter((a) => Number(a.id) !== Number(self)
    && ((row.spotify_id && a.spotify_id === row.spotify_id) || [...channelNames(a.channel_id, a.channel_url, a.topic_url)].some((n) => wanted.has(n))));
  return found.find((a) => !a.removed) || found[0] || null;
}
