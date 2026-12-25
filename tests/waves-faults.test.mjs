// Faults found in Waves, each shown first and then put right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { publishScheduled } from '../src/worker/app-waves.js';
import { settleWave } from '../src/worker/wave-gate.js';

const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const now = () => new Date().toISOString();

run('an artist mentioned in a caption is told, once, by either of their names; not on a wave only its maker sees', async (s) => {
  await s.person(1); await s.person(2, { username: 'nora' });
  s.db.seed('app_artists', [{ id: 20, account_id: 2, name: 'Nora', username: 'norasings', wave_username: 'nora.live', listener_page: 0 }, { id: 21, account_id: null, name: 'x', username: 'nobody', listener_page: 0 }]);
  const told = async (id, extra) => { s.db.rows('app_alerts').length = 0; s.wave(id, 1, { status: 'checking', check_rules: 'ok', content_checked_at: now(), ...extra }); await settleWave(createSupabase(s.env), id); return s.db.rows('app_alerts').filter((a) => a.title === 'You were mentioned').map((a) => a.listener_id); };
  assert.deepEqual(await told(10, { caption: 'with @norasings' }), [2]);
  assert.deepEqual(await told(11, { caption: '@nora.live @nora @norasings @nobody' }), [2]);
  assert.deepEqual(await told(12, { caption: '@norasings @nora', visibility: 'me' }), []);
  assert.deepEqual(await told(14, { caption: 'hi', overlays: [{ text: 'with @nora.live ' }, { text: 'and more' }] }), [2], 'named in the words on the picture');
  s.db.seed('app_wave_settings', [{ account_id: 2, mentions: 'none' }]);
  assert.deepEqual(await told(13, { caption: '@norasings' }), []);
});

run('more than 500 comments: every one of them can be reached, each with its replies', async (s) => {
  const me = await s.person(1); await s.person(2); s.wave(10, 1);
  // The oldest is pinned, and the newest replies are to old comments.
  s.db.seed('app_wave_comments', Array.from({ length: 700 }, (_, i) => ({ id: i + 1, wave_id: 10, account_id: 2, body: 'c' + (i + 1), parent_id: i >= 600 ? i - 599 : null, likes: 0, pinned_at: i === 0 ? now() : null, created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString() })));
  const seen = []; let before = 0; let pages = 0;
  do { const r = (await s.call('GET', '/api/app/w/waves/10/comments' + (before ? '?before=' + before : ''), { token: me })).data; if (!pages) assert.equal(r.comments[0].id, 1, 'the pinned one first'); for (const c of r.comments) { seen.push(c.id, ...c.replies.map((x) => x.id)); } before = r.more; pages++; } while (before && pages < 20);
  assert.deepEqual([seen.length, new Set(seen).size, pages], [700, 700, 5]);
  const about = (await s.call('GET', '/api/app/w/waves/10/comments?with=605', { token: me })).data.comments;
  assert.deepEqual([about.length, about[0].id, about[0].replies[0].id], [1, 5, 605]);
  // Few of them: all at once, as before.
  s.db.rows('app_wave_comments').splice(20); const few = (await s.call('GET', '/api/app/w/waves/10/comments', { token: me })).data; assert.deepEqual([few.comments.length, few.more], [20, 0]);
});

run('a report counts once from each person, and only on what is there', async (s) => {
  const me = await s.person(1); await s.person(2); s.wave(10, 2); s.wave(11, 2, { visibility: 'me' });
  s.db.seed('app_wave_comments', [{ id: 5, wave_id: 10, account_id: 2, body: 'x', parent_id: null, created_at: now() }]);
  s.db.seed('app_stories', [{ id: 7, account_id: 2, kind: 'photo', media_path: 'a.jpg', status: 'live', audience: 'everyone', created_at: now(), expires_at: new Date(Date.now() + 1e7).toISOString() }]);
  const send = (p) => s.call('POST', '/api/app/w/' + p + '/report', { token: me, body: { reason: 'spam' } });
  for (const p of ['waves/10', 'comments/5', 'stories/7']) for (let i = 0; i < 2; i++) assert.equal((await send(p)).status, 200, p);
  for (const t of ['app_wave_reports', 'app_comment_reports', 'app_story_reports']) assert.equal(s.db.rows(t).length, 1, t);
  assert.equal(s.db.rows('app_system_notes').filter((n) => n.kind === 'reportGot').length, 1);
  for (const p of ['waves/999', 'waves/11', 'comments/999', 'stories/999']) assert.equal((await send(p)).status, 404, p);
});

