// Every choice in Settings does what it says: one account picks it, another one sees what came of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const now = () => new Date().toISOString();
/** 9 picks; 7 follows them; 8 doesn't; 9 follows 6. */
async function four() {
  const s = setup(); const t = {}; for (const [id, name] of [[6, 'friend'], [7, 'fan'], [8, 'stranger'], [9, 'maker']]) t[id] = await s.person(id, { name, username: name });
  s.db.seed('app_people_follows', [{ follower_id: 7, followee_id: 9, created_at: now() }, { follower_id: 9, followee_id: 6, created_at: now() }]);
  const ask = (m, p, who, body) => s.call(m, p, { token: who ? t[who] : undefined, ...(m === 'GET' ? {} : { body: body || {} }) });
  const get = async (p, who) => (await ask('GET', p, who)).data;
  const set = async (patch) => assert.equal((await ask('PATCH', '/api/app/w/settings', 9, patch)).status, 200);
  const wave = (id, by, more = {}) => s.db.rowsOf('app_waves').push({ id, kind: 'video', account_id: by, artist_id: null, video_path: `waves/${by}/v${id}.mp4`, poster_path: `waves/${by}/v${id}.jpg`, status: 'live', visibility: 'everyone', explore: true, caption: 'w' + id, likes: 5, views: 9, comments: 0, saves: 0, shares: 0, created_at: now(), ...more });
  return { s, ask, get, set, wave };
}
const run = (name, body) => test(name, async () => { const w = await four(); try { await body(w); } finally { w.s.done(); } });

run('who can comment: everyone, followers, no one', async ({ ask, set, wave }) => {
  wave(1, 9); const say = async (who) => (await ask('POST', '/api/app/w/waves/1/comments', who, { body: 'hello ' + Math.random() })).status;
  assert.deepEqual([await say(7), await say(8)], [200, 200]);
  await set({ comments: 'followers' }); assert.equal(await say(7), 200); assert.notEqual(await say(8), 200);
  await set({ comments: 'off' }); assert.notEqual(await say(7), 200); assert.notEqual(await say(8), 200);
});

run('who can send a message: everyone, followers, no one; whom I follow always can', async ({ ask, set }) => {
  const write = async (who) => (await ask('POST', '/api/app/s/messages/9', who, { body: 'hi' })).status;
  assert.equal(await write(8), 200);
  await set({ messages: 'followers' }); assert.equal(await write(6), 200, 'whom they follow');
  const w = await four(); try { await w.set({ messages: 'fans' }); assert.equal((await w.ask('POST', '/api/app/s/messages/9', 7, { body: 'hi' })).status, 200); assert.equal((await w.ask('POST', '/api/app/s/messages/9', 8, { body: 'hi' })).status, 403);
    await w.set({ messages: 'followers' }); assert.equal((await w.ask('POST', '/api/app/s/messages/9', 8, { body: 'hi' })).status, 403); } finally { w.s.done(); }
});

run('a private account: its waves and lists only for who follows it, everywhere', async ({ get, set, wave }) => {
  wave(1, 9); await set({ private: true });
  for (const who of [8, 0]) {
    assert.equal((await get('/api/app/w/waves/1', who)).wave, undefined, 'the wave itself');
    assert.equal(((await get('/api/app/w/profile/person/9', who)).waves || []).length, 0);
    assert.deepEqual([(await get('/api/app/people/9/followers', who)).people, (await get('/api/app/people/9/following', who)).people], [[], []]);
    assert.ok(!((await get('/api/app/w/feed', who)).waves || []).some((w) => w.id === 1));
  }
  assert.equal((await get('/api/app/w/waves/1', 7)).wave.id, 1); assert.equal((await get('/api/app/people/9/followers', 7)).people.length, 1);
});

run('whom I follow and what I liked: only mine when I say so', async ({ s, get, set, wave }) => {
  wave(1, 6); s.db.seed('app_wave_likes', [{ wave_id: 1, account_id: 9, created_at: now() }]);
  await set({ show_following: true, show_liked: true });
  assert.equal((await get('/api/app/people/9/following', 7)).people.length, 1); assert.equal((await get('/api/app/w/profile/person/9?part=liked', 7)).waves.length, 1);
  await set({ show_following: false, show_liked: false });
  assert.equal((await get('/api/app/people/9/following', 7)).people.length, 0); assert.equal((await get('/api/app/w/profile/person/9?part=liked', 7)).waves.length, 0);
  assert.equal((await get('/api/app/people/9/following', 9)).people.length, 1); assert.equal((await get('/api/app/w/profile/person/9?part=liked', 9)).waves.length, 1);
});

