// A paused account, a link's card, and round numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { openAddress, readCard } from '../src/worker/link-card.js';
import { stepOf, watchMilestones } from '../src/worker/milestones.js';
import { createSupabase } from '../src/worker/supabase-db.js';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
run('pause: hidden from everyone, signed in or not, and signed out everywhere', async (s) => {
  const a = await s.person(1); const b = await s.person(2); s.wave(5, 1); s.wave(6, 2); await s.call('POST', '/api/app/w/waves/6/comments', { token: a, body: { body: 'hi' } });
  await s.call('POST', '/api/app/w/pause', { token: a });
  assert.equal((await s.call('GET', '/api/app/w/settings', { token: a })).status, 401);
  for (const token of [b, undefined]) { assert.equal((await s.call('GET', '/api/app/w/waves/5/comments', { token })).status, 404); assert.equal((await s.call('GET', '/api/app/w/waves/6/comments', { token })).data.comments.length, 0); }
  assert.notEqual((await s.call('GET', '/api/app/w/profile/person/1', { token: b })).data.waves?.length, 1);
  s.db.rows('app_paused').length = 0; assert.equal((await s.call('GET', '/api/app/w/waves/5/comments', { token: b })).status, 200);
});
test('links: only open web addresses, and what a page says about itself', () => {
  for (const bad of ['http://localhost/x', 'http://127.0.0.1/', 'http://[::1]/', 'https://a.internal/', 'ftp://a.com', 'https://a.com:8080/', 'https://u:p@a.com/']) assert.equal(openAddress(bad), null, bad);
  const card = readCard('<title>T</title><meta property="og:title" content="A &amp; B"><meta content=\'Hello\' name="description"><meta property="og:image" content="/p.jpg">', openAddress('https://www.site.com/x'));
  assert.deepEqual(card, { title: 'A & B', text: 'Hello', image: 'https://www.site.com/p.jpg', site: 'site.com' });
});
run('round numbers: each told once', async (s) => {
  await s.person(1); const db = createSupabase(s.env); s.wave(5, 1, { views: 1200, created_at: new Date().toISOString() }); s.db.rpcs.set('app_follower_totals', () => [{ account_id: 1, n: 90 }]);
  assert.deepEqual([99, 100, 4999, 2e6].map(stepOf), [0, 100, 1000, 1e6]);
  assert.equal(await watchMilestones(db), 1); s.db.rows('app_waves')[0].views = 5300; assert.equal(await watchMilestones(db), 1); assert.equal(await watchMilestones(db), 0);
  assert.equal(s.db.rows('app_system_notes').at(-1).data.n, 5000);
});