run('"posted" is said of a scheduled wave once it is out, not while it is being checked', async (s) => {
  await s.person(1); const db = createSupabase(s.env); const told = () => s.db.rows('app_system_notes').filter((n) => n.kind === 'wavePosted').length;
  s.wave(10, 1, { status: 'scheduled', publish_at: '2026-01-01T00:00:00Z', check_rules: null }); s.wave(11, 1, { status: 'scheduled', publish_at: '2026-01-01T00:00:00Z', check_rules: 'ok', content_checked_at: now() });
  await publishScheduled(db, s.env);
  const w = (id) => s.db.rows('app_waves').find((x) => x.id === id);
  assert.deepEqual([w(10).status, w(11).status, told()], ['checking', 'live', 1]);
  Object.assign(w(10), { check_rules: 'ok', content_checked_at: now() }); await settleWave(db, 10); await settleWave(db, 10);
  assert.deepEqual([w(10).status, told()], ['live', 2]);
  s.wave(12, 1, { status: 'checking', check_rules: 'ok', content_checked_at: now() }); await settleWave(db, 12); assert.equal(told(), 2, 'one posted now says nothing');
});

run('a story sent again after its answer was lost is one story', async (s) => {
  const me = await s.person(1); const key = 'abcdefghijkl1234';
  const send = (k) => s.call('POST', '/api/app/w/stories', { token: me, body: { media: 'waves/1/abc.jpg', key: k, audience: 'everyone' } });
  const a = await send(key); const b = await send(key); assert.deepEqual([a.status, b.status, a.data.story.id], [200, 200, b.data.story.id]);
  assert.equal(s.db.rows('app_stories').length, 1);
  assert.equal((await s.call('POST', '/api/app/w/upload', { token: me, body: { ext: 'jpg', what: 'story', key } })).data.postedStory.id, a.data.story.id, 'nothing is sent up again');
  await send('zzzzzzzzzzzz9999'); await send(undefined); assert.equal(s.db.rows('app_stories').length, 3);
});

test('everything the server says has its Arabic', () => {
  const words = readFileSync(new URL('../app/src/lib/serverWords.ts', import.meta.url), 'utf8'); const flat = (x) => x.replace(/\\u2019|’|\\'/g, "'").trim();
  const known = new Set([...words.matchAll(/'((?:[^'\\]|\\.)*)':|"([^"]*)":/g)].map((m) => flat(m[1] || m[2])));
  const dir = new URL('../src/worker/', import.meta.url); const missing = new Set();
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/\bfail\((?:[^'"()]*\? )?'((?:[^'\\]|\\.)*)'(?: : '((?:[^'\\]|\\.)*)')?/g))
    for (const said of [m[1], m[2]]) if (said && /^[A-Z@]/.test(said) && !known.has(flat(said))) missing.add(f + ': ' + said);
  if (process.env.LIST) console.log([...missing].join('\n'));
  assert.deepEqual([...missing], []);
});

run('words on a wave keep the look they were given; one nobody knows is plain', async (s) => {
  const me = await s.person(1); const looks = ['plain', 'outline', 'box', 'soft', 'lift', 'other'];
  const r = await s.call('POST', '/api/app/w/waves', { token: me, body: { video: 'waves/1/abc.mp4', poster: 'waves/1/abc-cover.jpg', overlays: looks.map((style) => ({ text: 'a', style, font: 'slant' })) } });
  assert.equal(r.status, 200, JSON.stringify(r.data)); const kept = s.db.rows('app_waves')[0].overlays;
  assert.deepEqual(kept.map((o) => o.style), ['plain', 'outline', 'box', 'soft', 'lift', 'plain']); assert.ok(kept.every((o) => o.font === 'slant'));
});

run('words keep the size their lines were set at, and a wave can be posted without letting others reuse it', async (s) => {
  const me = await s.person(1); const word = { text: 'a', style: 'plain', size: 78 };
  const r = await s.call('POST', '/api/app/w/waves', { token: me, body: { video: 'waves/1/abc.mp4', poster: 'waves/1/abc-cover.jpg', allowReuse: false, overlays: [{ ...word, base: 26 }, word, { ...word, base: 'x' }] } });
  assert.equal(r.status, 200, JSON.stringify(r.data)); const row = s.db.rows('app_waves')[0];
  assert.deepEqual(row.overlays.map((o) => o.base), [26, undefined, undefined]); assert.equal(row.allow_reuse, false);
});
