// Editing an artist's Waves profile: its name, @username, picture and bio here only. The artist page (LuKa Studio) keeps its own.
import { openCopy } from './closed-files.js';
import { createSupabaseStorage } from './supabase-db.js';
import { profileLook } from './judge.js';
import { studioArtistOf } from './app-extras.js';
import { waveFace, wavesStart } from './faces.js';
import { dropPictures, gifStop } from './old-pictures.js';
import { changeAfter, changed, noteChange, tooSoon } from './name-rules.js';

const PERSON = /^(?=.{1,10}$)[A-Za-z0-9](?:[a-z0-9._]*[a-z0-9])?$/;
const HANDLE = /^(?=.{2,24}$)[A-Za-z0-9](?:[a-z0-9._]*[a-z0-9])?$/;
/** What the editor needs while you type: whether a @username is free for your Waves profile, and when each can change again. */
export async function waveNames({ url, db, me, reply, handleTaken }) {
  const u = url.searchParams.get('u');
  if (u === null) return reply(await changeAfter(db, me));
  const raw = String(u).trim().replace(/^@/, '').slice(0, 30); const v = raw.charAt(0) + raw.slice(1).toLowerCase();
  const artist = await studioArtistOf(db, me); const page = artist && !artist.team_member && !Number(artist.listener_page) ? artist : null;
  const mine = page ? waveFace(page).username : ((await db.select('app_listeners', 'select=username&id=eq.' + me + '&limit=1').catch(() => [])) || [])[0]?.username;
  if (mine && v.toLowerCase() === String(mine).toLowerCase()) return reply({ username: v, available: true, mine: true });
  if (!(page ? HANDLE : PERSON).test(v)) return reply({ username: v, available: false, reason: 'invalid' });
  const taken = await handleTaken(db, v, me, page ? Number(page.id) : 0);
  return reply({ username: v, available: !taken, reason: taken ? 'taken' : '' });
}
export async function handleWaveIdentity({ request, env, ctx, db, me, body, reply, fail, text, lookAt, mediaUrl, handleTaken }) {
  const artist = await studioArtistOf(db, me);
  if (!artist || artist.team_member || Number(artist.listener_page)) return fail('This account is not linked to an artist page.', 403);
  const data = await body(request); const patch = {}; let spare = null;
  if (data.name !== undefined) { const v = text(data.name, 40); if (!v) return fail('Write a name.'); patch.wave_name = v; }
  if (data.bio !== undefined) patch.wave_bio = text(data.bio, 300);
  if (data.username !== undefined) {
    const raw = text(data.username, 30).replace(/^@/, ''); const v = raw.charAt(0) + raw.slice(1).toLowerCase();
    if (!HANDLE.test(v)) return fail('Usernames are letters or numbers (dots and _ allowed inside).', 400);
    if (v.toLowerCase() !== String(artist.wave_username || '').toLowerCase() && (await handleTaken(db, v, me, Number(artist.id)))) return fail('That username is taken.', 409);
    patch.wave_username = v;
  }
  if (data.avatar !== undefined) {
    const p = text(data.avatar, 200);
    if (!new RegExp('^waves/' + me + '/[a-z0-9]+(-cover)?\\.(jpg|jpeg|png|webp|gif)$').test(p)) return fail('Send a photo.');
    { const no = await gifStop(env, p); if (no) { ctx.waitUntil(dropPictures(db, env, [p]).catch(() => {})); return fail(no, 413); } }
    if ((await lookAt([p], '', { kind: 'profile', ref: me })).hits.length) { ctx.waitUntil(dropPictures(db, env, [p]).catch(() => {})); return fail('This name or picture breaks the community rules.'); }
    patch.wave_avatar = '/media/' + await openCopy(createSupabaseStorage(env), p); spare = p;
  }
  if (!Object.keys(patch).length) return fail('Nothing to change.');
  const now = waveFace(artist); const moved = { name: changed(patch.wave_name, now.name), username: changed(patch.wave_username, now.username) };
  const wait = await tooSoon(db, me, moved); if (wait) return fail(wait, 429);
  const said = [patch.wave_name, patch.wave_username, patch.wave_bio].filter(Boolean).join(' · ');
  const no = said ? await profileLook(env, db, me, { words: said }) : ''; if (no) return fail(no);
  await db.update('app_artists', 'id=eq.' + Number(artist.id), { ...wavesStart(artist), ...patch }, { returning: false });
  if (patch.wave_avatar) ctx.waitUntil(dropPictures(db, env, [artist.wave_avatar, spare]).catch(() => {}));
  await noteChange(db, me, moved);
  const f = waveFace({ ...artist, ...patch });
  return reply({ waves: { name: f.name, username: f.username || '', avatar: mediaUrl(f.avatar_url || '') }, bio: f.bio || '' });
}
