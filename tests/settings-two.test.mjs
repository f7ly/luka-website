// Settings with two accounts: one changes it, the other sees what came of it. All of it decided by the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const now = () => new Date().toISOString();
async function two() {
  const s = setup(); const t = {}; for (const [id, name] of [[7, 'guest'], [8, 'other'], [9, 'maker']]) t[id] = await s.person(id, { name, username: name });
  const get = async (p, who) => (await s.call('GET', p, who ? { token: t[who] } : {})).data; const send = (m, p, who, body = {}) => s.call(m, p, { token: t[who], body });
  const set = async (who, patch) => { const r = await send('PATCH', '/api/app/w/settings', who, patch); assert.equal(r.status, 200); return r.data.settings; };
  const wave = (id, by, more = {}) => s.db.rowsOf('app_waves').push({ id, kind: 'video', account_id: by, artist_id: null, video_path: `waves/${by}/v${id}.mp4`, poster_path: `waves/${by}/v${id}.jpg`, status: 'live', visibility: 'everyone', explore: true, caption: 'w' + id, likes: 5, views: 9, comments: 0, saves: 0, shares: 0, created_at: now(), ...more });
  return { s, get, send, set, wave };
}

test('how many liked it: only for its maker once they hide it, everywhere it was shown', async () => {
  const { s, get, send, set, wave } = await two();
  try {
    wave(1, 9); assert.equal((await get('/api/app/w/waves/1', 7)).wave.likes, 5);
    await set(9, { hide_likes: true });
    const w = (await get('/api/app/w/waves/1', 7)).wave; assert.equal(w.likes, 0); assert.equal(w.likesHidden, true);
    assert.equal((await get('/api/app/w/numbers?ids=1', 7)).waves[0].likes, 0); assert.equal((await send('POST', '/api/app/w/waves/1/like', 7)).data.likes, 0);
    assert.equal((await get('/api/app/w/waves/1')).wave.likes, 0, 'signed out'); assert.ok((await get('/api/app/w/waves/1', 9)).wave.likes >= 5, 'its maker'); assert.equal((await get('/api/app/w/waves/1', 9)).wave.likesHidden, undefined);
    await set(9, { hide_likes: false }); assert.ok((await get('/api/app/w/waves/1', 7)).wave.likes >= 5);
  } finally { s.done(); }
});

test('“Followers” for mentions and tags means the people who follow you, not the ones you follow', async () => {
  const { s, send, set, wave } = await two();
  try {
    wave(1, 7); await set(9, { mentions: 'followers', tags: 'followers' });
    const told = () => s.db.rows('app_alerts').filter((a) => Number(a.listener_id) === 9 && /mentioned|tagged/.test(a.title)).length;
    s.db.seed('app_people_follows', [{ follower_id: 9, followee_id: 7, created_at: now() }]);
    await send('POST', '/api/app/w/waves/1/comments', 7, { body: 'hey @maker' }); assert.equal(told(), 0, 'the maker follows them: not the same thing');
    await send('PATCH', '/api/app/w/waves/1', 7, { people: [9] }); assert.equal(s.db.rowsOf('app_waves')[0].people, null);
    s.db.seed('app_people_follows', [{ follower_id: 7, followee_id: 9, created_at: now() }]);
    await send('POST', '/api/app/w/waves/1/comments', 7, { body: 'again @maker' }); assert.equal(told(), 1);
    await send('PATCH', '/api/app/w/waves/1', 7, { people: [9] }); assert.deepEqual(s.db.rowsOf('app_waves')[0].people, [9]);
  } finally { s.done(); }
});

