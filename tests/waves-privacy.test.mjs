// What a private account, a block and a setting keep back, checked on the server itself; and that nothing goes
// out unchecked by another door.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const old = (days) => new Date(Date.now() - days * 864e5).toISOString();
const wave = (s, id) => s.db.rows('app_waves').find((w) => Number(w.id) === id);
// The decision model, answering what each test wants of the words it's shown.
const model = (s, of) => { s.env.AI = { run: async (_, { state, questions }) => ({ answers: Object.fromEntries(Object.keys(questions).map((k) => [k, { noul: k === 'w_drugs' ? of(state.text || '') : 0 }])) }) }; };

run('a wave deleted while it was being checked comes back to the check, not straight out', async (s) => {
  const me = await s.person(10); const other = await s.person(11);
  s.wave(1, 10, { status: 'removed', removed_at: old(1), created_at: old(2), check_rules: null, content_checked_at: null });
  s.wave(2, 10, { status: 'removed', removed_at: old(1), created_at: old(2), check_rules: 'cover', content_checked_at: old(2) });
  for (const id of [1, 2]) {
    assert.equal((await s.call('POST', `/api/app/w/waves/${id}/restore`, { token: me })).status, 200);
    assert.equal(wave(s, id).status, 'checking', 'held until it has passed');
    assert.equal(wave(s, id).content_checked_at, null, 'the workflow looks at it');
    assert.equal((await s.call('GET', `/api/app/w/waves/${id}`, { token: other })).status, 404);
  }
  await s.passGate();
  assert.equal(wave(s, 1).status, 'live');
});
run('a wave that had passed comes straight back', async (s) => {
  const me = await s.person(10);
  s.wave(1, 10, { status: 'removed', removed_at: old(1), created_at: old(9), check_rules: 'ok', content_checked_at: old(9) });
  s.wave(2, 10, { kind: 'photo', status: 'removed', removed_at: old(1), created_at: old(9), check_rules: 'ok' });
  for (const id of [1, 2]) { await s.call('POST', `/api/app/w/waves/${id}/restore`, { token: me }); assert.equal(wave(s, id).status, 'live'); }
});
run('a cancelled scheduled wave that was never checked is checked when it comes back', async (s) => {
  const me = await s.person(10);
  s.wave(1, 10, { kind: 'photo', video_path: 'waves/10/a.jpg', status: 'scheduled', publish_at: old(-1), check_rules: null, created_at: old(1) });
  await s.call('DELETE', '/api/app/w/scheduled/1', { token: me });
  await s.call('POST', '/api/app/w/waves/1/restore', { token: me });
  assert.equal(wave(s, 1).status, 'checking');
});

run('words changed after posting are looked at like the first ones', async (s) => {
  const me = await s.person(10);
  model(s, (t) => (t.includes('bad') ? 0.97 : t.includes('doubt') ? 0.6 : 0));
  s.wave(1, 10, { check_rules: 'ok', content_checked_at: old(1), caption: 'fine' });
  for (const body of [{ caption: 'bad thing' }, { title: 'bad' }, { alt: 'bad' }, { location: 'bad' }]) {
    assert.equal((await s.call('PATCH', '/api/app/w/waves/1', { token: me, body })).status, 400, JSON.stringify(body));
  }
  assert.equal((await s.call('PATCH', '/api/app/w/manage', { token: me, body: { ids: [1], alt: 'bad' } })).status, 400);
  assert.deepEqual([wave(s, 1).caption, wave(s, 1).status, wave(s, 1).title], ['fine', 'live', '']);
  assert.equal((await s.call('PATCH', '/api/app/w/waves/1', { token: me, body: { caption: 'all good #new' } })).status, 200);
  assert.deepEqual([wave(s, 1).caption, wave(s, 1).status], ['all good #new', 'live']);
  assert.equal((await s.call('PATCH', '/api/app/w/waves/1', { token: me, body: { caption: 'doubt' } })).status, 200);
  assert.equal(wave(s, 1).status, 'review', 'a doubtful one waits for a person');
});
run('a hidden wave given doubtful words is held when it is shown again', async (s) => {
  const me = await s.person(10);
  model(s, (t) => (t.includes('doubt') ? 0.6 : 0));
  s.wave(1, 10, { check_rules: 'ok', content_checked_at: old(1), status: 'hidden' });
  await s.call('PATCH', '/api/app/w/waves/1', { token: me, body: { caption: 'doubt' } });
  await s.call('PATCH', '/api/app/w/waves/1', { token: me, body: { hidden: false } });
  assert.equal(wave(s, 1).status, 'review');
});
run('someone newly mentioned by an edit is told, once, and only if they take mentions', async (s) => {
  const me = await s.person(10); await s.person(11); await s.person(12); await s.person(13);
  s.db.seed('app_wave_settings', [{ account_id: 13, mentions: 'none' }]);
  s.wave(1, 10, { check_rules: 'ok', caption: 'hi @p11' });
  await s.call('PATCH', '/api/app/w/waves/1', { token: me, body: { caption: 'hi @p11 and @p12 @p13' } });
  assert.deepEqual(s.db.rows('app_alerts').map((a) => a.listener_id), [12]);
  s.wave(2, 10, { check_rules: 'ok', visibility: 'me' });
  await s.call('PATCH', '/api/app/w/waves/2', { token: me, body: { caption: '@p12' } });
  assert.equal(s.db.rows('app_alerts').length, 1, 'nobody can open one that is only yours');
});

