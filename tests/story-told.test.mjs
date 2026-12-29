// Whoever can't open a story never hears of it: not by a mention, a story shared to it, or "Add yours".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
const run = (name, fn) => test(name, async () => { const s = setup(); try { await fn(s); } finally { s.done(); } });
const mention = { type: 'mention', username: 'p2' };
const cases = [
  // name, what's set, the story, is person 2 told
  ['everyone', {}, {}, true], ['hidden from them', { hide: true }, {}, false], ['hidden from them, though they follow', { hide: true, follow: true }, {}, false],
  ['sent to others only', {}, { audience: 'direct', to: [3] }, false], ['sent to them', {}, { audience: 'direct', to: [2] }, true],
  ['a private account', { shut: true }, {}, false], ['a private account they follow', { shut: true, follow: true }, {}, true],
  ['followers', {}, { audience: 'followers' }, false], ['close friends', { follow: true }, { audience: 'friends' }, false], ['close friends, on the list', { close: true }, { audience: 'friends' }, true],
];
const people = async (s, on) => {
  const one = await s.person(1); const two = await s.person(2); await s.person(3); s.db.seed('app_alerts', []);
  if (on.hide) s.db.seed('app_story_hidden', [{ owner_id: 1, viewer_id: 2 }]); if (on.shut) s.db.seed('app_wave_settings', [{ account_id: 1, private: true }]);
  if (on.follow) s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]); if (on.close) s.db.seed('app_close_friends', [{ owner_id: 1, friend_id: 2 }]);
  return { one, two };
};
const told = (s, said) => s.db.rows('app_alerts').filter((a) => a.listener_id === 2 && a.body.includes(said)).length;
const post = (s, token, body, name = 'abc') => s.call('POST', '/api/app/w/stories', { token, body: { media: `waves/1/${name}.jpg`, ...body } });

for (const [name, on, body, yes] of cases) run('a mention: ' + name, async (s) => {
  const { one, two } = await people(s, on);
  const id = (await post(s, one, { ...body, stickers: [mention] })).data.story.id;
  assert.equal((await s.call('GET', '/api/app/w/stories/one/' + id, { token: two })).status, yes ? 200 : 404, 'can open it');
  assert.equal(told(s, 'mentioned you in their story'), yes ? 1 : 0);
  // Mentioned after it's up: the same.
  const later = (await post(s, one, body, 'def')).data.story.id;
  await s.call('PATCH', '/api/app/w/stories/' + later, { token: one, body: { mention: { id: 2 } } });
  assert.equal(told(s, 'mentioned you in their story'), yes ? 2 : 0);
});

for (const hide of [false, true]) run('a story shared to yours, and “Add yours”: ' + (hide ? 'hidden from them' : 'told'), async (s) => {
  const { one, two } = await people(s, { hide });
  const theirs = (await s.call('POST', '/api/app/w/stories', { token: two, body: { media: 'waves/2/abc.jpg', stickers: [{ type: 'mention', username: 'p1' }, { type: 'add', prompt: 'Your day' }] } })).data.story;
  const chain = theirs.stickers.find((k) => k.type === 'add').chain;
  await post(s, one, { stickers: [{ type: 'story', storyId: theirs.id }, { type: 'add', chain }] });
  assert.equal(told(s, 'Shared your story'), hide ? 0 : 1); assert.equal(told(s, 'Added theirs'), hide ? 0 : 1);
});
