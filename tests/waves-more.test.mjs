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
  const seen = await s.call('GET', '/api/app/w/playlists/' + id, { token: other });
  assert.equal(seen.status, 404); assert.ok(!seen.data.waves && !seen.data.playlist, 'not even its name');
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

run('tagging: respects who may tag you, tells people once, and anyone can take themselves off', async (s) => {
  const me = await s.person(10); const a = await s.person(11); await s.person(12); await s.person(13);
  s.db.seed('app_wave_settings', [{ account_id: 12, tags: 'none' }]);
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

run('less of this: a maker, a sound or a hashtag stays out of For You until it is taken back', async (s) => {
  const me = await s.person(10); for (const i of [11, 12, 13, 14]) await s.person(i);
  s.wave(1, 11); s.wave(2, 12, { track_id: 5 }); s.wave(3, 13, { tags: ['cars'] }); s.wave(4, 14);
  const feed = async () => (await s.call('GET', '/api/app/w/feed?tab=foryou', { token: me })).data.waves.map((w) => w.id).sort();
  assert.deepEqual(await feed(), [1, 2, 3, 4]);
  for (const [kind, key] of [['person', 'p11'], ['sound', '5'], ['tag', 'cars']]) assert.equal((await s.call('PUT', '/api/app/w/less', { token: me, body: { kind, key, label: 'x' } })).status, 200);
  assert.deepEqual(await feed(), [4]);
  assert.equal((await s.call('GET', '/api/app/w/less', { token: me })).data.items.length, 3);
  s.db.rows('app_waves').find((w) => w.id === 3).poster_path = 'waves/13/a.jpg';
  assert.match((await s.call('GET', '/api/app/w/less', { token: me })).data.items.find((x) => x.kind === 'tag').avatar, /waves\/13\/a\.jpg$/);
  await s.call('DELETE', '/api/app/w/less', { token: me, body: { kind: 'person', key: 'p11' } });
  assert.deepEqual(await feed(), [1, 4]);
  for (const b of [{ kind: 'person', key: '11' }, { kind: 'x', key: 'p1' }, { kind: 'tag', key: 'a b' }]) assert.equal((await s.call('PUT', '/api/app/w/less', { token: me, body: b })).status, 400);
});

run('searches steer For You with their reason, count up, and can be cleared', async (s) => {
  const me = await s.person(10); await s.person(11); s.wave(1, 11, { caption: 'Night in Jeddah' });
  await s.call('POST', '/api/app/w/searched', { token: me, body: { q: '#Jeddah' } }); await s.call('POST', '/api/app/w/searched', { token: me, body: { q: 'jeddah' } });
  assert.deepEqual(s.db.rows('app_wave_searches').map((r) => [r.term, r.times]), [['jeddah', 2]]);
  assert.ok((await s.call('GET', '/api/app/w/feed?tab=foryou', { token: me })).data.waves[0].why.includes('searched:jeddah'));
  await s.call('DELETE', '/api/app/w/searched', { token: me }); assert.equal(s.db.rows('app_wave_searches').length, 0);
});

run('reposts: only what is for everyone and never your own; a page at a time; blocked and private ones stay out; the line moves live', async (s) => {
  const me = await s.person(10); const maker = await s.person(11); const others = []; for (let i = 20; i < 26; i++) others.push(await s.person(i));
  s.wave(1, 11); s.wave(2, 11, { visibility: 'followers' }); s.wave(3, 12); await s.person(12); s.db.seed('app_wave_settings', [{ account_id: 12, private: true }, { account_id: 25, private: true }]);
  s.db.seed('app_people_follows', [{ follower_id: 10, followee_id: 20 }, { follower_id: 10, followee_id: 11 }, { follower_id: 10, followee_id: 12 }]);
  const re = (t, id, method = 'POST') => s.call(method, `/api/app/w/waves/${id}/repost`, { token: t, body: {} });
  assert.equal((await re(maker, 1)).status, 403); assert.equal((await re(me, 2)).status, 403); assert.equal((await re(me, 3)).status, 403);
  assert.equal((await s.call('GET', '/api/app/w/waves/3', { token: me })).data.wave.noRepost, true);
  const line = async () => { const w = (await s.call('GET', '/api/app/w/numbers?ids=1', { token: me })).data.waves[0]; return [w.repostedCount, w.repostedBy.map((p) => p.id)]; };
  assert.deepEqual(await line(), [0, []]);
  for (const t of others) assert.equal((await re(t, 1)).status, 200);
  assert.deepEqual(await line(), [1, [20]]);
  s.db.seed('app_message_blocks', [{ blocker_id: 24, blocked_id: 10 }]);
  const page = async (q = '') => (await s.call('GET', '/api/app/w/waves/1/reposts' + q, { token: me })).data;
  const first = await page('?limit=3'); assert.deepEqual([first.total, first.following, first.items.length, first.more, first.items[0].person.id], [4, 1, 3, true, 20]);
  const next = await page('?skip=3&limit=3'); assert.deepEqual([next.items.length, next.more], [1, false]);
  await re(others[0], 1, 'DELETE'); assert.deepEqual(await line(), [0, []]);
});

run('likes and saves: tapped twice they count once, the answer has the numbers; who liked it is for its maker only', async (s) => {
  const maker = await s.person(11); const me = await s.person(10); const c = await s.person(12); s.wave(1, 11, { likes: 0, saves: 0 });
  const tap = async (what, method = 'POST', t = me) => (await s.call(method, `/api/app/w/waves/1/${what}`, { token: t })).data;
  assert.equal((await tap('like')).ok, true); await Promise.all([tap('like'), tap('like'), tap('save'), tap('save')]);
  assert.equal(s.db.rows('app_wave_likes').length, 1); assert.equal(s.db.rows('app_wave_saves').length, 1);
  assert.equal((await tap('like')).likes, 1); await tap('like', 'POST', c);
  assert.equal(s.db.rows('app_alerts').filter((x) => x.listener_id === 11).length, 2);
  assert.equal((await s.call('GET', '/api/app/w/waves/1/likers', { token: me })).status, 403);
  const r = (await s.call('GET', '/api/app/w/waves/1/likers?limit=1', { token: maker })).data; assert.deepEqual([r.total, r.items.length, r.more], [2, 1, true]);
  await tap('like', 'DELETE'); await tap('like', 'DELETE'); assert.equal((await tap('save', 'DELETE')).likes, 1); assert.equal(s.db.rows('app_wave_saves').length, 0);
});

run('replies to a repost stay under it, never in the comments; hearts, taking down, and who is told', async (s) => {
  await s.person(11); const a = await s.person(10); const b = await s.person(12); const c = await s.person(13); s.wave(1, 11);
  await s.call('POST', '/api/app/w/waves/1/repost', { token: a, body: {} });
  const say = (t, body, to) => s.call('POST', '/api/app/w/waves/1/reposts/10/replies', { token: t, body: { body, to } });
  const list = async (t) => (await s.call('GET', '/api/app/w/waves/1/reposts', { token: t })).data.items[0].replies;
  const one = (await say(b, 'Hi')).data.reply; assert.equal(one.to, null); assert.equal((await say(c, 'hu', 12)).data.reply.to.id, 12);
  assert.equal((await say(b, '')).status, 400); assert.equal((await say(b, 'x', 11)).status, 404, 'nobody there to answer');
  assert.deepEqual((await list(a)).map((r) => [r.body, r.person.id, r.to?.id || 0]), [['Hi', 12, 0], ['hu', 13, 12]]);
  assert.equal((await s.call('GET', '/api/app/w/waves/1/comments', { token: a })).data.comments.length, 0); assert.equal(s.db.rows('app_wave_comments').length, 0);
  assert.deepEqual(s.db.rows('app_alerts').filter((x) => /reply/.test(x.title)).map((x) => [x.listener_id, x.link]).sort(), [[10, '/wave?id=1&reposts=1'], [10, '/wave?id=1&reposts=1'], [12, '/wave?id=1&reposts=1']]);
  assert.deepEqual((await s.call('GET', '/api/app/w/activity', { token: a })).data.items.filter((x) => x.repost).map((x) => [x.kind, x.text]).sort(), [['reply', 'Hi'], ['reply', 'hu']]);
  await s.call('POST', `/api/app/w/reposts/replies/${one.id}/like`, { token: a }); assert.deepEqual([(await list(a))[0].likes, (await list(a))[0].liked, (await list(b))[0].liked], [1, true, false]);
  assert.equal((await s.call('DELETE', `/api/app/w/reposts/replies/${one.id}`, { token: c })).status, 403);
  assert.equal((await s.call('DELETE', `/api/app/w/reposts/replies/${one.id}`, { token: a })).status, 200); assert.equal((await list(a)).length, 1);
});

run('a private account shows nothing but who it is until you follow it, an artist too', async (s) => {
  const star = await s.person(11, { bio: 'about me' }); const me = await s.person(10); const fan = await s.person(12); const at = new Date().toISOString(), later = new Date(Date.now() + 36e5).toISOString();
  s.db.seed('app_artists', [{ id: 5, name: 'Star', username: 'star', account_id: 11, listener_page: 0, published: 1, bio: 'about me' }]);
  s.wave(1, 11, { artist_id: 5 }); s.db.seed('app_follows', [{ listener_id: 12, artist_id: 5, created_at: at }]);
  s.db.seed('app_stories', [{ id: 7, account_id: 11, artist_id: 5, kind: 'photo', media_path: 'waves/11/s.jpg', status: 'live', audience: 'everyone', expires_at: later, created_at: at, stickers: [] }]);
  s.db.seed('app_story_highlights', [{ id: 3, account_id: 11, artist_id: 5, title: 'Cars', cover_story_id: 7, position: 0, created_at: at, updated_at: at }]); s.db.seed('app_story_highlight_items', [{ highlight_id: 3, story_id: 7, added_at: at }]);
  s.db.seed('app_wave_playlists', [{ id: 4, name: 'Mine', account_id: 11, artist_id: 5, updated_at: at }]); s.db.seed('app_wave_playlist_items', [{ playlist_id: 4, wave_id: 1, position: 0 }]);
  const look = async (t) => {
    const p = (await s.call('GET', '/api/app/w/profile/artist/5', { token: t })).data; const st = (await s.call('GET', '/api/app/w/stories/of/artist/5', { token: t })).data; const h = (await s.call('GET', '/api/app/w/highlights/of/artist/5?full=1', { token: t })).data; const pl = (await s.call('GET', '/api/app/w/playlists/of/artist/5', { token: t })).data;
    return [p.author.name, Boolean(p.author.bio), p.waves.length, p.links.length, (st.groups || []).length, h.highlights.length, pl.playlists.length];
  };
  s.db.seed('app_wave_settings', [{ account_id: 11, private: false, links: ['https://a.b'] }]); assert.deepEqual(await look(me), ['Star', true, 1, 1, 1, 1, 1]);
  s.db.rows('app_wave_settings')[0].private = true;
  assert.deepEqual(await look(me), ['Star', false, 0, 0, 0, 0, 0]); assert.deepEqual(await look(fan), ['Star', true, 1, 1, 1, 1, 1]); assert.deepEqual(await look(star), ['Star', true, 1, 1, 1, 1, 1]);
});

run('a repost with a few words: followers see them, and they can change', async (s) => {
  const me = await s.person(10); const fan = await s.person(12); await s.person(11); s.wave(1, 11);
  s.db.seed('app_people_follows', [{ follower_id: 12, followee_id: 10 }]);
  await s.call('POST', '/api/app/w/waves/1/repost', { token: me, body: { note: 'watch this' } });
  const seen = async () => (await s.call('GET', '/api/app/w/feed?tab=foryou', { token: fan })).data.waves[0].repostedBy[0].note;
  assert.equal(await seen(), 'watch this');
  await s.call('POST', '/api/app/w/waves/1/repost', { token: me, body: { note: 'again' } }); assert.equal(await seen(), 'again');
  assert.equal(s.db.rows('app_wave_reposts').length, 1);
});

run('top of the week and the comments inbox', async (s) => {
  const me = await s.person(10); await s.person(11); const now = new Date().toISOString();
  s.wave(1, 10, { views: 10, comments: 2, created_at: now }); s.wave(2, 11, { views: 900, created_at: now }); s.wave(3, 11, { views: 5000, created_at: '2020-01-01T00:00:00Z' }); s.wave(4, 11, { views: 99999, visibility: 'me', created_at: now });
  const top = (await s.call('GET', '/api/app/w/top?days=7')).data;
  assert.deepEqual(top.waves.map((w) => w.id), [2, 1]); assert.deepEqual(top.people.map((p) => p.id), [11, 10]);
  s.db.seed('app_wave_comments', [{ id: 1, wave_id: 1, account_id: 11, body: 'hi', created_at: '2026-01-01' }, { id: 2, wave_id: 1, account_id: 10, body: 'hello', parent_id: 1, created_at: '2026-01-02' }, { id: 3, wave_id: 1, account_id: 11, body: 'more?', created_at: '2026-01-03' }, { id: 4, wave_id: 2, account_id: 10, body: 'mine', created_at: '2026-01-03' }]);
  const box = (await s.call('GET', '/api/app/w/comments-inbox', { token: me })).data.comments;
  assert.deepEqual(box.map((c) => [c.id, c.answered]), [[3, false], [1, true]]);
  assert.equal((await s.call('GET', '/api/app/w/comments-inbox')).status, 401);
});

run('challenges: artists set them, one at a time on a hashtag; each person counts by their best wave', async (s) => {
  const star = await s.person(10); const fan = await s.person(11); await s.person(12);
  s.db.seed('app_artists', [{ id: 9, account_id: 10, name: 'Star', username: 'star', listener_page: 0, published: 1, verified: 1, avatar_url: '' }]);
  s.db.seed('app_tracks', [{ id: 5, published: 1, private: 0, artist_id: 9 }]);
  const make = (token, body) => s.call('POST', '/api/app/w/challenges', { token, body: { tag: '#Night', title: 'Night drive', days: 3, trackId: 5, ...body } });
  assert.equal((await make(fan)).status, 403); assert.equal((await make(star, { tag: 'a b' })).status, 400);
  const c = (await make(star)).data.challenge; assert.equal(c.tag, 'night'); assert.equal(c.by.artistId, 9);
  assert.equal((await make(star)).status, 400, 'one on a hashtag at a time');
  const now = new Date(Date.now() + 1000).toISOString();
  s.db.rows('app_tag_challenges')[0].starts_at = new Date(Date.now() - 36e5).toISOString();
  const at = new Date().toISOString(); const on = { tags: ['night'], track_id: 5, created_at: at };
  s.wave(1, 11, { ...on, views: 5 }); s.wave(2, 11, { ...on, views: 90 }); s.wave(3, 12, { ...on, views: 50 }); s.wave(4, 12, { ...on, track_id: 7, views: 900 }); s.wave(5, 10, { ...on, views: 999 }); s.wave(6, 12, { ...on, views: 999, created_at: '2020-01-01T00:00:00Z' });
  const r = (await s.call('GET', '/api/app/w/challenges/tag/night')).data;
  assert.deepEqual(r.board.map((b) => b.wave.id), [2, 3]); assert.equal(r.people, 2); assert.ok(now);
  assert.equal((await s.call('GET', '/api/app/w/challenges')).data.challenges.length, 1);
  await s.call('POST', `/api/app/w/challenges/${c.id}/end`, { token: fan }); assert.equal((await s.call('GET', '/api/app/w/challenges')).data.challenges.length, 1, 'only its maker ends it');
  await s.call('POST', `/api/app/w/challenges/${c.id}/end`, { token: star }); assert.equal((await s.call('GET', '/api/app/w/challenges')).data.challenges.length, 0);
});

run('a new wave carries its voiceover, photo motion, moving words, poll and people; only what is allowed', async (s) => {
  const me = await s.person(10); await s.person(11);
  const body = { video: 'waves/10/abc1.jpg', duration: 6, caption: 'hi', people: [11], poll: { question: 'Q', options: ['A', ' ', 'B'] },
    overlays: [{ text: 'yo', move: 'pop' }, { text: 'no', move: 'explode' }], edits: { filter: 'gold', motion: 'zoom', voice: { path: 'waves/10/c1a.m4a', from: 1, seconds: 3, volume: 1 } } };
  const w = (await s.call('POST', '/api/app/w/waves', { token: me, body })).data.wave;
  assert.equal(w.edits.filter, 'gold'); assert.equal(w.edits.motion, 'zoom'); assert.match(w.edits.voice.url, /waves\/10\/c1a\.m4a$/); assert.equal(w.edits.voice.path, undefined);
  assert.deepEqual(w.overlays.map((o) => o.move), ['pop', undefined]); assert.deepEqual(w.poll.options, ['A', 'B']); assert.deepEqual(w.people.map((p) => p.id), [11]);
  assert.equal(s.db.rows('app_alerts').length, 0, 'nobody is told before it is out'); await s.passGate();
  assert.equal(s.db.rows('app_alerts').filter((x) => x.listener_id === 11).length, 1);
  const other = (await s.call('POST', '/api/app/w/waves', { token: me, body: { ...body, edits: { voice: { path: 'waves/11/c1a.m4a', from: 0, seconds: 3 }, motion: 'x', filter: 'x' } } })).data.wave;
  assert.deepEqual(other.edits, {});
});

run('story quiz and slider: the answer is told only after answering; the slider gives an average', async (s) => {
  const maker = await s.person(1); const fan = await s.person(2); const other = await s.person(3);
  s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }, { follower_id: 3, followee_id: 1 }]);
  const posted = await s.call('POST', '/api/app/w/stories', { token: maker, body: { media: 'waves/1/abc.jpg', stickers: [{ type: 'quiz', question: 'Capital?', options: ['Riyadh', 'Jeddah'], answer: 0 }, { type: 'slider', question: 'How good?', emoji: '🔥' }, { type: 'quiz', question: 'bad', options: ['a', 'b'], answer: 7 }] } });
  assert.equal(posted.status, 200); const id = s.db.rows('app_stories')[0].id;
  const see = async (t) => (await s.call('GET', '/api/app/w/stories', { token: t })).data.groups.flatMap((g) => g.stories).find((x) => x.id === id).stickers;
  let k = await see(fan); assert.equal(k.length, 2); assert.equal('answer' in k[0], false); assert.equal(k[1].average, null);
  const vote = (t, sticker, option) => s.call('POST', `/api/app/w/stories/${id}/vote`, { token: t, body: { sticker, option } });
  assert.deepEqual((await vote(fan, 0, 1)).data, { ok: true, results: [0, 1], answer: 0 });
  assert.equal((await vote(fan, 1, 101)).status, 400); await vote(fan, 1, 80); assert.deepEqual((await vote(other, 1, 40)).data, { ok: true, average: 60, count: 2 });
  k = await see(fan); assert.equal(k[0].answer, 0); assert.deepEqual([k[1].voted, k[1].average, k[1].count], [80, 60, 2]);
  assert.equal((await see(maker))[1].average, 60, 'its maker sees it');
});