const closed = async (s) => {
  const owner = await s.person(10, { bio: 'secret', city: 'Riyadh' }); const fan = await s.person(11); const other = await s.person(12);
  s.db.seed('app_wave_settings', [{ account_id: 10, private: true }]);
  s.db.seed('app_people_follows', [{ follower_id: 11, followee_id: 10 }]);
  s.db.seed('app_likes', [{ listener_id: 10, item_id: 5 }]); s.db.seed('app_reposts', [{ listener_id: 10, track_id: 6 }]);
  s.db.seed('app_playlists', [{ id: 3, listener_id: 10, name: 'Night drive', on_profile: 1 }]); s.db.seed('app_playlist_items', [{ playlist_id: 3, item_id: 5, position: 1 }]);
  s.db.seed('app_artists', [{ id: 40, account_id: 10, listener_page: 1, name: 'Person 10', published: 1 }]);
  s.db.seed('app_wave_collections', [{ id: 7, account_id: 10, name: 'Mine', is_public: true }]);
  s.db.seed('app_wave_playlists', [{ id: 8, account_id: 10, artist_id: null, name: 'Series' }]);
  return { owner, fan, other };
};
run('a private account gives strangers its name, picture and numbers, and nothing else', async (s) => {
  const { owner, fan, other } = await closed(s);
  s.db.seed('app_artists', [{ id: 90, name: 'B', published: 1, account_id: null, listener_page: 0 }]); s.db.seed('app_tracks', [5, 6].map((id) => ({ id, artist_id: 90, title: 's' + id, published: 1, private: 0, media_url: '/media/audio/' + id + '.m4a' })));
  for (const token of [other, undefined]) {
    const x = (await s.call('GET', '/api/app/s/person/10', { token }));
    if (x.status === 200) assert.deepEqual([x.data.bio, x.data.city, x.data.spotlight, x.data.likes, x.data.reposts, x.data.plays], ['', '', [], [], [], {}]);
    const p = (await s.call('GET', '/api/app/people/10', { token })).data;
    assert.equal(p.person.name, 'Person 10'); assert.deepEqual(p.playlists, []); assert.equal(p.person.uploadsPage, 0);
    assert.deepEqual((await s.call('GET', '/api/app/playlists/search?q=night', { token })).data.playlists, []);
    assert.equal((await s.call('GET', '/api/app/playlists/public/3', { token })).status, 404);
  }
  assert.equal((await s.call('GET', '/api/app/w/collections/7', { token: other })).status, 404);
  assert.equal((await s.call('GET', '/api/app/w/playlists/8', { token: other })).status, 404);
  for (const token of [fan, owner]) {
    const x = (await s.call('GET', '/api/app/s/person/10', { token })).data;
    assert.deepEqual([x.bio, x.city, x.likes, x.reposts], ['secret', 'Riyadh', [5], [6]]);
    const p = (await s.call('GET', '/api/app/people/10', { token })).data;
    assert.equal(p.playlists.length, 1); assert.equal(p.person.uploadsPage, 40);
    assert.equal((await s.call('GET', '/api/app/playlists/search?q=night', { token })).data.playlists.length, 1);
    assert.equal((await s.call('GET', '/api/app/playlists/public/3', { token })).status, 200);
    assert.equal((await s.call('GET', '/api/app/w/collections/7', { token })).status, 200);
    assert.equal((await s.call('GET', '/api/app/w/playlists/8', { token })).status, 200);
  }
});
run('a follower of the page a private account runs is let in too', async (s) => {
  const { other } = await closed(s);
  s.db.seed('app_artists', [{ id: 41, account_id: 10, listener_page: 0, name: 'Star', published: 1 }]); s.db.seed('app_follows', [{ listener_id: 12, artist_id: 41 }]);
  assert.equal((await s.call('GET', '/api/app/people/10', { token: other })).data.playlists.length, 1);
});
run('playlists of someone who blocked you are not found by search or number', async (s) => {
  await s.person(10); const me = await s.person(11);
  s.db.seed('app_playlists', [{ id: 3, listener_id: 10, name: 'Night drive', on_profile: 1 }]);
  s.db.seed('app_message_blocks', [{ blocker_id: 10, blocked_id: 11 }]);
  assert.deepEqual((await s.call('GET', '/api/app/playlists/search?q=night', { token: me })).data.playlists, []);
  assert.equal((await s.call('GET', '/api/app/playlists/public/3', { token: me })).status, 404);
});