run('suggesting me to others stops', async ({ get, set, wave }) => {
  wave(1, 9); const there = async () => (await get('/api/app/w/suggested', 8)).people.some((p) => p.id === 9);
  assert.equal(await there(), true); await set({ suggest_me: false }); assert.equal(await there(), false);
});

run('saving a wave: allowed or not', async ({ get, set, wave }) => {
  wave(1, 9); assert.equal((await get('/api/app/w/waves/1', 7)).wave.allowDownload, true);
  await set({ downloads: false }); assert.equal((await get('/api/app/w/waves/1', 7)).wave.allowDownload, false);
});

run('words I don’t want in For You, and starting it again', async ({ s, get, set, wave }) => {
  wave(1, 6, { caption: 'Football tonight' }); wave(2, 6, { caption: 'music' }); const seen = async () => (await get('/api/app/w/feed', 9)).waves.map((w) => w.id).sort();
  assert.deepEqual(await seen(), [1, 2]); await set({ feed_words: ['football'] }); assert.deepEqual(await seen(), [2]);
  await set({ feed_reset: true }); assert.ok(s.db.rows('app_wave_settings').find((r) => Number(r.account_id) === 9).feed_reset_at);
});

run('words I filter in comments show only to who wrote them', async ({ ask, get, set, wave }) => {
  wave(1, 9); await set({ filter_words: ['silly'] });
  await ask('POST', '/api/app/w/waves/1/comments', 7, { body: 'how silly' });
  const has = async (who) => JSON.stringify(await get('/api/app/w/waves/1/comments', who)).includes('how silly');
  assert.equal(await has(8), false); assert.equal(await has(7), true);
});

run('seen: neither side knows once one of them turned it off', async ({ s, ask, get, set }) => {
  await ask('POST', '/api/app/s/messages/9', 6, { body: 'hi' }); await ask('POST', '/api/app/s/messages/6', 9, { body: 'yo' });
  await ask('POST', '/api/app/s/messages/9', 6, { body: 'again' }); s.db.rowsOf('app_messages').forEach((m) => { m.read_at = now(); });
  assert.ok((await get('/api/app/s/messages/9', 6)).seenAt);
  await set({ read_status: false }); assert.equal((await get('/api/app/s/messages/9', 6)).seenAt || null, null);
});

run('replies to my story: everyone, whom I follow, no one', async ({ s, ask, set }) => {
  s.db.seed('app_stories', [{ id: 5, account_id: 9, artist_id: null, kind: 'photo', media_path: 'waves/9/s.jpg', video_path: 'waves/9/s.jpg', poster_path: '', status: 'live', audience: 'everyone', visibility: 'everyone', allow_replies: true, created_at: now(), expires_at: new Date(Date.now() + 36e5).toISOString() }]);
  const reply = async (who) => (await ask('POST', '/api/app/w/stories/5/reply', who, { text: 'nice', body: 'nice' })).status;
  assert.equal(await reply(7), 200); await set({ story_replies: 'followers' }); assert.equal(await reply(6), 200); assert.equal(await reply(7), 403);
  await set({ story_replies: 'off' }); assert.equal(await reply(6), 403);
});

run('who can add me to a group', async ({ s, ask, set }) => {
  const inside = () => s.db.rows('app_group_members').filter((m) => Number(m.account_id) === 9).length;
  await ask('POST', '/api/app/s/groups', 8, { name: 'A', people: [9, 7] }); assert.equal(inside(), 1);
  await set({ group_adds: 'known' }); await ask('POST', '/api/app/s/groups', 8, { name: 'B', people: [9, 7] }); assert.equal(inside(), 1);
  await ask('POST', '/api/app/s/groups', 6, { name: 'C', people: [9, 7] }); assert.equal(inside(), 2);
});
