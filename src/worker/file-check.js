// The watch on everything uploaded. Files the phone sends straight to storage are looked at the moment they're used
// (gateFiles), and every new or changed file is looked at again by itself within minutes (watchFiles): one that hides a
// page, a script or a program is deleted, what showed it comes down, and the owner hears.
import { noteSecurity, whoIsAsking } from './account-guard.js';
import { HEAD, TAIL, wrongWith } from './file-kinds.js';
import { ownersOf } from './labels.js';
import { createSupabaseStorage } from './supabase-db.js';
import { systemNote } from './system-notes.js';
import { settleWave } from './wave-gate.js';

/** The start and end of a stored file: { wrong } once read, { gone } when it isn't there, {} when it couldn't be read. */
export async function checkStored(env, path, ends = true) {
  try {
    const read = async (range) => { const r = await createSupabaseStorage(env).download(path, range); if (!r.ok) { const e = new Error('read'); e.status = r.status; await r.body?.cancel().catch(() => {}); throw e; } return r; };
    const first = await read('bytes=0-' + (HEAD - 1)); const head = await atMost(first, HEAD);
    const size = Number(String(first.headers.get('content-range') || '').split('/')[1]) || 0;
    const tail = ends && size > HEAD ? await atMost(await read('bytes=-' + TAIL), TAIL) : new Uint8Array(0);
    return { wrong: wrongWith(path, head, tail) };
  } catch (e) { if (e?.status === 416) return { wrong: '' }; /* Nothing in it: there's no beginning to ask for. */ return [400, 404].includes(e?.status) ? { gone: true } : {}; }
}
/** No more than this much of it, even if the whole file is sent back. */
async function atMost(response, most) {
  const reader = response.body?.getReader(); const out = new Uint8Array(most); let n = 0;
  while (reader && n < most) { const { done, value } = await reader.read(); if (done) break; const part = value.subarray(0, most - n); out.set(part, n); n += part.length; }
  reader?.cancel().catch(() => {});
  return out.subarray(0, n);
}

const DAY = 864e5;
const caughtToday = async (db, account) => ((await db.select('app_security_log', 'select=id&kind=eq.bad-file&account_id=eq.' + Number(account) + '&created_at=gt.' + encodeURIComponent(new Date(Date.now() - DAY).toISOString()) + '&limit=5').catch(() => [])) || []).length;
/** Written down, and the owners hear of it (once a day for each account). */
export async function noteBadFile(db, { account = null, who = {} }) {
  const before = account ? await caughtToday(db, account) : 0;
  await noteSecurity(db, 'bad-file', { account, who });
  if (before) return;
  const person = account ? ((await db.select('app_listeners', 'select=username,name&id=eq.' + Number(account) + '&limit=1').catch(() => [])) || [])[0] : null;
  for (const owner of await ownersOf(db)) await systemNote(db, owner, 'text', { title: 'LuKa Studio', body: 'الحماية منعت ملف مرفوع مو مثل ما يقول عن نفسه' + (person ? '، من @' + (person.username || person.name) : '') + '. انحذف وما انعرض.' }).catch(() => {});
}

