// Which songs someone may reach by their number: the ones out for everyone, their own, and one kept private when they
// have its link (its code, ?k=). Asked wherever a song's number comes from outside.
import { bannedOnes } from './powers.js';

const linkCode = (request) => { try { return String(new URL(request.url).searchParams.get('k') || '').slice(0, 40); } catch { return ''; } };
const out = (t) => Number(t.published) === 1 && !(t.publish_at && Date.parse(t.publish_at) > Date.now());

/** The song, with `owner` (the account whose page it's on, or 0), or null when it isn't there for `me`. */
export async function songFor(db, id, me, request = null, code = request ? linkCode(request) : '') {
  if (!Number(id)) return null;
  const t = ((await db.select('app_tracks', 'select=id,title,artist_id,published,private,private_code,publish_at,allow_comments&id=eq.' + Number(id) + '&limit=1')) || [])[0];
  if (!t) return null;
  const a = t.artist_id ? ((await db.select('app_artists', 'select=id,account_id,published&id=eq.' + Number(t.artist_id) + '&limit=1')) || [])[0] : null;
  const song = { ...t, owner: Number(a?.account_id) || 0 };
  if (out(t) && (!a || Number(a.published) !== 0) && (!Number(t.private) || (code && code === t.private_code))) return song;
  if (!me || !a) return null;
  if (song.owner === Number(me)) return song;
  return ((await db.select('app_artist_team', 'select=artist_id&artist_id=eq.' + Number(a.id) + '&listener_id=eq.' + Number(me) + '&limit=1').catch(() => [])) || []).length ? song : null;
}

/** Of these songs, the ones everyone can hear now, by artists who are here; in the same order. */
export async function openSongs(db, ids) {
  const list = [...new Set(ids.map(Number).filter(Boolean))]; const rows = [];
  for (let i = 0; i < list.length; i += 300) rows.push(...((await db.select('app_tracks', 'select=id,artist_id,publish_at,early_until&published=eq.1&private=eq.0&media_url=neq.&id=in.(' + list.slice(i, i + 300).join(',') + ')')) || []));
  const here = await openArtists(db, rows.map((t) => t.artist_id));
  const ok = new Set(rows.filter((t) => here.has(Number(t.artist_id)) && !(Date.parse(t.publish_at || 0) > Date.now()) && !(Date.parse(t.early_until || 0) > Date.now())).map((t) => Number(t.id)));
  return list.filter((id) => ok.has(id));
}
/** Of these artist pages, the ones that are here: published, and their account isn't banned. */
export async function openArtists(db, ids) {
  const list = [...new Set(ids.map(Number).filter(Boolean))]; if (!list.length) return new Set();
  const [rows, banned] = await Promise.all([db.select('app_artists', 'select=id,account_id&published=eq.1&id=in.(' + list.join(',') + ')'), bannedOnes(db)]);
  return new Set((rows || []).filter((a) => !banned.has(Number(a.account_id))).map((a) => Number(a.id)));
}

/** After a block: what two people were in together ends (a Jam, a list made together, a mix). */
export async function partWays(db, a, b) {
  const pair = [Number(a), Number(b)];
  await Promise.all(pair.map(async (host, i) => {
    const guest = pair[1 - i];
    const [jams, lists] = await Promise.all([db.select('app_jams', 'select=id&host_id=eq.' + host + '&ended=eq.0'), db.select('app_playlists', 'select=id&listener_id=eq.' + host + '&collab=eq.1&limit=500')]);
    if (jams?.length) await db.remove('app_jam_members', 'listener_id=eq.' + guest + '&jam_id=in.(' + jams.map((j) => Number(j.id)).join(',') + ')', { returning: false });
    if (lists?.length) await db.remove('app_playlist_members', 'listener_id=eq.' + guest + '&playlist_id=in.(' + lists.map((l) => Number(l.id)).join(',') + ')', { returning: false });
  }));
  await db.remove('app_blends', 'or=(and(asker_id.eq.' + pair[0] + ',other_id.eq.' + pair[1] + '),and(asker_id.eq.' + pair[1] + ',other_id.eq.' + pair[0] + '))', { returning: false });
}
