// Asking to be verified: who may, what's kept, and above all that a picture of someone's ID reaches nobody and is deleted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { setup } from './helpers.mjs';
import { fileLink, mayOpen, roomOf, useFileKey } from '../src/worker/closed-files.js';
import { byName } from '../src/worker/find-names.js';
import { plainPhoto } from '../src/worker/plain-photo.js';
import { createSupabase, createSupabaseStorage } from '../src/worker/supabase-db.js';
import { verifyClock } from '../src/worker/verify.js';
import { closeNames, handleVerifyAdmin, SITE_CHECKS } from '../src/worker/verify-admin.js';
import { blackAt, greyOf, readable } from '../app/src/lib/photoLook.ts';
import { cleanLinks, linkOn } from '../app/src/lib/verifyLinks.ts';

const seg = (kind, ...data) => [0xff, kind, (data.length + 2) >> 8, (data.length + 2) & 255, ...data];
const text = (t) => [...Buffer.from(t, 'latin1')];
/** A small JPEG with where it was taken written in it, and something after its end. */
const PHOTO = new Uint8Array([0xff, 0xd8, ...seg(0xe0, ...text('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0), ...seg(0xe1, ...text('Exif\0\0GPS 24.7136N')), ...seg(0xfe, ...text('my phone')), ...seg(0xc0, 8, 0, 10, 0, 10, 1, 1, 0x11, 0), ...seg(0xda, 1, 1, 0, 0, 63, 0), 1, 2, 0xff, 0, 0xff, 0xd0, 7, 0xff, 0xd9, ...text('GPS again')]);
const LINKS = { youtube: 'https://www.youtube.com/@luka?si=x', tiktok: 'tiktok.com/@lukawaves' };
const KEY = 'k'.repeat(40);

const run = (name, fn) => test(name, async () => {
  const s = setup(); s.env.SESSION_SECRET = KEY; useFileKey(s.env);
  const at = (q) => s.db.rows('app_verify_files').filter((f) => f.gone_at || Date.parse(f.made_at || f.created_at) < Date.now() - 14 * 864e5).map((f) => f.path);
  s.db.rpcs.set('app_verify_files_due', at);
  s.db.rpcs.set('app_power_do', ({ p_target, p_act }) => { const p = s.db.rows('app_listeners').find((l) => l.id === p_target); if (p.verified > 1) return 'mark'; p.verified = p_act === 'verify' ? 1 : 0; return 'ok'; });
  s.db.rpcs.set('app_verify_take', ({ p_account }) => { const p = s.db.rows('app_listeners').find((l) => l.id === p_account); if (!p) return 'gone'; if (p.owner_account || p.verified === 4) return 'mark'; p.verified = 0; return 'ok'; });
  s.open = () => s.db.seed('settings', [{ key: 'app_verify_open', value: '1' }]);
  s.send = (token, said = {}, raw = PHOTO) => s.call('POST', '/api/app/verify', { token, raw, headers: { 'content-type': 'image/jpeg', 'x-verify': encodeURIComponent(JSON.stringify({ links: LINKS, id: 'national', ...said })) } });
  s.admin = async (method, rest, body, role = 'owner') => {
    const jobs = []; const url = 'https://lukahere.com/api/admin/verify' + rest;
    const r = await handleVerifyAdmin({ path: new URL(url).pathname, method, request: new Request(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), env: s.env, db: createSupabase(s.env), role, json: (d, status = 200) => Response.json(d, { status }), later: (j) => jobs.push(j), bump: async () => {} });
    await Promise.all(jobs); return r;
  };
  s.deleted = () => s.db.files.filter(([k]) => k === 'delete').flatMap(([, f]) => (f.room === 'luka-private' ? f.prefixes : []));
  s.asked = () => s.db.rows('app_verify_requests');
  try { await fn(s); } finally { s.done(); }
});

test('links: one way however they were typed, and only from the right site', () => {
  assert.equal(linkOn('youtube', ' https://m.youtube.com/@LuKa/videos?x=1 '), 'youtube.com/@LuKa'); assert.equal(linkOn('youtube', 'youtube.com/@%D9%84%D9%88%D9%83%D8%A7'), 'youtube.com/@لوكا');
  assert.equal(linkOn('tiktok', 'www.tiktok.com/@luka.waves/'), 'tiktok.com/@luka.waves'); assert.equal(linkOn('instagram', 'instagram.com/luka_/'), 'instagram.com/luka_');
  assert.equal(linkOn('spotify', 'https://open.spotify.com/intl-ar/artist/3TVXtAsR1Inumwj472S9r4?si=1'), 'open.spotify.com/artist/3TVXtAsR1Inumwj472S9r4');
  for (const [site, bad] of [['youtube', 'youtube.com.evil.com/@luka'], ['youtube', 'https://evil.com/youtube.com/@luka'], ['youtube', 'youtube.com/watch?v=1'], ['tiktok', 'youtube.com/@luka'], ['tiktok', 'javascript:alert(1)//tiktok.com/@a'], ['instagram', 'instagram.com/p/abc'], ['spotify', 'open.spotify.com/track/1'], ['youtube', 'youtube.com/@<b>']]) assert.equal(linkOn(site, bad), '', bad);
  assert.deepEqual(cleanLinks({ youtube: 'youtube.com/@a', tiktok: 'x.com/a', other: 'x' }), { links: { youtube: 'youtube.com/@a' }, wrong: ['tiktok'] });
});

test('photo: where and with what it was taken is cut out, and the picture itself stays', () => {
  const out = plainPhoto(PHOTO); const said = Buffer.from(out).toString('latin1');
  assert.doesNotMatch(said, /Exif|GPS|my phone/); assert.match(said, /JFIF/); assert.deepEqual([...out.slice(-9)], [1, 2, 0xff, 0, 0xff, 0xd0, 7, 0xff, 0xd9]);
  for (const bad of [new Uint8Array(0), PHOTO.slice(0, 60), new Uint8Array([0x89, 0x50, 0x4e, 0x47]), PHOTO.slice(1)]) assert.equal(plainPhoto(bad), null);
});

run('closed to everyone but the owner until it’s opened', async (s) => {
  const a = await s.person(5); const o = await s.person(6, { owner_account: true });
  assert.deepEqual((await s.call('GET', '/api/app/verify', { token: a })).data, { can: false }); assert.equal((await s.send(a)).status, 404); assert.equal(s.asked().length, 0);
  assert.equal((await s.call('GET', '/api/app/verify', { token: o })).data.can, true); assert.equal((await s.send(o)).status, 200);
  assert.equal((await s.call('GET', '/api/app/verify')).status, 401);
  s.open(); const mine = (await s.call('GET', '/api/app/verify', { token: a })).data; assert.equal(mine.can, true); assert.equal(mine.email, 'p••••@luka.test'); assert.equal(mine.phoneOn, false); assert.equal(mine.asked, null);
});

run('sent once, with the picture in the closed room under a name that says nothing', async (s) => {
  const a = await s.person(5); s.open();
  assert.equal((await s.send(a, { links: {} })).status, 400); assert.equal((await s.send(a, { links: { youtube: 'tiktok.com/@a' } })).status, 400); assert.equal((await s.send(a, { id: 'x' })).status, 400);
  assert.equal((await s.send(a, {}, new Uint8Array(text('<html>not a photo')))).status, 415); assert.equal((await s.send(a, {}, new Uint8Array(0))).status, 400);
  assert.equal(s.db.rows('app_verify_files').length, 0, 'nothing half sent is kept');
  const r = await s.send(a); assert.equal(r.status, 200); const row = s.asked()[0];
  assert.match(row.id_path, /^verify\/[0-9a-f-]{36}\.jpg$/); assert.equal(roomOf(row.id_path), 'luka-private'); assert.deepEqual(row.links, { youtube: 'youtube.com/@luka', tiktok: 'tiktok.com/@lukawaves' });
  assert.ok(s.db.calls.some((c) => c.method === 'POST' && c.path.includes('/luka-private/verify/')) && !s.db.calls.some((c) => c.path.includes('luka-media/verify')));
  assert.doesNotMatch(JSON.stringify(r.data) + JSON.stringify((await s.call('GET', '/api/app/verify', { token: a })).data), /verify\/|id_path/, 'even its own person isn’t told where it is');
  assert.equal((await s.send(a)).status, 409, 'one at a time'); assert.equal(s.asked().length, 1);
  assert.equal(fileLink(row.id_path), '', 'no link is ever made for it');
  assert.equal(mayOpen(row.id_path, fileLink('dm/5/a.jpg').split('k=')[1]), false);
});

run('nobody else reaches the picture: only the owner, for a minute, and it’s written down', async (s) => {
  const a = await s.person(5); const b = await s.person(7); s.open(); await s.send(a); const { id } = s.asked()[0];
  assert.equal((await s.call('GET', '/api/app/verify', { token: b })).data.asked, null); assert.equal((await s.call('POST', '/api/app/verify/withdraw', { token: b })).status, 404); assert.equal(s.asked()[0].status, 'open');
  for (const role of ['admin', 'editor', 'support', 'analyst']) for (const [m, p] of [['GET', ''], ['GET', '/' + id], ['POST', `/${id}/photo`], ['POST', `/${id}/decide`], ['GET', '/photo/' + id]]) assert.equal((await s.admin(m, p, m === 'POST' ? { yes: true } : null, role)).status, 403, role + p);
  const { url } = await (await s.admin('POST', `/${id}/photo`, {})).json(); const rest = url.slice(17);
  const file = await s.admin('GET', rest); assert.equal(file.status, 200); assert.match(file.headers.get('cache-control'), /no-store/);
  assert.equal(s.db.rows('app_verify_log').filter((l) => l.act === 'opened').length, 1);
  const real = Date.now; const now = real();
  try { Date.now = () => now + 61e3; assert.equal((await s.admin('GET', rest)).status, 404, 'a minute later'); } finally { Date.now = real; }
  assert.equal((await s.admin('GET', rest.replace(/until=(\d+)/, (_, n) => 'until=' + (Number(n) + 5)))).status, 404); assert.equal((await s.admin('GET', rest.replace(/k=.{4}/, 'k=0000'))).status, 404); assert.equal((await s.admin('GET', '/photo/' + id)).status, 404);
  const index = readFileSync(new URL('../src/worker/index.js', import.meta.url), 'utf8'); assert.match(index, /const shut = isClosed\(key\);\s+if \(shut && !mayOpen/);
  assert.match(index, /key\.startsWith\('tickets\/'\).*key\.startsWith\('closed\/'\).* : null;\s+if \(!roles\) return false/, 'Studio’s own way to closed files doesn’t open it');
});

run('the picture is deleted at once: yes, no, and taken back', async (s) => {
  s.open();
  for (const [n, end] of [[5, (id) => s.admin('POST', `/${id}/decide`, { yes: true })], [7, (id) => s.admin('POST', `/${id}/decide`, { reason: 'unknown', ageOk: true })], [8, (id, t) => s.call('POST', '/api/app/verify/withdraw', { token: t })]]) {
    const t = await s.person(n); await s.send(t); const row = s.asked().at(-1); const path = row.id_path; assert.ok(!s.deleted().includes(path));
    assert.equal((await end(row.id, t)).status, 200); assert.ok(s.deleted().includes(path), 'deleted for ' + n); assert.equal(row.id_path, null); assert.equal(s.db.rows('app_verify_files').length, 0);
  }
  assert.equal(s.db.rows('app_listeners').find((l) => l.id === 5).verified, 1); assert.equal(s.db.rows('app_listeners').find((l) => l.id === 7).verified, 0);
  assert.deepEqual(s.db.rows('app_system_notes').map((n) => n.kind), ['verifyYes', 'verifyNo']);
  assert.doesNotMatch(JSON.stringify([s.asked(), s.db.rows('app_verify_log'), s.db.rows('app_system_notes'), s.db.rows('studio_activity')]), /verify\/[0-9a-f]{8}/, 'nothing left says where it was');
});

run('the picture goes with a deleted account, after two weeks, and later if storage was down', async (s) => {
  const a = await s.person(5); const b = await s.person(7); s.open(); await s.send(a); await s.send(b); const [one, two] = s.asked().map((r) => r.id_path);
  s.db.rpcs.set('app_delete_account', () => { s.db.tables.set('app_verify_requests', s.asked().filter((r) => r.account_id !== 5)); s.db.rows('app_verify_files').find((f) => f.path === one).gone_at = new Date().toISOString(); });
  assert.equal((await s.call('DELETE', '/api/app/account', { token: a, body: {} })).status !== 404, true);
  s.db.rpcs.get('app_delete_account')(); const db = createSupabase(s.env); const room = createSupabaseStorage(s.env);
  await verifyClock(db, { ...room, remove: async () => { throw new Error('storage is down'); } }); assert.equal(s.db.rows('app_verify_files').length, 2, 'still on the list');
  await verifyClock(db, room); assert.ok(s.deleted().includes(one) && !s.deleted().includes(two));
  await verifyClock(db, room, Date.now() + 15 * 864e5); assert.ok(s.deleted().includes(two)); assert.equal(s.asked()[0].status, 'no'); assert.equal(s.asked()[0].reason, 'late'); assert.equal(s.db.rows('app_verify_files').length, 0);
  assert.equal((await s.send(b)).status, 200, 'and may send it again at once');
});

run('no: what can be put right is sent again at once and only that; the rest wait thirty days and can be reminded', async (s) => {
  const a = await s.person(5); const b = await s.person(7); s.open();
  const mine = async (t) => (await s.call('GET', '/api/app/verify', { token: t })).data.asked; const no = async (body) => s.admin('POST', `/${s.asked().at(-1).id}/decide`, body);
  await s.send(a); assert.equal((await no({})).status, 400); assert.equal((await no({ reason: 'late' })).status, 400); assert.equal((await no({ reason: 'own' })).status, 400);
  await no({ reason: 'links', ageOk: true }); let r = await mine(a); assert.deepEqual([r.reason, r.fix, r.againAt, r.ageOk], ['links', ['links'], null, true]);
  assert.equal((await s.send(a, {}, new Uint8Array(0))).status, 200, 'their age was confirmed: no picture again'); assert.equal(s.asked().at(-1).id_path, null);
  await no({ reason: 'id' }); r = await mine(a); assert.deepEqual([r.fix, r.againAt, r.ageOk], [['id'], null, false]); assert.equal((await s.send(a, {}, new Uint8Array(0))).status, 400, 'a new picture is needed'); assert.equal((await s.send(a)).status, 200);
  await no({ reason: 'links' }); assert.deepEqual((await mine(a)).fix, ['id', 'links'], 'nobody confirmed the age: the picture too');

  await s.send(b); await no({ reason: 'unknown' }); r = await mine(b); assert.deepEqual(r.fix, []); assert.equal(Math.round((Date.parse(r.againAt) - Date.now()) / 864e5), 30);
  assert.equal((await s.send(b)).status, 403); assert.equal((await s.call('POST', '/api/app/verify/remind', { token: a })).status, 404); assert.equal((await s.call('POST', '/api/app/verify/remind', { token: b })).status, 200); assert.equal((await mine(b)).remind, true);
  const db = createSupabase(s.env); const room = createSupabaseStorage(s.env); const told = () => s.db.rows('app_system_notes').filter((n) => n.kind === 'verifyAgain').length;
  await verifyClock(db, room); assert.equal(told(), 0); await verifyClock(db, room, Date.now() + 31 * 864e5); await verifyClock(db, room, Date.now() + 32 * 864e5); assert.equal(told(), 1, 'once');
  s.asked().at(-1).again_at = new Date(Date.now() - 1000).toISOString(); assert.equal((await s.send(b)).status, 200);
  await no({ reason: 'own', words: 'Not yet', wait: false }); r = await mine(b); assert.deepEqual([r.words, r.againAt, r.fix], ['Not yet', null, ['id', 'links']]);
});

run('nothing is decided twice, and a mark that couldn’t be given leaves the request as it was', async (s) => {
  const a = await s.person(5); s.open(); await s.send(a); const { id, id_path } = s.asked()[0]; const give = s.db.rpcs.get('app_power_do');
  s.db.rpcs.set('app_power_do', () => null); assert.equal((await s.admin('POST', `/${id}/decide`, { yes: true })).status, 502); assert.equal(s.asked()[0].status, 'open'); assert.equal(s.asked()[0].id_path, id_path); assert.ok(!s.deleted().length);
  s.db.rpcs.set('app_power_do', give); assert.equal((await s.admin('POST', `/${id}/decide`, { yes: true })).status, 200); assert.equal((await s.admin('POST', `/${id}/decide`, { reason: 'id' })).status, 409);
  assert.equal((await s.send(a)).status, 409, 'verified already'); assert.equal((await s.call('GET', '/api/app/verify', { token: a })).data.marked, true);
});

run('taken back with a reason, never the owner’s or the app’s own; asking again is open after', async (s) => {
  const a = await s.person(5, { verified: 1 }); await s.person(6, { owner_account: true, verified: 1 }); await s.person(19, { verified: 4 }); s.open();
  assert.equal((await s.admin('POST', '/take', { account: 5 })).status, 400); for (const n of [6, 19]) assert.equal((await s.admin('POST', '/take', { account: n, reason: 'x' })).status, 403);
  s.db.seed('app_verify_requests', [{ id: 50, account_id: 5, kind: 'renamed', status: 'open', was: { name: 'A' } }]);
  assert.equal((await s.admin('POST', '/take', { account: 5, reason: 'Another name' })).status, 200); assert.equal(s.asked()[0].status, 'no');
  assert.equal(s.db.rows('app_system_notes')[0].data.text, 'Another name'); assert.equal((await s.call('GET', '/api/app/verify', { token: a })).data.asked, null); assert.equal((await s.send(a)).status, 200);
});

run('the panel behind a mark: what they are and where else, with nothing private', async (s) => {
  const a = await s.person(5, { verified: 1, verified_at: '2026-12-30T10:00:00Z' }); await s.person(7); s.db.seed('app_verify_requests', [{ id: 9, account_id: 5, kind: 'ask', status: 'yes', links: { youtube: 'youtube.com/@a', tiktok: 'tiktok.com/@a' } }]);
  assert.equal((await s.call('GET', '/api/app/verify/of/5')).status, 404, 'closed with the page'); s.open();
  assert.deepEqual((await s.call('GET', '/api/app/verify/of/5')).data, { kind: 'person', at: '2026-12-30T10:00:00Z', accounts: ['youtube', 'tiktok'] });
  assert.equal((await s.call('GET', '/api/app/verify/of/7')).status, 404); s.db.seed('app_message_blocks', [{ blocker_id: 5, blocked_id: 7 }]); const b = await s.person(8); s.db.seed('app_message_blocks', [{ blocker_id: 5, blocked_id: 8 }]);
  assert.equal((await s.call('GET', '/api/app/verify/of/5', { token: b })).status, 404); assert.ok(a);
});

run('Studio: the checks say what they found, and reports of someone passing for a verified account come first', async (s) => {
  const a = await s.person(5, { name: 'LuKa', username: 'LuKaWaves', created_at: '2025-01-01T00:00:00Z' }); await s.person(7, { name: 'Luka W', username: 'luka.waves', verified: 1 }); await s.person(8, { username: 'other' }); await s.person(9, { name: 'Luka W.', username: 'lukawave5' }); s.open();
  const was = { ...SITE_CHECKS }; Object.assign(SITE_CHECKS, { youtube: async () => ({ state: 'good', said: 'channel', subscribers: 5000, since: '2019' }), tiktok: async () => { throw new Error('blocked'); } });
  try {
    await s.send(a); s.db.seed('app_verify_requests', [{ id: 90, account_id: 8, kind: 'ask', status: 'yes', links: { youtube: 'youtube.com/@LUKA' } }]);
    const d = await (await s.admin('GET', '/' + s.asked()[0].id)).json(); const by = Object.fromEntries(d.checks.map((c) => [c.key, c]));
    assert.deepEqual([by.youtube.state, by.youtube.said, by.youtube.name], ['look', 'shared', 'other']); assert.deepEqual([by.tiktok.state, by.tiktok.said], ['look', 'blocked'], 'a site that won’t say isn’t a wrong link');
    assert.deepEqual([by.name.state, by.name.name], ['look', 'luka.waves']); assert.equal(by.broke.state, 'good'); assert.equal(by.since.state, 'good'); assert.doesNotMatch(JSON.stringify(d), /verify\/[0-9a-f]{8}/);
  } finally { Object.assign(SITE_CHECKS, was); }
  s.db.seed('app_message_reports', [{ id: 1, reporter_id: 5, reported_id: 9, reasons: ['spam'], handled: false }, { id: 2, reporter_id: 5, reported_id: 8, reasons: ['spam'], handled: false }]);
  const all = await (await s.admin('GET', '')).json(); assert.deepEqual(all.reports.map((r) => r.id), [1, 2]); assert.equal(all.reports[0].like.id, 7); assert.equal(all.reports[1].like, null); assert.equal(all.requests.length, 1);
  await s.admin('POST', '/reports/1', {}); assert.equal((await (await s.admin('GET', '')).json()).reports.length, 1);
});

test('names an eye would take for one another', () => {
  for (const [a, b] of [['LuKaWaves', 'luka.waves'], ['luka', 'Iuka'], ['nawal', 'nawa1'], ['lukawaves', 'lukawave'], ['لوكا', 'لوكـا']]) assert.ok(closeNames(a, b), a + ' ' + b);
  for (const [a, b] of [['luka', 'lana'], ['sara', 'samar'], ['lu', 'lukawaves'], ['', 'a'], ['Rashed', 'Majid']]) assert.ok(!closeNames(a, b), a + ' ' + b);
});

test('search: a marked account comes first where its name begins that way, not where it hardly fits', () => {
  const list = [{ id: 1, name: 'Luka', username: 'x' }, { id: 2, name: 'Luka Waves', username: 'lw', verified: 1 }, { id: 3, name: 'A big luka', username: 'zlukaz' }];
  assert.deepEqual(byName('luka', list).map((p) => p.id), [2, 1, 3]);
  assert.deepEqual(byName('luka', [{ id: 1, name: 'Luka', username: 'x' }, { id: 2, name: 'mrxlukay', username: 'q', verified: 1 }]).map((p) => p.id), [1, 2]);
});

const home = '/usr/lib/postgresql'; const version = existsSync(home) ? readdirSync(home).filter((v) => existsSync(join(home, v, 'bin/initdb'))).sort((a, b) => b - a)[0] : null;
test('the database: one open request, no picture forgotten, a new name looked at, and no way in from outside', { skip: !version && 'no Postgres here' }, () => {
  const file = (n) => readFileSync(new URL('../supabase/migrations/' + n, import.meta.url), 'utf8');
  const dir = mkdtempSync('/tmp/verify-'); chmodSync(dir, 0o777); const bin = (n) => join(home, version, 'bin', n); const root = process.getuid() === 0;
  const as = (cmd, args, input) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (q) => as(bin('psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], q).trim();
  try {
    as(bin('initdb'), ['-D', dir + '/db', '-U', 'postgres', '-A', 'trust', '-N']); as(bin('pg_ctl'), ['-D', dir + '/db', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
    sql(`create role anon; create role authenticated; create role service_role;
      create table app_listeners (id bigint primary key, name text not null default '', username text, verified smallint not null default 0, owner_account boolean not null default false, locked text);
      create table app_artists (id bigint primary key, account_id bigint, name text, username text, wave_name text, wave_username text, verified smallint default 0, owner smallint default 0, listener_page smallint default 0);
      create table studio_activity (id bigint generated always as identity primary key, action text, entity text, entity_id text, detail text, created_at text);
      create table app_power_log (id bigint generated always as identity primary key, actor_id bigint, target_id bigint, act text, reason text, was jsonb, activity_id bigint);
      create table app_message_reports (id bigserial primary key, reporter_id bigint, reported_id bigint);
      insert into app_listeners (id, name, username, verified, owner_account) values (1,'L','l',1,true),(5,'Plain','plain',0,false),(7,'Blue','blue',1,false),(17,'G','g',2,false),(19,'App','app',4,false),(4,'Singer',null,0,false);
      insert into app_artists (id, account_id, name, username, verified) values (37,4,'Singer','singer',1);`);
    const it = file('20270129_verification.sql'); sql(it); sql(it);
    sql("insert into app_verify_files (path) values ('verify/a.jpg'); insert into app_verify_requests (account_id, id_path) values (5, 'verify/a.jpg')");
    assert.throws(() => sql('insert into app_verify_requests (account_id) values (5)'), /unique/); assert.equal(sql('select count(*) from app_verify_files_due()'), '0');
    sql("update app_verify_requests set status = 'no', id_path = null where account_id = 5"); assert.equal(sql('select app_verify_files_due()'), 'verify/a.jpg'); sql('delete from app_verify_files; insert into app_verify_requests (account_id) values (5)');
    // The account goes, whatever deleted it: its picture is on the list, and nothing else of it stays.
    sql("update app_verify_requests set id_path = 'verify/b.jpg' where status = 'open'; insert into app_verify_files (path) values ('verify/b.jpg'); insert into app_verify_log (account_id, act) values (5, 'sent'); delete from app_listeners where id = 5");
    assert.equal(sql('select app_verify_files_due()'), 'verify/b.jpg'); assert.equal(sql('select (select count(*) from app_verify_requests) + (select count(*) from app_verify_log)'), '0');
    sql("delete from app_verify_files; insert into app_verify_files (path, made_at) values ('verify/old.jpg', now() - interval '15 days'), ('verify/lost.jpg', now() - interval '20 minutes'), ('verify/new.jpg', now())"); assert.equal(sql('select string_agg(f, $$ $$ order by f) from app_verify_files_due() f'), 'verify/lost.jpg verify/old.jpg');

    const looked = () => sql("select coalesce(string_agg(account_id || ':' || (was ->> 'name'), ' ' order by account_id), '') from app_verify_requests where kind = 'renamed' and status = 'open'");
    sql("update app_listeners set name = 'BLUE' where id = 7; update app_listeners set name = 'x' where id in (1, 19); update app_listeners set verified = 1 where id = 17; update app_listeners set verified = 2 where id = 17; update app_artists set wave_name = 'Singer' where id = 37"); assert.equal(looked(), '', 'capitals, the owner’s, the app’s own, and a first name aren’t');
    sql("update app_listeners set name = 'Other' where id = 7; update app_listeners set name = 'Third' where id = 7; update app_listeners set username = 'gg' where id = 17; update app_artists set username = 'nawal' where id = 37"); assert.equal(looked(), '4:Singer 7:BLUE 17:G', 'once each, with how it was first');

    assert.equal(sql("select app_verify_take(1, 'x')"), 'mark'); assert.equal(sql("select app_verify_take(19, 'x')"), 'mark'); assert.equal(sql("select app_verify_take(999, 'x')"), 'gone');
    assert.equal(sql("select app_verify_take(17, 'Another name')"), 'ok'); assert.equal(sql("select app_verify_take(17, 'x')"), 'same'); assert.equal(sql("select app_verify_take(4, 'x')"), 'ok'); assert.equal(sql('select verified from app_artists where id = 37'), '0'); assert.equal(sql("select was ->> 'person' from app_power_log where target_id = 17"), '2');
    for (const role of ['anon', 'authenticated']) { for (const t of ['requests', 'files', 'log']) assert.throws(() => sql(`set role ${role}; select * from app_verify_${t}`), /permission denied/); for (const f of ['app_verify_files_due()', "app_verify_take(7, 'x')"]) assert.throws(() => sql(`set role ${role}; select ${f}`), /permission denied/); }
    assert.equal(sql("select count(*) from pg_class where relname like 'app_verify_%' and relkind = 'r' and relrowsecurity"), '3');
  } finally { try { as(bin('pg_ctl'), ['-D', dir + '/db', '-m', 'immediate', 'stop']); } catch { /* never started */ } rmSync(dir, { recursive: true, force: true }); }
});

test('the photo is looked at on the phone: dark or shaken is told, and a covering that isn’t in it is noticed', () => {
  const W = 480, H = 303; const crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const chunk = (kind, data) => { const body = Buffer.concat([Buffer.from(kind), data]); const n = Buffer.alloc(8); n.writeUInt32BE(data.length); const end = Buffer.alloc(4); end.writeUInt32BE(crc(body)); return Buffer.concat([n.subarray(0, 4), body, end]); };
  // A card with bars like lines of writing; `soft`: how far each edge is smeared. Every way a PNG has of keeping a line is used.
  const png = (soft, light, level = 6, black) => {
    const at = (x, y) => { let s = 0; for (let k = -soft; k <= soft; k++) s += Math.floor((x + k + 900) / 9) % 3 && Math.floor(y / 14) % 2 ? 30 : 225; return Math.round((s / (2 * soft + 1)) * light); };
    const line = W * 3; const raw = Buffer.alloc((line + 1) * H); const row = (y) => { const r = Buffer.alloc(line); for (let x = 0; x < W; x++) { const v = black && x > 200 && x < 260 && y > 100 && y < 140 ? 0 : at(x, y); r[x * 3] = r[x * 3 + 1] = r[x * 3 + 2] = v; } return r; };
    let up = Buffer.alloc(line); for (let y = 0; y < H; y++) { const r = row(y); const how = y % 5; raw[y * (line + 1)] = how; for (let x = 0; x < line; x++) { const a = x > 2 ? r[x - 3] : 0, b = up[x], c = x > 2 ? up[x - 3] : 0; const p = a + b - c; const near = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c; raw[y * (line + 1) + 1 + x] = r[x] - [0, a, b, (a + b) >> 1, near][how]; } up = r; }
    const head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2; return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level })), chunk('IEND', Buffer.alloc(0))]));
  };
  for (const level of [0, 1, 9]) { const g = greyOf(png(0, 1, level)); assert.equal(g.width, W); assert.equal(g.dots[5 * W + 20], 225); assert.equal(readable(g), 'fine', 'level ' + level); }
  assert.equal(readable(greyOf(png(0, 0.45))), 'fine', 'a dim room is fine'); assert.equal(readable(greyOf(png(0, 0.2))), 'dark'); assert.equal(readable(greyOf(png(6, 1))), 'blurry');
  assert.equal(blackAt(greyOf(png(0, 1, 6, true)), [[230 / W, 120 / H]]), true); assert.equal(blackAt(greyOf(png(0, 1)), [[230 / W, 120 / H], [0.1, 0.02]]), false);
});
test('the photo that’s sent is the covered one, checked first, and none is left on the phone', () => {
  const read = (f) => readFileSync(new URL('../app/src/' + f, import.meta.url), 'utf8'); const check = read('components/IdCheck.tsx'); const page = read('app/verify.tsx');
  const use = check.slice(check.indexOf('const use = '), check.indexOf('const bad = ')); assert.match(use, /if \(!strokes\.length\) \{ await onUse\(photo\.uri\); return; \}/); assert.equal(use.match(/onUse\(/g).length, 2);
  assert.ok(use.indexOf('isCovered(made') < use.indexOf('onUse(made)')); assert.match(use, /finally \{ if \(made\) forget\(made\)/);
  assert.match(page, /useEffect\(\(\) => \(\) => forget\(photoNow\.current\?\.uri\), \[\]\)/); assert.doesNotMatch(page, /setItem\([^)]*(photo|uri)/i); assert.match(read('components/IdCamera.tsx'), /exif: false/);
});

test('the date of birth is read only when it is sure', async () => {
  const { ageAt, birthFrom, fromHijri } = await import('../public/assets/admin/core/birth-date.js');
  const now = Date.parse('2026-12-28T09:00:00Z'); const day = (v) => (v === null ? null : new Date(v).toISOString().slice(0, 10)); const born = (text) => day(birthFrom(text, now));
  assert.equal(day(fromHijri(1420, 5, 12)), '1999-08-23'); assert.equal(day(fromHijri(1432, 3, 27)), '2011-03-02'); assert.equal(fromHijri(1423, 6, 30), null, 'that month had 29 days');
  // As we write it and as an ID does, in both kinds of digits and both calendars.
  assert.equal(born('الاسم مثال\nتاريخ الميلاد ١٤٢٠/٠٥/١٢ هـ\nتاريخ الانتهاء ١٤٥٠/٠١/٠١ هـ'), '1999-08-23');
  assert.equal(born('Date of Birth / تاريخ الميلاد\n21/08/1999\nDate of Expiry 01/01/2030'), '1999-08-21');
  assert.equal(born('Date of birth 14 MAR 2011'), '2011-03-14');
  assert.equal(born('تاريخ الميلاد 1420/05/12\nDate of Birth 23/08/1999'), '1999-08-23', 'the same day in both calendars');
  // A passport's coded line counts only when its own check digits agree.
  assert.equal(born('L898902C36UTO7408122F1204159ZE184226B<<<<<10'), '1974-08-12'); assert.equal(born('L898902C36UTO7408132F1204159ZE184226B<<<<<10'), null);
  // Another date, the place, two different ones, one that could be two, or none at all: it says nothing.
  assert.equal(born('Date of issue 14/03/2011\nDate of expiry 14/03/2031'), null); assert.equal(born('مكان الميلاد الرياض\n1999/08/21'), null); assert.equal(born('تاريخ الميلاد\nتاريخ الانتهاء\n2030/01/01'), null);
  assert.equal(born('Date of birth 21/08/1999\nDate of birth 21/08/1989'), null); assert.equal(born('Date of birth 02/12/2008'), '2008-12-02'); assert.equal(born('Date of birth 01/12/2009'), '2009-12-01'); assert.equal(birthFrom('Date of birth 05/08/2008', Date.parse('2026-06-15')), null, 'either 17 or 18'); assert.equal(born('Date of birth 1999/13/45'), null); assert.equal(born(''), null);
  assert.equal(ageAt(Date.parse('2008-12-28'), now), 18); assert.equal(ageAt(Date.parse('2008-12-29'), now), 17);
});

run('someone verified: their own page says so and since when, open to them though asking isn’t', async (s) => {
  const a = await s.person(5, { verified: 1, verified_at: '2026-12-28T11:43:21Z' }); const old = await s.person(8, { verified: 1 }); const older = await s.person(9, { verified: 1 }); const none = await s.person(7);
  s.db.seed('studio_activity', [{ id: 1, action: 'gave', entity: 'app account', entity_id: '8', detail: '@Luka → x (@x) · Blue badge', created_at: '2026-12-24 20:19:02' }]);
  const mine = async (token) => (await s.call('GET', '/api/app/verify', { token })).data;
  assert.deepEqual(await mine(a), { can: false, marked: true, mark: { kind: 'person', at: '2026-12-28T11:43:21Z', accounts: [] } }); assert.equal((await mine(old)).mark.at, '2026-12-24T20:19:02.000Z', 'from Studio’s log');
  const m = (await mine(older)).mark; assert.equal(m.at, null); assert.match(m.month, /^2026-12/); assert.deepEqual(await mine(none), { can: false }); s.open(); assert.equal((await mine(a)).mark.kind, 'person'); assert.equal((await mine(none)).mark, undefined);
});
