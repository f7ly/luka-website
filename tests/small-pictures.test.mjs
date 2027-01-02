// A wave's picture in a grid is its small copy: made once, kept beside it in the closed room, opened by the same mark, deleted with it.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { stripTypeScriptTypes } from 'node:module'; import { setup } from './helpers.mjs';
import worker from '../src/worker/index.js'; import { fileLink, useFileKey } from '../src/worker/closed-files.js'; import { createSupabaseStorage } from '../src/worker/supabase-db.js'; import { smallOf } from '../src/worker/small-pictures.js';
import { newPhone, openApp, until } from './app-lib.mjs';
const source = readFileSync(new URL('../app/src/lib/coverSize.ts', import.meta.url), 'utf8').replace(/^import .*react.*$/m, 'const useSyncExternalStore = (_, get) => get();');
const { smallPicture, smallFace } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source)));
const SECRET = 'x'.repeat(40); const FULL = { ADMIN_PASSWORD: 'a-long-owner-password', SESSION_SECRET: SECRET, ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
const jpeg = (n, size) => { const b = new Uint8Array(size).fill(n); b.set([255, 216, 255, 224]); b.set([255, 217], size - 2); return b; };

/** A storage with these files, and a maker of small copies that counts. */
function rooms(files, { broken = false } = {}) {
  const s = setup(); const had = globalThis.caches; const real = globalThis.fetch; const kept = new Map(Object.entries(files)); const removed = []; const edge = new Map(); const made = []; const waits = [];
  globalThis.caches = { default: { match: async (r) => edge.get(r.url)?.clone(), put: async (r, x) => { edge.set(r.url, x); } } };
  globalThis.fetch = async (u, o) => {
    const at = String(u.url || u).split('/storage/v1/object/')[1]; if (!at) return real(u, o);
    const method = o?.method || 'GET';
    if (method === 'DELETE') { const names = JSON.parse(o.body).prefixes; removed.push([at, names]); return Response.json(names.filter((n) => at === 'luka-private' && kept.delete(n)).map((name) => ({ name }))); }
    const [room, ...rest] = at.split('/'); const key = decodeURIComponent(rest.join('/'));
    if (method === 'POST') { kept.set(key, new Uint8Array(await new Response(o.body).arrayBuffer())); return Response.json({}); }
    return room === 'luka-private' && kept.has(key) ? new Response(kept.get(key), { headers: { 'content-type': 'image/jpeg' } }) : Response.json({}, { status: 404 });
  };
  const IMAGES = { input: (body) => { const step = { transform: (t) => { made.push(t); return step; }, output: async () => { await new Response(body).arrayBuffer(); if (broken) throw new Error('9422'); return { response: () => new Response(jpeg(9, 50)) }; } }; return step; } };
  const env = { ...s.env, ...FULL, IMAGES }; useFileKey(FULL);
  const get = async (at) => { const r = await worker.fetch(new Request('https://app.lukahere.com' + at), env, { waitUntil: (p) => waits.push(p) }); const size = (await r.clone().arrayBuffer()).byteLength; await Promise.all(waits); return { status: r.status, size, headers: r.headers }; };
  return { s, env, kept, removed, edge, made, get, done: () => { globalThis.caches = had; globalThis.fetch = real; s.done(); } };
}
const PIC = 'waves/6/abc-cover.jpg';

test('the small copy is made once, kept beside the picture, and needs the picture’s mark', async () => {
  const r = rooms({ [PIC]: jpeg(1, 900) });
  try {
    const link = fileLink(PIC); const first = await r.get(link + '&s=1');
    assert.deepEqual([first.status, first.size], [200, 50]); assert.match(first.headers.get('cache-control'), /^private/); assert.equal(first.headers.get('content-type'), 'image/jpeg');
    assert.ok(r.kept.has(smallOf(PIC))); assert.equal(r.kept.get(PIC).length, 900);
    await r.get(link + '&s=1'); r.edge.clear(); assert.equal((await r.get(link + '&s=1')).size, 50); assert.equal(r.made.length, 1);
    assert.equal((await r.get(link)).size, 900, 'the picture itself is as it was');
    for (const bad of ['?s=1', '?k=1.2&s=1']) assert.equal((await r.get('/media/' + PIC + bad)).status, 404); assert.equal((await r.get('/media/' + smallOf(PIC))).status, 404);
  } finally { r.done(); }
});
test('when it can’t be made, the picture itself is shown', async () => {
  const r = rooms({ [PIC]: jpeg(1, 900) }, { broken: true });
  try { assert.equal((await r.get(fileLink(PIC) + '&s=1')).size, 900); delete r.env.IMAGES; assert.equal((await r.get(fileLink(PIC) + '&s=1')).size, 900); assert.equal((await r.get(fileLink('waves/6/none.jpg') + '&s=1')).status, 404); } finally { r.done(); }
});
test('it is deleted with its picture, and only pictures of waves have one', async () => {
  const r = rooms({ [PIC]: jpeg(1, 9), [smallOf(PIC)]: jpeg(1, 9) });
  try { await createSupabaseStorage(r.env).removeMany([PIC, 'waves/6/v.mp4']); assert.equal(r.kept.size, 0); } finally { r.done(); }
  for (const p of ['waves/6/v.mp4', 'waves/6/a.gif', 'dm/1/a.jpg', 'verify/1/a.jpg', 'covers/a.jpg', smallOf(PIC)]) assert.equal(smallOf(p), '', p);
});
test('the app asks for it in small places, and keeps it under one name while the link changes', () => {
  const at = (k) => 'https://app.lukahere.com/media/' + PIC + '?k=' + k;
  assert.deepEqual(smallPicture(at('a.1')), { uri: at('a.1') + '&s=1', cacheKey: smallPicture(at('b.2')).cacheKey });
  for (const u of ['file:///x/waves/a.jpg', 'https://x.test/media/waves/1/a.gif?k=a.1', 'https://i.ytimg.com/vi/x/hqdefault.jpg']) assert.deepEqual(smallPicture(u), { uri: u }); assert.deepEqual(smallPicture(''), { uri: undefined });
  const face = 'https://yt3.ggpht.com/abc=s800-c-k-c0x00ffffff-no-rj'; assert.equal(smallFace(face, 40), face.replace('s800', 's240')); assert.equal(smallFace(face, 200), face); assert.equal(smallFace('https://x/y=s800-c', 40), 'https://x/y=s800-c');
});
test('a voice recorded over a wave is kept until it’s up, like its video', async () => {
  const p = newPhone(); for (const f of ['a.mp4', 'v.m4a']) p.files.add('file:///cache/' + f);
  const app = await openApp(p); const U = await app.lib('waveUpload'); app.as(1);
  p.answer = async () => { throw Object.assign(new Error('down'), { status: 500 }); }; U.pace.stuck = 40;
  U.startUpload({ draft: { id: 'a', media: [{ uri: 'file:///cache/a.mp4', type: 'video', width: 1, height: 1, duration: 3 }], title: '', caption: 'a', savedAt: '' }, cover: '', token: 't', list: '', ext: 'mp4', main: { uri: 'file:///cache/a.mp4', type: 'video/mp4' }, extra: [], poster: null, body: { caption: 'a', edits: { voice: { uri: 'file:///cache/v.m4a', from: 0, seconds: 2 } } } });
  await until(() => U.useUpload()?.state === 'failed', 'failed'); p.files.delete('file:///cache/v.m4a');
  const again = await openApp(p); const V = await again.lib('waveUpload'); again.as(1); await V.wakeUpload('t');
  const slot = { url: 'https://up/v', path: 'waves/1/a.mp4' }; let sent;
  p.answer = async (path, o) => { if (path === '/api/app/w/waves') { sent = o?.body; return { wave: { id: 7, kind: 'video', video: 'v', poster: 'p' } }; } return path === '/api/app/w/upload' ? { video: slot, poster: slot } : { url: 'https://up/voice', path: 'waves/1/voice.m4a' }; };
  V.retryUpload(); await until(() => V.useUpload()?.state === 'done', 'up');
  assert.ok([...p.files].some((f) => /wave-keep\/a-voice\.m4a$/.test(f)) || p.sent.some((x) => /a-voice/.test(JSON.stringify(x)))); assert.ok(p.asked.some((x) => x.body?.edits?.voice?.path === 'waves/1/voice.m4a'), String(sent));
});
test('pictures from before get theirs a few at a time; a wave with no cover is given one', async () => {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'small' }; const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = enc({ alg: 'RS256', kid: 'small' }) + '.' + enc({ iss: 'https://token.actions.githubusercontent.com', aud: 'lukahere.com', repository: 'f7ly/luka-website', ref: 'refs/heads/main', event_name: 'schedule', exp: Date.now() / 1000 + 600 });
  const token = head + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(head))).toString('base64url');
  const names = [1, 2, 3, 4, 5, 6].map((n) => 'waves/1/p' + n + '.jpg'); const r = rooms(Object.fromEntries(names.map((n) => [n, jpeg(1, 99)]))); r.s.env.IMAGES = r.env.IMAGES;
  const files = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u.url || u).endsWith('/.well-known/jwks') ? Response.json({ keys: [jwk] }) : /object\/(sign|upload\/sign)\//.test(String(u.url || u)) ? Response.json({ url: '/put', signedURL: '/get' }) : files(u, o));
  try {
    r.s.db.seed('app_waves', [...names.slice(0, 5).map((p, i) => ({ id: i + 1, kind: 'photo', status: 'live', video_path: p, poster_path: null })), { id: 9, kind: 'video', status: 'live', video_path: 'waves/1/film.mp4', poster_path: null, fronted: true }]);
    r.s.db.seed('app_stories', [{ id: 1, kind: 'photo', status: 'live', media_path: names[5], poster_path: null, created_at: new Date().toISOString() }]);
    const go = async (from, t = token) => r.s.call('POST', '/api/app/covers/waves', { token: t, body: { from } });
    assert.equal((await go(0, 'no')).status, 403); const a = (await go(0)).data; assert.deepEqual([a.all, a.made, a.had, a.failed, a.next], [6, 5, 0, 0, 5]);
    const b = (await go(5)).data; assert.deepEqual([b.made, b.next], [1, null]); assert.equal((await go(0)).data.had, 5); for (const n of names) assert.ok(r.kept.has(smallOf(n)));
    const jobs = (await r.s.call('GET', '/api/app/bigvideo/pending', { token })).data.jobs.filter((j) => j.kind === 'cover'); assert.deepEqual(jobs.map((j) => [j.of, j.id, j.out.path]), [['wave', 9, 'waves/1/film-cover.jpg']]);
    await r.s.call('POST', '/api/app/bigvideo/done', { token, body: { kind: 'cover', of: 'wave', id: 9, ok: true, path: 'waves/1/film-cover.jpg' } }); assert.equal(r.s.db.rows('app_waves').find((w) => w.id === 9).poster_path, 'waves/1/film-cover.jpg');
  } finally { globalThis.fetch = files; r.done(); }
});
