// A second look at all of Waves: each fault shown first, then put right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { createSupabase } from '../src/worker/supabase-db.js';
import { cleanWaves } from '../src/worker/app-waves.js';
import { waveMoved } from '../src/worker/wave-appeals.js';

const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
const told = (s, to) => s.db.rows('app_alerts').filter((a) => a.listener_id === to);
const comment = (s, id, wave, by, body, extra = {}) => s.db.rows('app_wave_comments').push({ id, wave_id: wave, account_id: by, body, parent_id: null, likes: 0, dislikes: 0, hidden: false, created_at: ago(0.1), ...extra });

run('asked to share a wave: told once it is out, not while it is being checked', async (s) => {
  const me = await s.person(1); await s.person(2);
  const r = await s.call('POST', '/api/app/w/waves', { token: me, body: { video: 'waves/1/abc.mp4', duration: 8, width: 720, height: 1280, partners: [2] } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(s.db.rows('app_wave_partners').length, 1);
  assert.equal(told(s, 2).length, 0, 'it can not be opened yet');
  await s.passGate();
  assert.equal(told(s, 2).filter((a) => /share a wave/.test(a.body)).length, 1);
});

run('a wave that is not out can not be joined', async (s) => {
  await s.person(1); const you = await s.person(2);
  s.wave(5, 1, { status: 'removed', removed_at: ago(1) }); s.db.rows('app_wave_partners').push({ wave_id: 5, account_id: 2, joined: false, created_at: ago(1) });
  assert.equal((await s.call('POST', '/api/app/w/waves/5/partners', { token: you })).status, 404);
  assert.equal(s.db.rows('app_wave_partners')[0].joined, false);
});

run('let out by a person after waiting for a look: whoever is in it is told, once', async (s) => {
  await s.person(1); await s.person(2); const db = createSupabase(s.env);
  s.wave(5, 1, { caption: 'with @p2', status: 'live' });
  await waveMoved(db, 5, { account_id: 1, status: 'review' }, 'live');
  assert.equal(told(s, 2).filter((a) => a.title === 'You were mentioned').length, 1);
  await waveMoved(db, 5, { account_id: 1, status: 'review' }, 'live');
  assert.equal(told(s, 2).filter((a) => a.title === 'You were mentioned').length, 1, 'not again');
  // One that had been out before and was taken down: they were told then.
  await waveMoved(db, 5, { account_id: 1, status: 'removed' }, 'live');
  assert.equal(told(s, 2).filter((a) => a.title === 'You were mentioned').length, 1);
});

run('"post now" on one still in pieces: it waits to be joined', async (s) => {
  const me = await s.person(1);
  s.wave(5, 1, { status: 'scheduled', publish_at: ago(-1), big_parts: 3 }); s.wave(6, 1, { status: 'scheduled', publish_at: ago(-1), big_parts: null });
  await s.call('POST', '/api/app/w/scheduled/5', { token: me, body: { now: true } }); await s.call('POST', '/api/app/w/scheduled/6', { token: me, body: { now: true } });
  const at = (id) => s.db.rows('app_waves').find((w) => w.id === id).status;
  assert.equal(at(5), 'processing'); assert.equal(at(6), 'checking');
});

run('one you hid, deleted and brought back stays only yours', async (s) => {
  const me = await s.person(1); const you = await s.person(2);
  for (const id of [5, 6]) s.wave(id, 1, { status: 'hidden', check_rules: 'ok', content_checked_at: ago(1) });
  await s.call('DELETE', '/api/app/w/waves/5', { token: me }); await s.call('PATCH', '/api/app/w/manage', { token: me, body: { ids: [6], remove: true } });
  for (const id of [5, 6]) { assert.equal((await s.call('POST', `/api/app/w/waves/${id}/restore`, { token: me })).status, 200); assert.equal((await s.call('GET', '/api/app/w/waves/' + id, { token: you })).status, 404, 'wave ' + id); }
});

run('a comment that is filtered out is not announced, nor listed', async (s) => {
  const me = await s.person(1); const you = await s.person(2); const third = await s.person(3);
  s.wave(5, 1); s.db.rows('app_wave_settings').push({ account_id: 1, filter_words: ['ugly'], filter_spam: true });
  comment(s, 90, 5, 3, 'first');
  for (const body of ['so ugly @p3', 'see https://x.test', 'nice']) assert.equal((await s.call('POST', '/api/app/w/waves/5/comments', { token: you, body: { body } })).status, 200);
  await s.call('POST', '/api/app/w/waves/5/comments', { token: you, body: { body: 'ugly too', parentId: 90 } });
  assert.deepEqual(told(s, 1).map((a) => a.body), ['Person 2: nice']); assert.deepEqual(told(s, 3), []);
  const act = (await s.call('GET', '/api/app/w/activity', { token: me })).data.items.map((x) => x.text).filter(Boolean);
  assert.deepEqual(act.sort(), ['first', 'nice']);
  assert.deepEqual((await s.call('GET', '/api/app/w/activity', { token: third })).data.items.map((x) => x.text).filter(Boolean), []);
  assert.deepEqual((await s.call('GET', '/api/app/w/comments-inbox', { token: me })).data.comments.map((c) => c.body).sort(), ['first', 'nice']);
});

run('the sound of someone who does not let others use theirs is not used, nor offered', async (s) => {
  const me = await s.person(1); const you = await s.person(2);
  s.wave(5, 1, { own_sound_path: 'waves/1/a-sound.m4a' });
  const post = () => s.call('POST', '/api/app/w/waves', { token: you, body: { video: 'waves/2/abc.mp4', duration: 8, width: 720, height: 1280, trackId: -5 } });
  const open = async () => (await s.call('GET', '/api/app/w/waves/5', { token: you })).data.wave.original.open;
  assert.equal(await open(), true);
  const conf = { account_id: 1, duets: 'none' }; s.db.rows('app_wave_settings').push(conf);
  assert.equal(await open(), false); assert.equal((await post()).status, 400);
  assert.equal((await s.call('GET', '/api/app/w/waves/5', { token: me })).data.wave.original.open, true, 'its maker may');
  Object.assign(conf, { duets: 'followers' }); assert.equal(await open(), false); assert.equal((await post()).status, 400);
  s.db.rows('app_people_follows').push({ follower_id: 2, followee_id: 1, created_at: ago(1) });
  assert.equal(await open(), true);
  Object.assign(conf, { duets: 'everyone', private: true }); assert.equal(await open(), false); assert.equal((await post()).status, 400);
  Object.assign(conf, { private: false }); assert.equal((await post()).status, 200);
});

run('a hashtag address that is not written right is answered, not broken', async (s) => {
  const me = await s.person(1);
  assert.ok((await s.call('GET', '/api/app/w/tag/%E0%A4%A', { token: me })).status < 500);
});

run('your comment history has no picture of a wave you may no longer see', async (s) => {
  await s.person(1); const you = await s.person(2);
  s.wave(5, 1, { visibility: 'me', poster_path: 'waves/1/p.jpg' }); s.wave(6, 1, { poster_path: 'waves/1/q.jpg' });
  comment(s, 90, 5, 2, 'a'); comment(s, 91, 6, 2, 'b');
  const by = Object.fromEntries((await s.call('GET', '/api/app/w/history/comments', { token: you })).data.comments.map((c) => [c.waveId, c.poster]));
  assert.equal(by[5], ''); assert.match(by[6], /q\.jpg/);
});

run('the comment a wave answers is not shown when its writer and you are blocked', async (s) => {
  await s.person(1); const you = await s.person(2); await s.person(3);
  s.wave(4, 1); comment(s, 90, 4, 3, 'hello'); s.wave(5, 1, { reply_comment_id: 90 });
  const seen = async () => (await s.call('GET', '/api/app/w/waves/5', { token: you })).data.wave.replyTo;
  assert.equal((await seen())?.text, 'hello');
  s.db.rows('app_message_blocks').push({ blocker_id: 3, blocked_id: 2 });
  assert.equal(await seen(), null);
});

run('cleaning: the voice goes with its wave, and ones that must stay do not hold up the rest', async (s) => {
  await s.person(1); const gone = [];
  for (let i = 1; i <= 60; i++) { s.wave(i, 1, { status: 'removed', removed_at: ago(40), own_sound_path: `waves/1/s${i}-sound.m4a` }); s.wave(1000 + i, 1, { sound_wave_id: i }); }
  s.wave(61, 1, { status: 'removed', removed_at: ago(40), edits: { voice: { path: 'waves/1/v61.m4a', volume: 1 } } });
  assert.equal(await cleanWaves(createSupabase(s.env), { removeMany: async (l) => gone.push(...l) }), 1);
  assert.ok(gone.includes('waves/1/v61.m4a')); assert.equal(s.db.rows('app_waves').some((w) => w.id === 61), false); assert.equal(s.db.rows('app_waves').some((w) => w.id === 1), true);
});

run('mentioned on a wave they can not open: nobody is told', async (s) => {
  const me = await s.person(1); await s.person(2); await s.person(3); const fan = await s.person(4);
  s.db.rows('app_people_follows').push({ follower_id: 3, followee_id: 1, created_at: ago(1) }, { follower_id: 4, followee_id: 1, created_at: ago(1) });
  await s.call('POST', '/api/app/w/waves', { token: me, body: { video: 'waves/1/abc.mp4', duration: 8, width: 720, height: 1280, visibility: 'followers', caption: '@p2 @p3', people: [2, 3] } });
  await s.passGate();
  assert.equal(told(s, 2).length, 0); assert.equal(told(s, 3).length > 0, true);
  // The same under one.
  s.wave(50, 1, { visibility: 'followers' }); s.db.rows('app_alerts').length = 0;
  await s.call('POST', '/api/app/w/waves/50/comments', { token: fan, body: { body: 'look @p2 @p3' } });
  assert.deepEqual([told(s, 2).length, told(s, 3).length], [0, 1]);
});

run('words that go with a repost follow the rules as a comment does', async (s) => {
  await s.person(1); const you = await s.person(2); s.wave(5, 1);
  assert.equal((await s.call('POST', '/api/app/w/waves/5/repost', { token: you, body: { note: 'nice one' } })).status, 200, 'not checked now: it goes on');
  s.env.AI = { run: async (_, { questions }) => ({ answers: Object.fromEntries(Object.keys(questions).map((k) => [k, { noul: k.slice(2) === 'nudity' ? 0.95 : 0 }])) }) };
  assert.equal((await s.call('POST', '/api/app/w/waves/5/repost', { token: you, body: { note: 'bad' } })).status, 400);
  assert.equal(s.db.rows('app_wave_reposts')[0].note, 'nice one');
});

run('someone who is not there: said, not broken', async (s) => {
  const me = await s.person(1);
  const r = await s.call('PUT', '/api/app/w/close-friends', { token: me, body: { id: 999 } });
  assert.equal(r.status, 404); assert.equal(s.db.rows('app_close_friends').length, 0);
});