const SLOT = /^\/api\/app\/(w\/(comment-)?upload|s\/message-upload)$/;
/** Before anything the phone sent to storage is used: every file of theirs named in the request is looked at. */
export async function gateFiles({ path, method, request, env, db, listenerFrom, fail }) {
  if (!['POST', 'PATCH', 'PUT'].includes(method) || !/^\/api\/app\/[ws]\//.test(path) || !/json/i.test(request.headers.get('content-type') || 'json')) return null;
  const slot = SLOT.test(path); let words = '';
  if (!slot) { words = await request.clone().text().catch(() => ''); if (!/"(waves|dm)\/\d+\//.test(words)) return null; }
  const me = Number((await listenerFrom(request, db))?.id); if (!me) return null;
  // Several bad files in a day: no more of theirs until tomorrow.
  if (slot) return await caughtToday(db, me) >= 5 ? fail('Uploads are paused for a day: several of your files weren’t safe.', 403) : null;
  let parts = 0; try { parts = Number(JSON.parse(words).parts) || 0; } catch { return null; }
  const mine = [...new Set([...words.matchAll(/"((?:waves|dm)\/(\d+)\/[A-Za-z0-9-]+\.[a-z0-9]+)"/g)].filter((m) => Number(m[2]) === me).map((m) => m[1]))].slice(0, 45);
  const seen = await Promise.all(mine.map(async (p) => {
    const one = await checkStored(env, p);
    // Sent in pieces: its beginning is in the first.
    return one.gone && parts > 1 ? { at: p + '.part0', ...await checkStored(env, p + '.part0', false) } : { at: p, ...one };
  }));
  const bad = seen.filter((x) => x.wrong).map((x) => x.at); if (!bad.length) return null;
  await createSupabaseStorage(env).removeMany(bad).catch(() => {});
  await noteBadFile(db, { account: me, who: await whoIsAsking(request) });
  return fail('This file isn’t what it says it is, so it wasn’t used.', 415);
}

const MARK = 'files_checked';
// Files from before the watch began are only reported: nothing old is deleted by itself.
const BEGAN = Date.parse('2026-12-24T20:00:00Z');
/** Its own round (wrangler.toml says the same). */
export const WATCH = '2-59/5 * * * *';
/** Every few minutes: files that came or changed since the last look, oldest first. */
export async function watchFiles(db, env, most = 16) {
  const from = ((await db.select('app_private', 'select=value&key=eq.' + MARK + '&limit=1').catch(() => null)) || [])[0]?.value || null;
  const rows = (await db.rpc('app_new_files', { p_after: from, p_limit: most }).catch(() => null)) || [];
  let last = from; let caught = 0; let kept = from;
  const keep = async () => { if (last && last !== kept) { await db.upsert('app_private', [{ key: MARK, value: String(last), updated_at: new Date().toISOString() }], { onConflict: 'key', returning: false }); kept = last; } };
  for (const f of rows) {
    const seen = await checkStored(env, f.name, false);
    if (seen.wrong === undefined && !seen.gone) break; // couldn't be read: looked at again next time
    if (seen.wrong) { if (Date.parse(String(f.at).replace(' ', 'T').replace(/\+00$/, 'Z')) < BEGAN) await oldOne(db, f.name); else await takeDown(db, env, f.name); caught += 1; }
    last = f.at;
    // A bad one takes many calls: how far it got is kept at once, and the rest wait for the next round.
    if (seen.wrong) { await keep(); if (caught >= 2) break; }
  }
  await keep();
  return { looked: rows.length, caught };
}
const oldOne = async (db, path) => { for (const owner of await ownersOf(db)) await systemNote(db, owner, 'text', { title: 'LuKa Studio', body: 'الحماية شكّت بملف قديم وما حذفته: ' + path }).catch(() => {}); };
/** The file goes, and what showed it comes down. */
async function takeDown(db, env, path) {
  await createSupabaseStorage(env).removeMany([path]);
  const named = encodeURIComponent(path.replace(/\.part\d+$/, ''));
  const account = Number((path.match(/^(?:waves|dm)\/(\d+)\//) || path.match(/^listeners\/(\d+)-/) || [])[1]) || null;
  for (const w of (await db.update('app_waves', 'video_path=eq.' + named, { check_file: 'bad' }).catch(() => [])) || []) await settleWave(db, w.id, env).catch(() => {});
  await db.update('app_stories', 'media_path=eq.' + named, { status: 'removed' }, { returning: false }).catch(() => {});
  await db.update('app_tracks', 'media_url=eq.' + encodeURIComponent('/media/' + path), { media_url: '', file_state: 'failed', file_note: 'broken' }, { returning: false }).catch(() => {});
  await noteBadFile(db, { account });
}

/** LuKa Studio › System health: what the protection stopped in the last week, and the latest of it. */
export async function protectionReport(db) {
  const week = encodeURIComponent(new Date(Date.now() - 7 * DAY).toISOString());
  const [log, mark] = await Promise.all([
    db.select('app_security_log', 'select=kind,account_id,place,created_at&kind=in.(bad-file,wrong-password,wrong-code,locked)&created_at=gt.' + week + '&order=created_at.desc&limit=1000').then((r) => r || []),
    db.select('app_private', 'select=value,updated_at&key=eq.' + MARK + '&limit=1').then((r) => r?.[0] || null).catch(() => null),
  ]);
  const ids = [...new Set(log.slice(0, 30).map((r) => Number(r.account_id)).filter(Boolean))];
  const names = new Map((ids.length ? await db.select('app_listeners', 'select=id,username,name&id=in.(' + ids.join(',') + ')').catch(() => []) || [] : []).map((p) => [Number(p.id), p.username || p.name]));
  const count = (...kinds) => log.filter((r) => kinds.includes(r.kind)).length;
  return { files: count('bad-file'), tries: count('wrong-password', 'wrong-code'), locked: count('locked'), checkedTo: mark?.value || null,
    latest: log.slice(0, 30).map((r) => ({ kind: r.kind, who: names.get(Number(r.account_id)) || '', place: r.place || '', at: r.created_at })) };
}
