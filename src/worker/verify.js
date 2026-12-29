// Asking to be verified (/api/app/verify). The picture of someone's ID is the most private thing kept here: it waits in the
// closed room under a name no link opens, only the owner sees it (verify-admin.js), and it's deleted the moment there's a
// decision, when it's taken back, when the account goes, or after two weeks. Nothing read from it is ever kept.
import { badge } from './badge.js';
import { blockBetween, pausedOnes } from './blocks.js';
import { labelsOf, ownersOf } from './labels.js';
import { noMail } from './outside.js';
import { phoneOpen, phoneReady } from './phone.js';
import { plainPhoto } from './plain-photo.js';
import { consumeRateLimit } from './rate-limit.js';
import { createSupabaseStorage } from './supabase-db.js';
import { systemNote } from './system-notes.js';
import { cleanLinks } from '../../app/src/lib/verifyLinks.ts';

export const ID_KINDS = ['national', 'residence', 'passport', 'licence'];
/** Why not, what has to be sent again (nothing: they wait), and for how many days. */
export const REASONS = { id: { fix: ['id'], days: 0 }, links: { fix: ['links'], days: 0 }, young: { fix: [], days: 30 }, unknown: { fix: [], days: 30 }, own: { fix: ['id'], days: 30 }, late: { fix: ['id'], days: 0 } };
const OPEN_KEY = 'app_verify_open';
const MOST = 6 * 1024 * 1024;
const one = (rows) => (rows || [])[0] || null;

/** Whether everyone has the page (LuKa Studio › Verification). Until then only the owner's accounts do. */
export const verifyOpen = async (db) => one(await db.select('settings', 'select=value&key=eq.' + OPEN_KEY + '&limit=1').catch(() => []))?.value === '1';
export const setVerifyOpen = (db, on) => db.upsert('settings', [{ key: OPEN_KEY, value: on ? '1' : '0' }], { onConflict: 'key', returning: false });

export const noteVerify = (db, account, request, act, by = '', reason = null) => db.insert('app_verify_log', { account_id: Number(account), request_id: request ? Number(request) : null, act, by_who: by, reason }, { returning: false });