run('your data: what you made and wrote, never the other side of a chat', async (s) => {
  const me = await s.person(1); await s.person(2);
  s.db.seed('app_messages', [{ id: 1, from_id: 1, to_id: 2, body: 'mine', created_at: new Date().toISOString() }, { id: 2, from_id: 2, to_id: 1, body: 'theirs', created_at: new Date().toISOString() }]);
  s.db.seed('app_story_comments', [{ id: 1, story_id: 5, account_id: 1, body: 'said' }, { id: 2, story_id: 5, account_id: 2, body: 'theirs' }]);
  s.db.seed('app_tag_follows', [{ account_id: 1, tag: 'oud' }, { account_id: 2, tag: 'rap' }]);
  const d = (await s.call('GET', '/api/app/w/export', { token: me })).data;
  assert.deepEqual(d.storyComments.map((x) => x.body), ['said']);
  assert.deepEqual(d.messages.map((m) => m.body), ['mine']); assert.deepEqual(d.followedTags.map((x) => x.tag), ['oud']); assert.equal(d.account.id, 1);
});

run('add yours: starts with its words, others join it, told once, blocked people stay out', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3);
  const post = (t, id, sticker) => s.call('POST', '/api/app/w/stories', { token: t, body: { media: `waves/${id}/abc${Math.random().toString(36).slice(2, 6)}.jpg`, stickers: [sticker] } });
  const first = (await post(a, 1, { type: 'add', prompt: 'Your view' })).data.story.stickers[0]; assert.ok(first.chain);
  assert.equal(s.db.rows('app_stories')[0].stickers[0].chain, first.chain);
  await post(b, 2, { type: 'add', chain: first.chain, prompt: 'changed' }); await post(b, 2, { type: 'add', chain: first.chain });
  const d = (await s.call('GET', '/api/app/w/stories/chain/' + first.chain, { token: a })).data;
  assert.equal(d.chain.prompt, 'Your view'); assert.equal(d.groups.length, 2); assert.equal(d.added, true); assert.equal(d.groups.find((g) => !g.mine).stories[0].stickers[0].prompt, 'Your view');
  assert.equal(s.db.rows('app_alerts').filter((x) => x.listener_id === 1 && /story-chain/.test(x.link || '')).length, 1);
  s.db.seed('app_message_blocks', [{ blocker_id: 1, blocked_id: 3 }]);
  assert.equal((await s.call('GET', '/api/app/w/stories/chain/' + first.chain, { token: c })).status, 404);
  assert.deepEqual((await post(c, 3, { type: 'add', chain: first.chain })).data.story.stickers, []);
});