run('a read of blocks or privacy that fails once is asked again; failing twice, nothing is shown', async (s) => {
  await s.person(10); const me = await s.person(11);
  s.wave(1, 10); s.db.seed('app_message_blocks', [{ blocker_id: 10, blocked_id: 11 }]);
  s.wave(2, 12); await s.person(12); s.db.seed('app_wave_settings', [{ account_id: 12, private: true }]);
  for (const [id, table] of [[1, 'app_message_blocks'], [2, 'app_wave_settings'], [2, 'app_paused']]) {
    s.db.failing.set(table, 1);
    assert.equal((await s.call('GET', '/api/app/w/waves/' + id, { token: me })).status, 404, table + ' once');
    s.db.failing.set(table, 99);
    const r = await s.call('GET', '/api/app/w/waves/' + id, { token: me });
    assert.notEqual(r.status, 200, table + ' down'); assert.ok(!r.data?.wave);
    s.db.failing.delete(table);
  }
  s.wave(3, 13); await s.person(13);
  s.db.failing.set('app_message_blocks', 1);
  assert.equal((await s.call('GET', '/api/app/w/waves/3', { token: me })).status, 200, 'one bad moment is not a refusal');
});
run('following and messaging hold when blocks or privacy cannot be read', async (s) => {
  await s.person(10); const me = await s.person(11);
  s.db.seed('app_message_blocks', [{ blocker_id: 10, blocked_id: 11 }]);
  s.db.failing.set('app_message_blocks', 99);
  assert.ok((await s.call('PUT', '/api/app/people/10/follow', { token: me })).status >= 400);
  assert.ok((await s.call('POST', '/api/app/s/messages/10', { token: me, body: { body: 'hi' } })).status >= 400);
  s.db.failing.delete('app_message_blocks');
  await s.person(12); s.db.seed('app_wave_settings', [{ account_id: 12, private: true }]);
  s.db.failing.set('app_wave_settings', 99);
  assert.ok((await s.call('PUT', '/api/app/people/12/follow', { token: me })).status >= 400);
  const l = await s.call('GET', '/api/app/people/12/followers', { token: me });
  assert.ok(l.status >= 400 || l.data.hidden);
  assert.equal(s.db.rows('app_people_follows').length, 0); assert.equal(s.db.rows('app_messages').length, 0);
});