/** Deletes the pictures that are to go. One that couldn't be stays on the list, and is tried again within minutes. */
export async function dropIdPhotos(db, storage) {
  const due = ((await db.rpc('app_verify_files_due')) || []).map((r) => (typeof r === 'string' ? r : r?.app_verify_files_due)).filter((p) => /^verify\//.test(p || ''));
  for (const path of due) try { await storage.remove(path); await db.remove('app_verify_files', 'path=eq.' + encodeURIComponent(path), { returning: false }); } catch (e) { console.error('id photo not deleted yet: ' + String(e?.status || 'failed')); }
  return due.length;
}
/** One request's picture, at once: let go of first, so the list has it even if the deleting fails. */
export async function dropIdPhoto(db, storage, row) {
  if (!row?.id_path) return;
  await db.update('app_verify_requests', 'id=eq.' + Number(row.id), { id_path: null }, { returning: false });
  await db.upsert('app_verify_files', [{ path: row.id_path, gone_at: new Date().toISOString() }], { onConflict: 'path', returning: false });
  await storage.remove(row.id_path);
  await db.remove('app_verify_files', 'path=eq.' + encodeURIComponent(row.id_path), { returning: false });
}

/** Every five minutes: two weeks with no decision, pictures to delete, and who asked to be told that they can ask again. */
export async function verifyClock(db, storage, now = Date.now()) {
  const old = (await db.select('app_verify_requests', 'select=id,account_id,id_path&status=eq.open&kind=eq.ask&created_at=lt.' + encodeURIComponent(new Date(now - 14 * 864e5).toISOString()) + '&limit=20')) || [];
  for (const r of old) {
    const mine = await db.update('app_verify_requests', 'id=eq.' + Number(r.id) + '&status=eq.open', { status: 'no', reason: 'late', fix: REASONS.late.fix, again_at: null, decided_at: new Date(now).toISOString() });
    if (!mine?.length) continue;
    await dropIdPhoto(db, storage, r).catch(() => {});
    await noteVerify(db, r.account_id, r.id, 'late');
    await systemNote(db, r.account_id, 'verifyNo', { why: 'late' }, { link: '/verify' });
  }
  await dropIdPhotos(db, storage);
  const at = new Date(now).toISOString();
  for (const r of (await db.select('app_verify_requests', 'select=id,account_id&remind=is.true&reminded_at=is.null&again_at=lte.' + encodeURIComponent(at) + '&limit=50')) || []) {
    const mine = await db.update('app_verify_requests', 'id=eq.' + Number(r.id) + '&reminded_at=is.null', { reminded_at: at });
    // Only while it's still the last word: not when they've asked again, or were verified another way.
    const last = one(await db.select('app_verify_requests', 'select=id&account_id=eq.' + Number(r.account_id) + '&kind=eq.ask&order=id.desc&limit=1'));
    if (mine?.length && Number(last?.id) === Number(r.id) && !(await markedOnes(db, r.account_id))) await systemNote(db, r.account_id, 'verifyAgain', {}, { link: '/verify' });
  }
}

const pageOf = async (db, id) => one(await db.select('app_artists', 'select=id,verified,owner,verified_at&account_id=eq.' + Number(id) + '&listener_page=eq.0&order=id.asc&limit=1'));
async function markedOnes(db, id) {
  const [p, page] = await Promise.all([db.select('app_listeners', 'select=verified&id=eq.' + Number(id) + '&limit=1').then(one), pageOf(db, id)]);
  return Boolean(badge(page || p) || badge(p));
}
/** What stands behind an account's mark: what it is, since when, and where else it is. The day has been written down only since late
 *  December 2026: for one from before it's looked for in Studio's own log, and else only its month is said (they're all from that one). */
async function aboutMark(db, id, p, page) {
  let at = (page && Number(page.verified) ? page.verified_at : p.verified_at) || null;
  const [labels, asked, gave] = await Promise.all([labelsOf(db, id), db.select('app_verify_requests', 'select=links&account_id=eq.' + Number(id) + '&kind=eq.ask&status=eq.yes&order=id.desc&limit=1').then(one),
    at ? null : db.select('studio_activity', 'select=created_at&entity=eq.' + encodeURIComponent('app account') + '&entity_id=eq.' + Number(id) + '&action=eq.gave&detail=like.' + encodeURIComponent('*Blue badge') + '&order=id.desc&limit=1').then(one).catch(() => null)]);
  if (!at && gave?.created_at) { const t = Date.parse(String(gave.created_at).replace(' ', 'T').replace(/(\d\d:\d\d(?::\d\d(?:\.\d+)?)?)$/, '$1Z')); if (t) at = new Date(t).toISOString(); }
  return { kind: labels[0] === 'official' ? 'official' : labels[0] === 'company' ? 'company' : page || labels[0] === 'artist' ? 'artist' : 'person', at, ...(at ? {} : { month: '2026-12-15T00:00:00Z' }), accounts: Object.keys(asked?.links || {}) };
}
const lastOf = async (db, id) => one(await db.select('app_verify_requests', 'select=*&account_id=eq.' + Number(id) + '&kind=eq.ask&order=id.desc&limit=1'));
/** What its own person sees of a request: never the picture, nor where it is. */
const shown = (r) => (!r || r.status === 'withdrawn' ? null : { status: r.status, sentAt: r.created_at, links: r.links || {}, idKind: r.id_kind || '', ageOk: Boolean(r.age_ok), decidedAt: r.decided_at || null,
  ...(r.status === 'no' ? { reason: r.reason || 'own', words: r.words || '', fix: r.fix || [], againAt: r.again_at && Date.parse(r.again_at) > Date.now() ? r.again_at : null, remind: Boolean(r.remind) } : {}) });
const shortMail = (v) => (noMail(v) ? '' : String(v).replace(/^(.)[^@]*(@.*)$/, '$1••••$2'));
const shortPhone = (v) => (v ? '+' + String(v).slice(0, 3) + ' •• ••• ••' + String(v).slice(-2) : '');

export async function handleVerify({ path, method, request, db, env, me, listener, reply, fail, later }) {
  if (!/^\/api\/app\/verify(\/|$)/.test(path)) return null;
  const storage = createSupabaseStorage(env);
  const tooFast = () => consumeRateLimit(request, 'app-verify', 30, 60 * 60);

  // The panel behind anyone's mark: what they are, since when, and where else. Never a real name or a birthday.
  const owner = me ? (await ownersOf(db)).includes(Number(me)) : false;
  const can = owner || await verifyOpen(db);
  const of = path.match(/^\/api\/app\/verify\/of\/(\d+)$/);
  if (of && method === 'GET') {
    if (!can) return fail('Not found.', 404);
    const id = Number(of[1]);
    const [p, page, hid, paused] = await Promise.all([db.select('app_listeners', 'select=id,verified,verified_at,locked&id=eq.' + id + '&limit=1').then(one), pageOf(db, id), blockBetween(db, me, id), pausedOnes(db, me)]);
    if (!p || hid || p.locked || paused.has(id) || !(badge(page) || badge(p))) return fail('Not found.', 404);
    return reply(await aboutMark(db, id, p, page));
  }

  if (!me) return fail('Sign in first.', 401);
  if (path === '/api/app/verify' && method === 'GET') {
    // Verified already: their own page about it, open to them whether asking is open to everyone or not.
    const [p, page] = await Promise.all([db.select('app_listeners', 'select=id,verified,verified_at&id=eq.' + Number(me) + '&limit=1').then(one), pageOf(db, me)]);
    const marked = Boolean(badge(page || p) || badge(p)); const mark = marked && p ? await aboutMark(db, me, p, page) : null;
    if (!can) return reply({ can: false, ...(mark ? { marked, mark } : {}) });
    const last = await lastOf(db, me);
    // A number shows once signing in with one is open to everyone (the owner's accounts see it before).
    const phoneOn = phoneOpen(env) || (owner && phoneReady(env));
    const phone = phoneOn ? one(await db.select('app_sign_ins', 'select=sub&listener_id=eq.' + Number(me) + '&way=eq.phone&limit=1'))?.sub : '';
    return reply({ can: true, marked, ...(mark ? { mark } : {}), again: owner, email: shortMail(listener.email), phoneOn, phone: shortPhone(phone), asked: last?.status === 'yes' && !marked ? null : shown(last) });
  }
  if (!can) return fail('Not found.', 404);
  if (method !== 'POST') return null;

  if (path === '/api/app/verify') {
    if (await tooFast()) return fail('Too many tries. Wait a little and try again.', 429);
    if (noMail(listener.email)) return fail('Add an email first.', 409);
    const last = await lastOf(db, me);
    if (last?.status === 'open') return fail('Your request is already in.', 409);
    if (!owner && await markedOnes(db, me)) return fail('Your account is verified already.', 409);
    if (last?.status === 'no' && last.again_at && Date.parse(last.again_at) > Date.now()) return fail('You can’t apply again yet.', 403);
    let said = {}; try { said = JSON.parse(decodeURIComponent(request.headers.get('x-verify') || '')) || {}; } catch { said = {}; }
    const { links, wrong } = cleanLinks(said.links);
    if (wrong.length) return fail('That link isn’t from the right site.');
    if (!Object.keys(links).length) return fail('Add at least one account.');
    // Their age was confirmed the last time, and only the links were wrong: no picture is asked for again.
    const known = last?.status === 'no' && last.age_ok && !(last.fix || []).includes('id') && (last.fix || []).length > 0;
    const sent = known ? null : new Uint8Array(await request.arrayBuffer());
    if (sent && !sent.length) return fail('Take a photo of your ID.');
    if (sent && sent.length > MOST) return fail('The photo is too big.', 413);
    // Where and when it was taken, and with what phone, is cut out before it's kept.
    const photo = sent ? plainPhoto(sent) : null;
    if (sent && !photo) return fail('Send a photo.', 415);
    if (!known && !ID_KINDS.includes(said.id)) return fail('Choose your ID.');
    const id_path = photo ? 'verify/' + crypto.randomUUID() + '.jpg' : null;
    if (photo) { await db.insert('app_verify_files', { path: id_path }, { returning: false }); }
    try {
      if (photo) await storage.upload(id_path, photo, { contentType: 'image/jpeg' });
      const row = one(await db.insert('app_verify_requests', { account_id: Number(me), kind: 'ask', status: 'open', links, id_kind: known ? last.id_kind : said.id, id_path, age_ok: known }));
      await noteVerify(db, me, row.id, 'sent').catch(() => {});
      return reply({ asked: shown(row) });
    } catch (e) {
      // Not sent: its picture isn't kept either.
      if (photo) { await storage.remove(id_path).then(() => db.remove('app_verify_files', 'path=eq.' + encodeURIComponent(id_path), { returning: false })).catch(() => {}); }
      if (e?.badFile) return fail('Send a photo.', 415);
      if (e?.status === 409 || /duplicate/i.test(e?.message || '')) return fail('Your request is already in.', 409);
      throw e;
    }
  }
  if (path === '/api/app/verify/withdraw') {
    const row = one(await db.select('app_verify_requests', 'select=id,id_path&account_id=eq.' + Number(me) + '&kind=eq.ask&status=eq.open&limit=1'));
    if (!row || !(await db.update('app_verify_requests', 'id=eq.' + Number(row.id) + '&status=eq.open', { status: 'withdrawn', decided_at: new Date().toISOString() }))?.length) return fail('Not found.', 404);
    await dropIdPhoto(db, storage, row).catch((e) => console.error('id photo not deleted yet: ' + String(e?.status || 'failed')));
    later(noteVerify(db, me, row.id, 'withdrawn'));
    return reply({ ok: true });
  }
  if (path === '/api/app/verify/remind') {
    const last = await lastOf(db, me);
    if (last?.status !== 'no' || !last.again_at || Date.parse(last.again_at) <= Date.now()) return fail('Not found.', 404);
    await db.update('app_verify_requests', 'id=eq.' + Number(last.id), { remind: true }, { returning: false });
    return reply({ ok: true });
  }
  return null;
}