run('waves made together: nothing shows until they accept; then on both profiles and to their followers', async (s) => {
  const a = await s.person(1); const b = await s.person(2); const c = await s.person(3); const d = await s.person(4);
  s.db.seed('app_message_blocks', [{ blocker_id: 4, blocked_id: 1 }]); s.db.seed('app_people_follows', [{ follower_id: 3, followee_id: 2 }]);
  const post = (extra) => s.call('POST', '/api/app/w/waves', { token: a, body: { video: 'waves/1/abc.mp4', duration: 5, partners: [2, 4], ...extra } });
  const id = (await post({})).data.wave.id; const only = (await post({ visibility: 'followers' })).data.wave.id;
  for (const w of s.db.rows('app_waves')) w.status = 'live';
  assert.deepEqual(s.db.rows('app_wave_partners').map((x) => [x.wave_id, x.account_id]), [[id, 2]]);
  const see = async (t) => (await s.call('GET', '/api/app/w/waves/' + id, { token: t })).data.wave;
  assert.equal((await see(b)).askedToJoin, true); assert.equal((await see(c)).partners, undefined); assert.equal((await see(c)).partnersAsked, undefined); assert.equal((await see(a)).partnersAsked[0].id, 2);
  const profile = async () => (await s.call('GET', '/api/app/w/profile/person/2', { token: c })).data.waves.map((w) => w.id); assert.deepEqual(await profile(), []);
  assert.equal((await s.call('POST', `/api/app/w/waves/${id}/partners`, { token: c })).status, 404); assert.equal((await s.call('DELETE', `/api/app/w/waves/${id}/partners/2`, { token: d })).status, 403);
  await s.call('POST', `/api/app/w/waves/${id}/partners`, { token: b });
  assert.equal((await see(c)).partners[0].id, 2); assert.deepEqual(await profile(), [id]); assert.ok(only);
  assert.deepEqual((await s.call('GET', '/api/app/w/feed?tab=following', { token: c })).data.waves.map((w) => w.id), [id]);
  await s.call('DELETE', `/api/app/w/waves/${id}/partners`, { token: b }); assert.deepEqual(await profile(), []);
});

