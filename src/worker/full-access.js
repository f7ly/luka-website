// The app's own account (@LuKaWaves, 19): everything about anyone's account, from the three dots in the app. Each request is
// checked here by the number of who is signed in, and again in the database, which writes what was done in the same step.
import { leaveFiles, openCopy } from './closed-files.js';
import { createSupabaseStorage } from './supabase-db.js';
import { isCompany, isOfficial, labelsOf, specialOnes } from './labels.js';
import { waveFace, wavesStart } from './faces.js';
import { dropPictures, gifStop } from './old-pictures.js';
import { REASONS } from './powers.js';
import { handleFullMusic } from './full-music.js';
import { handleFullPost } from './full-waves.js';

const NO = { no: ['Not allowed.', 403], gone: ['Not found.', 404], tied: ['This account can’t be its main account.', 400], mark: ['Not allowed.', 403], reason: ['Pick a reason.', 400] };
const PERSON_ACTS = ['ban', 'unban', 'hide', 'show', 'verify', 'unverify', 'label', 'unlabel', 'special', 'unspecial', 'delete'];
const HANDLE = /^(?=.{1,24}$)[A-Za-z0-9](?:[A-Za-z0-9._]*[A-Za-z0-9])?$/;
const first = (rows) => (rows || [])[0] || null;

/** What each option on this account would do now (the three dots show exactly these). */
export async function fullFor(db, me, account) {
  const id = Number(account); if (!isOfficial(me) || !id || isOfficial(id)) return null;
  const [them, pages, special, labels, held, tied, company] = await Promise.all([
    db.select('app_listeners', 'select=id,verified,locked,owner_account&id=eq.' + id + '&limit=1').then(first),
    db.select('app_artists', 'select=id,verified,owner&listener_page=eq.0&account_id=eq.' + id).then((r) => r || []),
    specialOnes(db, [id]), labelsOf(db, id),
    db.select('app_full_holds', 'select=ref&kind=eq.person&ref=eq.' + id + '&limit=1').then(first),
    db.select('app_affiliates', 'select=main_id&account_id=eq.' + id + '&limit=1').then(first).catch(() => null),
    isCompany(db, id),
  ]);
  if (!them) return null;
  const safe = Boolean(them.owner_account) || id === 6; const fixed = [them, ...pages].some((x) => Number(x.verified) > 1 || Number(x.owner));
  return {
    edit: true,
    ...(fixed ? {} : { verify: (pages.length ? pages : [them]).some((x) => Number(x.verified)) ? 'unverify' : 'verify' }),
    ...(special.has(id) || company ? {} : { label: labels.includes('artist') ? 'unlabel' : 'label' }),
    ...(company ? {} : { special: special.has(id) ? 'unspecial' : 'special' }),
    ...(company ? { company: 'uncompany' } : special.has(id) || them.owner_account ? {} : { company: 'company' }),
    main: tied ? 'untie' : 'tie',
    ...(held ? { hide: 'show' } : safe ? {} : { hide: 'hide' }),
    ...(them.locked === 'ban' ? { ban: 'unban' } : safe ? {} : { ban: 'ban' }),
    ...(safe ? {} : { delete: 'delete' }),
  };
}