run('a story mention tells only people who take mentions from you, by the name the server knows', async (s) => {
  const me = await s.person(10); await s.person(11); await s.person(12); await s.person(13);
  s.db.seed('app_wave_settings', [{ account_id: 11, mentions: 'none' }, { account_id: 12, mentions: 'followers' }]);
  const stickers = [11, 12, 13].map((n) => ({ type: 'mention', username: 'p' + n, x: 0.5, y: 0.5 }));
  await s.call('POST', '/api/app/w/stories', { token: me, body: { media: 'waves/10/a.jpg', stickers } });
  assert.deepEqual(s.db.rows('app_alerts').map((a) => a.listener_id), [13]);
  const id = s.db.rows('app_stories')[0].id; s.db.rows('app_stories')[0].stickers = [];
  await s.call('PATCH', '/api/app/w/stories/' + id, { token: me, body: { mention: { id: 11, username: 'p11' } } });
  assert.deepEqual(s.db.rows('app_alerts').map((a) => a.listener_id), [13]);
  await s.call('PATCH', '/api/app/w/stories/' + id, { token: me, body: { mention: { id: 13, username: 'someoneelse' } } });
  assert.equal(s.db.rows('app_stories')[0].stickers.find((k) => k.id === 13).username, 'p13');
});

run('activity shows mentions of your exact name, on waves you may see', async (s) => {
  const me = await s.person(10, { username: 'sam' }); await s.person(11, { username: 'samuel' }); await s.person(12); await s.person(13);
  s.wave(1, 12); s.wave(2, 13); s.db.seed('app_wave_settings', [{ account_id: 13, private: true }]);
  s.db.seed('app_wave_comments', [{ id: 1, wave_id: 1, account_id: 12, body: 'hey @samuel' }, { id: 2, wave_id: 1, account_id: 12, body: 'hey @Sam!' }, { id: 3, wave_id: 2, account_id: 13, body: 'private @sam' }, { id: 4, wave_id: 1, account_id: 10, body: 'mine' }]);
  const items = (await s.call('GET', '/api/app/w/activity', { token: me })).data.items.filter((x) => x.kind === 'mention');
  assert.deepEqual(items.map((x) => x.commentId), [2]);
});
run('an artist is found in activity by the name their page goes by', async (s) => {
  const me = await s.person(10); await s.person(12); s.wave(1, 12);
  s.db.seed('app_artists', [{ id: 9, account_id: 10, listener_page: 0, name: 'Star', username: 'star', wave_username: 'starry', published: 1 }]);
  s.db.seed('app_wave_comments', [{ id: 1, wave_id: 1, account_id: 12, body: '@starry wow' }]);
  assert.equal((await s.call('GET', '/api/app/w/activity', { token: me })).data.items.filter((x) => x.kind === 'mention').length, 1);
});

run('an underscore in a name stands for itself', async (s) => {
  const me = await s.person(10); await s.person(11, { username: 'aXb' }); await s.person(12, { username: 'a_b' });
  assert.equal((await s.call('GET', '/api/app/w/profile/user/a_b', { token: me })).data.id, 12);
  s.wave(1, 10);
  await s.call('POST', '/api/app/w/waves/1/comments', { token: me, body: { body: 'hi @a_b' } });
  assert.deepEqual(s.db.rows('app_alerts').map((a) => a.listener_id), [12]);
  s.wave(2, 10, { status: 'checking', caption: '@a_b' }); await s.passGate();
  assert.deepEqual(s.db.rows('app_alerts').filter((a) => a.link === '/wave?id=2').map((a) => a.listener_id), [12]);
});

run('live numbers follow who may see the wave', async (s) => {
  const { fan, other, owner } = await closed(s);
  s.wave(1, 10); await s.person(13); s.wave(2, 13, { visibility: 'followers' }); s.wave(3, 13, { visibility: 'friends' });
  s.db.seed('app_people_follows', [{ follower_id: 11, followee_id: 13 }]); s.db.seed('app_close_friends', [{ owner_id: 13, friend_id: 11 }]);
  const ids = async (token) => (await s.call('GET', '/api/app/w/numbers?ids=1,2,3', { token })).data.waves.map((w) => w.id).sort();
  assert.deepEqual(await ids(other), []);
  assert.deepEqual(await ids(fan), [1, 2, 3]);
  assert.deepEqual(await ids(owner), [1]);
});