test('Story activity: who saw it with follow and answers, steps counted only for real viewers, highlights in order with a ring', async () => {
  const s = setup();
  try {
    const maker = await s.person(1); const fan = await s.person(2); const other = await s.person(3);
    const post = async (extra = {}) => (await s.call('POST', '/api/app/w/stories', { token: maker, body: { media: 'waves/1/aa.jpg', ...extra } })).data.story.id;
    const a = await post({ stickers: [{ type: 'poll', question: 'Go?', options: ['Yes', 'No'], x: 0.5, y: 0.5 }] }); const b = await post(); const c = await post({ audience: 'direct', to: [2] });
    let sent = []; s.db.rpcs.set('app_story_stepped', (x) => { sent = x.p_rows; }); let opens = 0; s.db.rpcs.set('app_highlight_opened', () => { opens++; });
    s.db.rpcs.set('app_story_numbers', () => ({ views: 1 }));
    await s.call('POST', `/api/app/w/stories/${a}/view`, { token: fan });
    await s.call('POST', `/api/app/w/stories/${a}/vote`, { token: fan, body: { sticker: 0, option: 1 } });
    await s.call('POST', `/api/app/w/stories/${a}/reply`, { token: fan, body: { text: 'nice' } });
    const v = (await s.call('GET', `/api/app/w/stories/${a}/viewers`, { token: maker })).data;
    assert.equal(v.count, 1); assert.equal(v.people[0].id, 2); assert.equal(v.people[0].following, false); assert.equal(v.replies[0].text, 'nice');
    assert.equal(v.stickers[0].options[1].count, 1); assert.equal(v.stickers[0].options[1].people[0].id, 2);
    assert.equal((await s.call('GET', `/api/app/w/stories/${a}/viewers`, { token: fan })).status, 403);
    assert.equal((await s.call('GET', `/api/app/w/stories/${a}/numbers`, { token: fan })).status, 403);
    assert.equal((await s.call('GET', `/api/app/w/stories/${a}/numbers`, { token: maker })).data.views, 1);
    // Steps: only on stories really opened, and never more than a person could do.
    await s.call('POST', '/api/app/w/stories/steps', { token: fan, body: { steps: [{ id: a, forward: 900, seconds: 4 }, { id: b, forward: 1 }, { id: 'x' }] } });
    assert.deepEqual(sent, [{ id: a, seconds: 4, forward: 50 }]);
    // Highlights: the order picked, all stories handed over, a private one hidden from others.
    const h = (await s.call('POST', '/api/app/w/highlights', { token: maker, body: { title: 'One', storyIds: [b, a, c], cover: a } })).data.highlight.id;
    const h2 = (await s.call('POST', '/api/app/w/highlights', { token: maker, body: { title: 'Two', storyIds: [a] } })).data.highlight.id;
    const of = async (t) => (await s.call('GET', '/api/app/w/highlights/of/person/1?full=1', { token: t })).data.highlights;
    let seen = await of(other); assert.deepEqual(seen[0].group.stories.map((x) => x.id), [b, a]); assert.equal(seen[0].coverId, a); assert.equal(seen[0].fresh, true);
    assert.deepEqual((await of(maker))[0].group.stories.map((x) => x.id), [b, a, c]);
    await s.call('POST', `/api/app/w/highlights/${h}/seen`, { token: other }); assert.equal(opens, 1);
    await s.call('PATCH', `/api/app/w/highlights/${h}`, { token: maker, body: { stories: [a, b] } });
    assert.deepEqual((await of(maker))[0].group.stories.map((x) => x.id), [a, b]);
    assert.equal((await s.call('PATCH', `/api/app/w/highlights/${h}`, { token: maker, body: { stories: [] } })).status, 400);
    await s.call('PUT', '/api/app/w/highlights/order', { token: other, body: { ids: [h2, h] } }); assert.equal((await of(maker))[0].id, h);
    await s.call('PUT', '/api/app/w/highlights/order', { token: maker, body: { ids: [h2, h] } }); assert.equal((await of(maker))[0].id, h2);
  } finally { s.done(); }
});

