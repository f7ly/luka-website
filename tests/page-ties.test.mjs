// An artist's followers follow their page, not the account: wherever it matters who follows whom, both count.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s, await cast(s)); } finally { s.done(); } });
const soon = () => new Date(Date.now() + 6e7).toISOString(); const now = () => new Date().toISOString();
/** 10 runs page 2 (@Luka); 11 (@Da) follows the page; 12 (@sam) follows nobody. */
async function cast(s) {
  const artist = await s.person(10, { username: null, name: 'LuKa' }); const fan = await s.person(11, { username: 'Da', name: 'Da' }); const other = await s.person(12, { username: 'sam', name: 'Sam' });
  s.db.seed('app_artists', [{ id: 2, name: 'LuKa', username: 'Luka', wave_username: 'Luka', account_id: 10, listener_page: 0, published: 1, verified: 1, owner: 0 }]);
  s.db.seed('app_follows', [{ listener_id: 11, artist_id: 2, created_at: now() }]);
  return { artist, fan, other };
}
const story = (id, account, more = {}) => ({ id, account_id: account, artist_id: null, kind: 'photo', media_path: `waves/${account}/s${id}.jpg`, status: 'live', audience: 'everyone', stickers: [], overlays: [], created_at: now(), expires_at: soon(), ...more });

run('their profile says a page’s follower follows you', async (s, { artist }) => {
  assert.equal((await s.call('GET', '/api/app/w/profile/person/11', { token: artist })).data.followsMe, true);
  assert.equal((await s.call('GET', '/api/app/w/profile/person/12', { token: artist })).data.followsMe, false);
});
run('“people I follow” lets the artist message, and answer a story', async (s, { artist, other }) => {
  s.db.seed('app_wave_settings', [{ account_id: 11, messages: 'followers', mentions: 'followers', story_replies: 'followers' }]); s.db.seed('app_stories', [story(1, 11)]);
  assert.equal((await s.call('POST', '/api/app/s/messages/11', { token: artist, body: { body: 'hi' } })).status, 200);
  assert.equal((await s.call('POST', '/api/app/s/messages/11', { token: other, body: { body: 'hi' } })).status, 403);
  assert.equal((await s.call('POST', '/api/app/w/stories/1/reply', { token: artist, body: { text: 'hi' } })).status, 200);
  assert.equal((await s.call('POST', '/api/app/w/stories/1/reply', { token: other, body: { text: 'hi' } })).status, 403);
});
run('who saw an artist’s story: their followers are marked', async (s, { artist }) => {
  s.db.seed('app_stories', [story(1, 10, { artist_id: 2 })]); s.db.seed('app_story_views', [{ story_id: 1, account_id: 11, created_at: now() }, { story_id: 1, account_id: 12, created_at: now() }]);
  const { people } = (await s.call('GET', '/api/app/w/stories/1/viewers', { token: artist })).data;
  assert.deepEqual(people.map((p) => [p.id, p.followsYou]).sort(), [[11, true], [12, false]]);
});
run('close friends to pick from: the page’s followers', async (s, { artist }) => {
  assert.deepEqual((await s.call('GET', '/api/app/w/close-friends', { token: artist })).data.suggested.map((p) => p.id), [11]);
});
run('a mention on a story finds @Da and @Luka as they’re written', async (s, { artist, fan }) => {
  const post = (token, me, username) => s.call('POST', '/api/app/w/stories', { token, body: { media: `waves/${me}/a${username.toLowerCase()}.jpg`, stickers: [{ type: 'mention', username }] } });
  const a = await post(artist, 10, 'Da'); assert.deepEqual(a.data.story.stickers.map((k) => [k.type, k.id, k.username]), [['mention', 11, 'Da']]);
  const b = await post(fan, 11, 'Luka'); assert.deepEqual(b.data.story.stickers.map((k) => [k.type, k.id, k.username]), [['mention', 10, 'Luka']]);
  // And one added after posting.
  s.db.seed('app_stories', [story(50, 11)]);
  assert.equal((await s.call('PATCH', '/api/app/w/stories/50', { token: fan, body: { mention: { id: 10 } } })).status, 200);
  assert.equal(s.db.rows('app_stories').find((x) => x.id === 50).stickers[0].username, 'Luka');
});
run('following an artist by their account follows their page', async (s, { other }) => {
  assert.equal((await s.call('PUT', '/api/app/people/10/follow', { token: other })).status, 200);
  assert.ok(s.db.rows('app_follows').some((f) => f.listener_id === 12 && f.artist_id === 2)); assert.equal((s.db.rows('app_people_follows') || []).length, 0);
  await s.call('DELETE', '/api/app/people/10/follow', { token: other }); assert.ok(!s.db.rows('app_follows').some((f) => f.listener_id === 12));
});
run('a reply sits under a comment of the same wave, one level deep', async (s, { fan, other }) => {
  s.wave(1, 11); s.wave(2, 11); s.db.seed('app_wave_comments', [{ id: 5, wave_id: 1, account_id: 11, body: 'a', created_at: now() }, { id: 6, wave_id: 1, account_id: 11, body: 'b', parent_id: 5, created_at: now() }]);
  const say = (w, parentId) => s.call('POST', `/api/app/w/waves/${w}/comments`, { token: other, body: { body: 'x' + w + parentId, parentId } });
  assert.equal((await say(1, 6)).data.comment.parentId, 5); assert.equal((await say(2, 5)).data.comment.parentId, null);
});
run('someone you followed before they had a page: their waves and stories still reach you', async (s, { other }) => {
  s.db.seed('app_people_follows', [{ follower_id: 12, followee_id: 10, created_at: now() }]);
  s.wave(1, 10, { artist_id: 2, visibility: 'followers', created_at: now() }); s.db.seed('app_stories', [story(1, 10, { artist_id: 2 })]);
  assert.deepEqual((await s.call('GET', '/api/app/w/feed?tab=following', { token: other })).data.waves.map((w) => w.id), [1]);
  assert.equal((await s.call('GET', '/api/app/w/stories', { token: other })).data.groups.length, 1);
});
run('a highlight’s cover is one of its own stories', async (s, { fan }) => {
  s.db.seed('app_stories', [story(1, 11), story(2, 12)]); s.db.seed('app_story_highlights', [{ id: 1, account_id: 11, title: 'a', cover_story_id: 1, position: 0 }]); s.db.seed('app_story_highlight_items', [{ highlight_id: 1, story_id: 1, position: 0 }]);
  await s.call('PATCH', '/api/app/w/highlights/1', { token: fan, body: { cover: 2 } });
  assert.equal(s.db.rows('app_story_highlights')[0].cover_story_id, 1);
});