export async function handleFull(all) {
  const { path, method, request, env, ctx, db, me, reply, fail, body, text, mediaUrl, publicFile, handleTaken, shut, bump, wipe } = all;
  if (!path.startsWith('/api/app/w/full/')) return null;
  if (!isOfficial(me)) return fail('Not allowed.', 403);
  // What's hidden or banned in the music, in the catalog's own shape.
  if (path === '/api/app/w/full/hidden' && method === 'GET') return reply((await db.rpc('app_full_hidden')) || { artists: [], tracks: [] });
  const at = path.match(/^\/api\/app\/w\/full\/(person|track|artist|wave|story|comment)\/(\d+)$/); if (!at) return fail('Not found.', 404);
  if (['wave', 'story', 'comment'].includes(at[1])) return handleFullPost({ ...all, kind: at[1], id: Number(at[2]) });
  if (at[1] !== 'person') return handleFullMusic({ ...all, kind: at[1], id: Number(at[2]) });
  const id = Number(at[2]);
  const person = first(await db.select('app_listeners', 'select=id,name,username,avatar_url,bio&id=eq.' + id + '&limit=1')); if (!person) return fail('Not found.', 404);
  // An account that runs an artist page shows as the page in Waves: that's what is edited, there only.
  const page = first(await db.select('app_artists', 'select=*&listener_page=eq.0&account_id=eq.' + id + '&limit=1'));
  const conf = first(await db.select('app_wave_settings', 'select=background_path,background_video,links&account_id=eq.' + id + '&limit=1')) || {};
  const face = page ? waveFace(page) : person;
  if (method === 'GET') {
    const back = conf.background_path || '';
    return reply({ name: face.name || '', username: face.username || '', bio: face.bio || '', links: conf.links || [], avatar: mediaUrl(face.avatar_url || ''), cover: back ? (back.startsWith('/') ? mediaUrl(back) : publicFile(back)) : '' });
  }
  if (method === 'PATCH') {
    const data = await body(request); const patch = {}; const set = {}; const old = [];
    const words = (k, max) => { if (data[k] !== undefined) patch[k] = text(data[k], max); };
    words('name', 60); words('bio', 300); if (patch.name === '') return fail('Write a name.');
    if (data.username !== undefined) {
      const v = text(data.username, 30).replace(/^@/, ''); if (!HANDLE.test(v)) return fail('Usernames are letters or numbers (dots and _ allowed inside).', 400);
      if (v.toLowerCase() !== String(face.username || '').toLowerCase() && (await handleTaken(db, v, id, page ? Number(page.id) : 0))) return fail('That username is taken.', 409);
      patch.username = v;
    }
    if (data.links !== undefined) {
      const list = (Array.isArray(data.links) ? data.links : []).map((l) => text(l, 200)).filter(Boolean).slice(0, 5);
      if (list.some((l) => !/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(l))) return fail('Check the links.', 400);
      set.links = list;
    }
    // Pictures go up as the official account's own, then show on this one.
    for (const k of ['avatar', 'cover']) if (data[k] !== undefined) {
      const p = text(data[k], 200);
      if (p && !new RegExp('^waves/' + me + '/[a-z0-9]+(-cover)?\\.(jpg|jpeg|png|webp|gif)$').test(p)) return fail('Send a photo.');
      const no = p ? await gifStop(env, p) : ''; if (no) return fail(no, 413);
      if (k === 'avatar') { patch.avatar_url = p ? '/media/' + await openCopy(createSupabaseStorage(env), p) : ''; old.push(p, page ? page.wave_avatar : person.avatar_url); }
      else { set.background_path = p || null; set.background_video = null; old.push(conf.background_path, conf.background_video); }
    }
    const what = [...Object.keys(patch), ...Object.keys(set)]; if (!what.length) return fail('Nothing to change.');
    // (Kept in the log as it was, before anything changes.)
    await db.rpc('app_full_note', { p_actor: me, p_kind: 'person', p_ref: id, p_account: id, p_act: 'edit', p_detail: { was: { ...Object.fromEntries(Object.keys(patch).map((k) => [k, face[k] ?? null])), ...Object.fromEntries(Object.keys(set).map((k) => [k, conf[k] ?? null])) } } });
    if (Object.keys(patch).length) {
      if (page) await db.update('app_artists', 'id=eq.' + Number(page.id), { ...wavesStart(page), ...Object.fromEntries(Object.entries(patch).map(([k, v]) => ['wave_' + (k === 'avatar_url' ? 'avatar' : k), v])) }, { returning: false });
      else await db.update('app_listeners', 'id=eq.' + id, patch, { returning: false });
    }
    if (Object.keys(set).length) await db.upsert('app_wave_settings', [{ account_id: id, ...set }], { onConflict: 'account_id', returning: false });
    if (old.length) ctx.waitUntil(dropPictures(db, env, old).catch(() => {}));
    ctx.waitUntil(bump());
    return reply({ ok: true });
  }
  if (method === 'POST') {
    const data = await body(request); const act = String(data.act || '');
    if (act === 'tie' || act === 'untie') {
      const main = act === 'tie' ? Number(data.main) || 0 : null; if (main === 0) return fail('Not found.', 404);
      const said = await db.rpc('app_full_affiliate', { p_actor: me, p_account: id, p_main: main });
      if (said !== 'ok' && said !== 'same') return fail(...(NO[said] || NO.no));
      return reply({ ok: true, full: await fullFor(db, me, id) });
    }
    if (act === 'company' || act === 'uncompany') {
      const said = await db.rpc('app_set_company', { p_account: id, p_on: act === 'company', p_by: '@LuKaWaves' });
      if (said !== 'ok' && said !== 'same') return fail(...(NO[said] || NO.no));
      ctx.waitUntil(bump());
      return reply({ ok: true, full: await fullFor(db, me, id) });
    }
    if (!PERSON_ACTS.includes(act)) return fail('Not allowed.', 403);
    // It doesn't come back: only when it was confirmed.
    if (act === 'delete' && data.sure !== true) return fail('Not allowed.', 400);
    const said = await db.rpc('app_full_person', { p_actor: me, p_target: id, p_act: act, p_reason: act === 'ban' ? REASONS[data.reason]?.[0] || '' : '' });
    if (said !== 'ok' && said !== 'same') return fail(...(NO[said] || NO.no));
    if (said === 'ok' && act === 'ban') ctx.waitUntil(shut(id));
    if (act === 'delete') { ctx.waitUntil(leaveFiles(db, id).catch((e) => console.error('leave files: ' + (e?.message || e)))); ctx.waitUntil(shut(id)); ctx.waitUntil(wipe(id, person.avatar_url)); }
    if (said === 'ok') ctx.waitUntil(bump());
    return reply({ ok: true, full: act === 'delete' ? null : await fullFor(db, me, id) });
  }
  return fail('Not found.', 404);
}