test('A story shared to your own: only yours or one that mentions you, its maker is told', async () => {
  const s = setup();
  try {
    const maker = await s.person(1); const fan = await s.person(2); const other = await s.person(3);
    s.db.rows('app_listeners').find((x) => x.id === 2).username = 'fan2';
    const post = async (token, id, extra) => (await s.call('POST', '/api/app/w/stories', { token, body: { media: `waves/${id}/aa.jpg`, ...extra } })).data.story;
    const a = await post(maker, 1, { stickers: [{ type: 'mention', username: 'fan2' }] });
    const share = (token, id) => post(token, id, { stickers: [{ type: 'story', storyId: a.id, cover: 'https://evil.test/x.jpg', by: 'someone' }] });
    const mine = await share(fan, 2); assert.equal(mine.stickers[0].storyId, a.id); assert.ok(!mine.stickers[0].cover.includes('evil')); assert.notEqual(mine.stickers[0].by, 'someone');
    assert.equal((await share(other, 3)).stickers.length, 0);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(s.db.rows('app_story_reshares').length, 1); assert.ok(s.db.rows('app_alerts').some((x) => Number(x.listener_id) === 1 && /Shared your story/.test(x.body)));
    assert.equal((await s.call('GET', '/api/app/w/stories/month', { token: maker })).status, 200);
  } finally { s.done(); }
});