run('the same post tried twice is one wave', async (s) => {
  const me = await s.person(10); const other = await s.person(11); const key = 'abcdef123456xyz';
  const post = (token, extra = {}) => s.call('POST', '/api/app/w/waves', { token, body: { video: `waves/${token === me ? 10 : 11}/a.jpg`, caption: 'hi', key, ...extra } });
  assert.ok((await s.call('POST', '/api/app/w/upload', { token: me, body: { ext: 'jpg', key } })).data.video);
  const a = await post(me); const b = await post(me);
  assert.equal(a.data.wave.id, b.data.wave.id); assert.equal(s.db.rows('app_waves').length, 1);
  const up = (await s.call('POST', '/api/app/w/upload', { token: me, body: { ext: 'jpg', key } })).data;
  assert.equal(up.posted.id, a.data.wave.id); assert.equal(up.video, undefined, 'nothing is sent again');
  await post(other); assert.equal(s.db.rows('app_waves').length, 2, 'someone else’s number is their own');
  await post(me, { key: undefined }); await post(me, { key: undefined }); assert.equal(s.db.rows('app_waves').length, 4, 'older apps send none');
  await s.call('DELETE', '/api/app/w/waves/' + a.data.wave.id, { token: me });
  assert.notEqual((await post(me)).data.wave.id, a.data.wave.id);
});
run('the same post twice at once is one wave', async (s) => {
  const me = await s.person(10); const body = { video: 'waves/10/a.jpg', key: 'abcdef123456xyz' };
  const both = await Promise.all([1, 2].map(() => s.call('POST', '/api/app/w/waves', { token: me, body })));
  assert.deepEqual(both.map((r) => r.status), [200, 200]); assert.equal(both[0].data.wave.id, both[1].data.wave.id); assert.equal(s.db.rows('app_waves').length, 1);
});
run('a story for followers is seen by followers only', async (s) => {
  const me = await s.person(10); const fan = await s.person(11); const other = await s.person(12);
  s.db.seed('app_people_follows', [{ follower_id: 11, followee_id: 10 }]);
  await s.call('POST', '/api/app/w/stories', { token: me, body: { media: 'waves/10/a.jpg', audience: 'followers', stickers: [11, 12].map((n) => ({ type: 'mention', username: 'p' + n, x: 0.5, y: 0.5 })) } });
  const see = async (token) => (await s.call('GET', '/api/app/w/stories/of/person/10', { token })).data.groups.length;
  assert.deepEqual([await see(fan), await see(other), await see(me)], [1, 0, 1]);
  assert.deepEqual(s.db.rows('app_alerts').map((a) => a.listener_id), [11]);
});

run('someone blocked, either way, can’t be put on a story: not when it’s posted, nor from its menu after', async (s) => {
  const me = await s.person(10, { name: 'Me', username: 'p10' }); await s.person(11, { name: 'A', username: 'p11' }); await s.person(12, { name: 'B', username: 'p12' }); await s.person(13, { name: 'C', username: 'p13' });
  s.db.seed('app_message_blocks', [{ blocker_id: 11, blocked_id: 10 }, { blocker_id: 10, blocked_id: 12 }]);
  const r = await s.call('POST', '/api/app/w/stories', { token: me, body: { media: 'waves/10/a.jpg', stickers: [11, 12, 13].map((n) => ({ type: 'mention', username: 'p' + n, x: 0.5, y: 0.5 })) } });
  assert.equal(r.status < 300, true); const story = () => s.db.rows('app_stories')[0]; const on = () => (story().stickers || []).filter((k) => k.type === 'mention').map((k) => k.id);
  assert.deepEqual(on(), [13]);
  assert.equal((await s.call('PATCH', '/api/app/w/stories/' + story().id, { token: me, body: { mention: { id: 11 } } })).status, 404); assert.deepEqual(on(), [13]);
});
