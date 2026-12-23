// Editing an artist's Waves profile: its name, @username, picture and bio here only. The artist page (LuKa Studio) keeps its own.
import { profileLook } from './judge.js';
import { studioArtistOf } from './app-extras.js';
import { waveFace, wavesStart } from './faces.js';

const HANDLE = /^(?=.{2,24}$)[A-Za-z0-9](?:[a-z0-9._]*[a-z0-9])?$/;
export async function handleWaveIdentity({ request, env, db, me, body, reply, fail, text, lookAt, mediaUrl, handleTaken }) {
  const artist = await studioArtistOf(db, me);
  if (!artist || artist.team_member || Number(artist.listener_page)) return fail('This account is not linked to an artist page.', 403);
  const data = await body(request); const patch = {};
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
    if (!new RegExp('^waves/' + me + '/[a-z0-9]+(-cover)?\\.(jpg|jpeg|png|webp)$').test(p)) return fail('Send a photo.');
    if ((await lookAt([p], '', { kind: 'profile', ref: me })).hits.length) return fail('This name or picture breaks the community rules.');
    patch.wave_avatar = '/media/' + p;
  }
  if (!Object.keys(patch).length) return fail('Nothing to change.');
  const said = [patch.wave_name, patch.wave_username, patch.wave_bio].filter(Boolean).join(' · ');
  const no = said ? await profileLook(env, db, me, { words: said }) : ''; if (no) return fail(no);
  await db.update('app_artists', 'id=eq.' + Number(artist.id), { ...wavesStart(artist), ...patch }, { returning: false });
  const f = waveFace({ ...artist, ...patch });
  return reply({ waves: { name: f.name, username: f.username || '', avatar: mediaUrl(f.avatar_url || '') }, bio: f.bio || '' });
}