test('Reposts: the list with hearts, offered once and less when passed on; the community and a city have their feeds', async () => {
  const s = setup();
  try {
    const maker = await s.person(1); const fan = await s.person(2);
    const ids = [];
    for (let i = 0; i < 8; i++) ids.push((await s.call('POST', '/api/app/w/waves', { token: maker, body: { video: `waves/1/a${i}.mp4`, poster: `waves/1/a${i}-cover.jpg`, duration: 5, location: i === 2 ? 'كورنيش جدة' : '' } })).data.wave.id);
    await s.passGate();
    for (const w of s.db.rows('app_waves')) Object.assign(w, { status: w.status || 'live', visibility: w.visibility || 'everyone', comments: 0, likes: 0, shares: 0, views: 0 });
    const feed = async (tab = 'foryou') => (await s.call('GET', '/api/app/w/feed?tab=' + tab, { token: fan })).data;
    const offered = (await feed()).waves.filter((w) => w.nudge); assert.equal(offered.length, 2);
    await s.call('POST', `/api/app/w/waves/${offered[0].id}/repost-offer`, { token: fan, body: {} });
    assert.ok(!(await feed()).waves.find((w) => w.id === offered[0].id).nudge);
    await s.call('POST', `/api/app/w/waves/${ids[0]}/repost`, { token: fan, body: { note: 'hot' } });
    const list = async (t) => (await s.call('GET', `/api/app/w/waves/${ids[0]}/reposts`, { token: t })).data;
    let r = await list(fan); assert.equal(r.total, 1); assert.equal(r.items[0].note, 'hot'); assert.equal(r.items[0].mine, true);
    assert.equal((await s.call('POST', `/api/app/w/waves/${ids[0]}/reposts/2/like`, { token: maker })).status, 200);
    r = await list(maker); assert.equal(r.items[0].likes, 1); assert.equal(r.items[0].liked, true);
    assert.equal((await s.call('POST', `/api/app/w/waves/${ids[1]}/reposts/2/like`, { token: maker })).status, 404);
    await s.call('DELETE', `/api/app/w/waves/${ids[0]}/reposts/2/like`, { token: maker }); assert.equal((await list(maker)).items[0].likes, 0);
    assert.equal((await feed('community')).waves.length, 8); assert.equal((await feed('city')).waves.length, 0);
    const { cityOf } = await import('../src/worker/wave-reposts.js');
    assert.equal(cityOf({ cf: { city: 'Jiddah' } }).ar, 'جدة'); assert.equal(cityOf({}), null);
  } finally { s.done(); }
});