test('asked before a tag shows: nobody else sees it until yes; no takes it off; nobody can say it for them', async () => {
  const { s, get, send, set, wave } = await two();
  try {
    wave(1, 7); await set(9, { tag_approval: true });
    await send('PATCH', '/api/app/w/waves/1', 7, { people: [9, 8] });
    let w = (await get('/api/app/w/waves/1', 8)).wave; assert.deepEqual(w.people.map((p) => p.id), [8]); assert.equal(w.peopleAsked, undefined); assert.equal(w.askedToTag, undefined);
    assert.equal((await get('/api/app/w/waves/1', 9)).wave.askedToTag, true); assert.deepEqual((await get('/api/app/w/waves/1', 7)).wave.peopleAsked.map((p) => p.id), [9]);
    assert.equal((await get('/api/app/w/tagged/9', 8)).waves.length, 0); assert.ok(s.db.rows('app_alerts').some((a) => Number(a.listener_id) === 9 && /wants to tag you/.test(a.body)));
    assert.equal((await send('POST', '/api/app/w/waves/1/tagged', 8)).status, 404); assert.equal((await send('POST', '/api/app/w/waves/1/tagged', 9)).status, 200);
    w = (await get('/api/app/w/waves/1', 8)).wave; assert.deepEqual(w.people.map((p) => p.id).sort(), [8, 9]); assert.equal((await get('/api/app/w/tagged/9', 8)).waves.length, 1);
    // Changing its words later doesn't ask again.
    await send('PATCH', '/api/app/w/waves/1', 7, { people: [9, 8] }); assert.deepEqual([...s.db.rowsOf('app_waves')[0].people].sort(), [8, 9]); assert.equal(s.db.rowsOf('app_waves')[0].people_asked, null);
    await send('DELETE', '/api/app/w/waves/1/tagged', 9); await send('PATCH', '/api/app/w/waves/1', 7, { people: [9] }); await send('DELETE', '/api/app/w/waves/1/tagged', 9);
    assert.equal(s.db.rowsOf('app_waves')[0].people_asked, null); assert.equal((await get('/api/app/w/waves/1', 9)).wave.askedToTag, undefined);
    await set(9, { tags: 'none' }); await send('PATCH', '/api/app/w/waves/1', 7, { people: [9] }); assert.equal(s.db.rowsOf('app_waves')[0].people_asked, null);
  } finally { s.done(); }
});

test('muted: stories, chats and groups in one list, only your own', async () => {
  const { s, get, send } = await two();
  try {
    assert.equal((await send('POST', '/api/app/w/stories/mute/p9', 7)).status, 200); s.db.seed('app_message_marks', [{ listener_id: 7, other_id: 8, muted: true }]);
    s.db.seed('app_groups', [{ id: 3, name: 'G' }, { id: 4, name: 'H' }]); s.db.seed('app_group_members', [{ group_id: 3, account_id: 7, muted: true }, { group_id: 4, account_id: 7, muted: false }]);
    const m = await get('/api/app/w/muted', 7); assert.deepEqual([m.stories.map((x) => x.key), m.chats.map((x) => x.id), m.groups.map((x) => x.name)], [['p9'], [8], ['G']]);
    const none = await get('/api/app/w/muted', 8); assert.equal(none.stories.length + none.chats.length + none.groups.length, 0); assert.equal((await s.call('GET', '/api/app/w/muted')).status, 401);
  } finally { s.done(); }
});

test('what’s picked in the app is kept with the account, and only what belongs there', async () => {
  const { s, get, set } = await two();
  try {
    await set(7, { app_prefs: { flags: { autoplay: false, 'bad key!': true, x1: 'no' }, lang: 'ar', size: 9, fade: 4, quiet: { from: 23, to: 7 }, extra: 'x' } });
    assert.deepEqual((await get('/api/app/w/settings', 7)).settings.app_prefs, { flags: { autoplay: false }, lang: 'ar', fade: 4, quiet: { from: 23, to: 7 } });
    assert.deepEqual((await get('/api/app/w/settings', 9)).settings.app_prefs, {});
  } finally { s.done(); }
});

test('every choice on the settings page is saved and read back', async () => {
  const { s, get, set } = await two();
  try {
    const all = { private: true, comments: 'followers', mentions: 'none', messages: 'fans', duets: 'none', story_replies: 'off', story_archive: false, story_reshare: false, story_send_on: false, downloads: false, show_liked: true, show_likes: false, filter_words: ['a'], filter_spam: false, show_following: false, viewer_history: true, read_status: false, show_active: false, safe_mode: false, group_adds: 'known', hide_unwanted: false, feed_words: ['b'], suggest_me: false, hide_likes: true, tags: 'none', tag_approval: true };
    for (const [k, v] of Object.entries(all)) await set(7, { [k]: v });
    const got = (await get('/api/app/w/settings', 7)).settings; for (const [k, v] of Object.entries(all)) assert.deepEqual(got[k], v, k);
    const before = (await get('/api/app/w/settings', 8)).settings; assert.equal(before.private, false);
  } finally { s.done(); }
});
