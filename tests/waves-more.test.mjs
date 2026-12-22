// Playlists, polls, tagged people and followed hashtags.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });

run('playlists: only your own waves, in your order, one playlist each; hidden waves are not given away', async (s) => {
  const me = await s.person(10); const other = await s.person(11);
  s.wave(1, 10); s.wave(2, 10); s.wave(3, 10, { visibility: 'me' }); s.wave(4, 11);
  const made = await s.call('POST', '/api/app/w/playlists', { token: me, body: { name: 'Jeddah', waves: [2, 1, 3, 4] } });
  assert.equal(made.status, 200); const id = made.data.playlist.id;
  assert.deepEqual((await s.call('GET', '/api/app/w/playlists/' + id, { token: me })).data.waves.map((w) => w.id), [2, 1, 3]);
  const seen = (await s.call('GET', '/api/app/w/playlists/' + id, { token: other })).data;
  assert.deepEqual(seen.waves.map((w) => w.id), [2, 1]); assert.equal(seen.playlist.mine, false);
  assert.deepEqual(seen.waves[1].series, { id, name: 'Jeddah', at: 2, count: 2 });
  assert.equal((await s.call('PATCH', '/api/app/w/playlists/' + id, { token: other, body: { name: 'x' } })).status, 403);
  await s.call('PATCH', '/api/app/w/playlists/' + id, { token: me, body: { waves: [1, 2] } });
  assert.deepEqual((await s.call('GET', '/api/app/w/playlists/' + id, { token: other })).data.waves.map((w) => w.id), [1, 2]);
  const second = await s.call('POST', '/api/app/w/playlists', { token: me, body: { name: 'Cars', waves: [1] } });
  assert.deepEqual((await s.call('GET', '/api/app/w/playlists/' + id, { token: other })).data.waves.map((w) => w.id), [2], 'moved to the other one');
  assert.equal((await s.call('GET', '/api/app/w/playlists/of/person/10')).data.playlists.length, 2);
  await s.call('DELETE', '/api/app/w/playlists/' + second.data.playlist.id, { token: me });
  assert.equal((await s.call('GET', '/api/app/w/playlists/of/person/10')).data.playlists.length, 1);
  assert.equal(s.db.rows('app_waves').length, 4, 'the waves stay');
});

run('a private account’s playlist shows nothing to strangers', async (s) => {
  const me = await s.person(10); const other = await s.person(11);
  s.wave(1, 10); s.db.seed('app_wave_settings', [{ account_id: 10, private: true }]);
  const id = (await s.call('POST', '/api/app/w/playlists', { token: me, body: { name: 'A', waves: [1] } })).data.playlist.id;
  assert.equal((await s.call('GET', '/api/app/w/playlists/' + id, { token: other })).data.waves.length, 0);
  assert.equal((await s.call('GET', '/api/app/w/playlists/of/person/10', { token: other })).data.playlists.length, 0);
});

run('polls: one vote each, numbers only after answering', async (s) => {
  const me = await s.person(10); const a = await s.person(11); const b = await s.person(12);
  s.wave(1, 10, { poll: { question: 'Which?', options: ['A', 'B'], x: 0.5, y: 0.5 } }); s.wave(2, 10);
  const see = async (token) => (await s.call('GET', '/api/app/w/waves/1', { token })).data.wave.poll;
  assert.equal((await see(a)).results, null);
  assert.equal((await s.call('POST', '/api/app/w/waves/1/vote', { body: { option: 0 } })).status, 401);
  const r = (await s.call('POST', '/api/app/w/waves/1/vote', { token: a, body: { option: 1 } })).data;
  assert.deepEqual([r.voted, r.results, r.total], [1, [0, 1], 1]);
  await s.call('POST', '/api/app/w/waves/1/vote', { token: a, body: { option: 0 } });
  await s.call('POST', '/api/app/w/waves/1/vote', { token: b, body: { option: 0 } });
  assert.deepEqual((await see(a)).results, [2, 0]); assert.deepEqual((await see(me)).results, [2, 0], 'its maker sees them');
  for (const option of [2, -1, 0.5, 'x']) assert.equal((await s.call('POST', '/api/app/w/waves/1/vote', { token: a, body: { option } })).status, 400);
  assert.equal((await s.call('POST', '/api/app/w/waves/2/vote', { token: a, body: { option: 0 } })).status, 400);
});

run('tagging: respects who may mention you, tells people once, and anyone can take themselves off', async (s) => {
  const me = await s.person(10); const a = await s.person(11); await s.person(12); await s.person(13);
  s.db.seed('app_wave_settings', [{ account_id: 12, mentions: 'none' }]);
  s.db.seed('app_message_blocks', [{ blocker_id: 13, blocked_id: 10 }]);
  s.wave(1, 10);
  await s.call('PATCH', '/api/app/w/waves/1', { token: me, body: { people: [11, 12, 13, 10] } });
  assert.deepEqual(s.db.rows('app_waves')[0].people, [11]);
  await s.call('PATCH', '/api/app/w/waves/1', { token: me, body: { people: [11] } });
  assert.equal(s.db.rows('app_alerts').filter((x) => x.listener_id === 11).length, 1);
  assert.deepEqual((await s.call('GET', '/api/app/w/waves/1')).data.wave.people.map((p) => p.id), [11]);
  assert.deepEqual((await s.call('GET', '/api/app/w/tagged/11')).data.waves.map((w) => w.id), [1]);
  await s.call('DELETE', '/api/app/w/waves/1/tagged', { token: a });
  assert.equal((await s.call('GET', '/api/app/w/waves/1')).data.wave.people, undefined);
});

run('hashtags: follow, unfollow, and followed ones come up in For You with the reason', async (s) => {
  const me = await s.person(10); await s.person(11);
  s.wave(1, 11, { tags: ['جدة'], created_at: new Date().toISOString() });
  assert.equal((await s.call('PUT', '/api/app/w/tags/' + encodeURIComponent('جدة') + '/follow', { token: me })).status, 200);
  assert.deepEqual((await s.call('GET', '/api/app/w/tags/' + encodeURIComponent('جدة') + '/follow', { token: me })).data, { following: true, followers: 1 });
  assert.deepEqual((await s.call('GET', '/api/app/w/tags/following', { token: me })).data.tags, ['جدة']);
  const feed = (await s.call('GET', '/api/app/w/feed?tab=foryou', { token: me })).data.waves;
  assert.ok(feed.find((w) => w.id === 1).why.includes('tag:جدة'));
  await s.call('DELETE', '/api/app/w/tags/' + encodeURIComponent('جدة') + '/follow', { token: me });
  assert.equal((await s.call('GET', '/api/app/w/tags/' + encodeURIComponent('جدة') + '/follow', { token: me })).data.following, false);
  assert.equal((await s.call('PUT', '/api/app/w/tags/' + encodeURIComponent('a b,c') + '/follow', { token: me })).status, 400);
});