test('Vectors: missing ones are read in batches, and search adds what means the same without breaking when the model fails', async () => {
  const { fillVectors, findWaves } = await import('../src/worker/vectors.js');
  const put = []; let left = [{ kind: 'track', id: 1, words: 'شوق' }, { kind: 'wave', id: 2, words: 'cars' }];
  const db = { rpc: async (name, a) => { if (name === 'app_vectors_missing') { const r = left; left = []; return r; } if (name === 'app_vectors_put') { put.push(...a.p_rows); return a.p_rows.length; } return [{ id: a.p_v ? 7 : 3 }]; } };
  const good = { AI: { run: async (_m, { text }) => ({ data: text.map(() => new Array(1024).fill(0.1)) }) } };
  assert.equal(await fillVectors(good, db), 2); assert.equal(put[0].kind, 'track'); assert.ok(put[0].v.startsWith('[0.1,'));
  assert.deepEqual(await findWaves(good, db, 'a'), [7]);
  assert.deepEqual(await findWaves({ AI: { run: async () => { throw new Error('down'); } } }, db, 'b'), [3]);
  assert.equal(await fillVectors({}, db), 0);
});

run('a playlist saved while the database is having a moment keeps what it had', async (s) => {
  const me = await s.person(10); for (const id of [1, 2, 3]) s.wave(id, 10);
  const id = (await s.call('POST', '/api/app/w/playlists', { token: me, body: { name: 'Jeddah', waves: [1, 2] } })).data.playlist.id;
  const inside = () => s.db.rows('app_wave_playlist_items').filter((x) => Number(x.playlist_id) === id).sort((a, b) => a.pos - b.pos).map((x) => Number(x.wave_id));
  s.db.failing.set('app_waves', 1);
  const r = await s.call('PATCH', '/api/app/w/playlists/' + id, { token: me, body: { waves: [2, 1, 3] } }); s.db.failing.clear();
  assert.notEqual(r.status, 200, 'said as it is: not saved'); assert.deepEqual(inside(), [1, 2]);
  assert.equal((await s.call('PATCH', '/api/app/w/playlists/' + id, { token: me, body: { waves: [3, 1] } })).status, 200); assert.deepEqual(inside(), [3, 1]);
  await s.call('PATCH', '/api/app/w/playlists/' + id, { token: me, body: { waves: [] } }); assert.deepEqual(inside(), []);
});
