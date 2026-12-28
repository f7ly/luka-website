// Close friends are run from the story itself, from their page, and nothing goes up to an empty list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { handleAppApi } from '../src/worker/app-api.js';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');

test('adding and taking off is kept, and only they see a story for close friends', async () => {
  const s = setup(); const one = await s.person(1, { name: 'a', username: 'a' }); const two = await s.person(2, { name: 'b', username: 'b' });
  const call = async (method, path, token, body) => { const url = new URL('https://app.lukahere.com' + path); const r = await handleAppApi(new Request(url, { method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), s.env, url, { waitUntil() {} }); return { status: r.status, data: await r.json() }; };
  const now = Date.now(); s.db.seed('app_people_follows', [{ follower_id: 2, followee_id: 1 }]);
  s.db.seed('app_stories', [{ id: 5, account_id: 1, artist_id: null, kind: 'photo', media_path: 'waves/1/a.jpg', poster_path: 'waves/1/a.jpg', audience: 'friends', status: 'live', created_at: new Date(now - 6e4).toISOString(), expires_at: new Date(now + 864e5).toISOString(), stickers: [], overlays: [] }]);
  const sees = async () => ((await call('GET', '/api/app/w/stories', two)).data.groups || []).some((g) => g.stories.some((x) => x.id === 5));
  assert.equal(await sees(), false);
  assert.deepEqual((await call('GET', '/api/app/w/close-friends', one)).data.suggested.map((p) => p.id), [2]);
  assert.equal((await call('PUT', '/api/app/w/close-friends', one, { id: 2 })).status, 200);
  assert.deepEqual((await call('GET', '/api/app/w/close-friends', one)).data.friends.map((p) => p.id), [2]); assert.equal(await sees(), true);
  assert.equal((await call('DELETE', '/api/app/w/close-friends', one, { id: 2 })).status, 200); assert.equal(await sees(), false);
});
test('the green mark on your own story opens the list, and so does its menu', () => {
  const s = read('app/story.tsx'); assert.match(s, /disabled=\{!story\.mine\} onPress=\{closeList\}/); assert.match(s, /onPress=\{closeList\}[^>]*>\s*<Glass light/); assert.doesNotMatch(s, /CLOSE_GREEN/); assert.match(s, /story\.closeFriends \? \[\['star-outline', t\('closeFriends'\), 'friends'\]\]/);
});
test('a tap anywhere on a person picks them; nothing goes up to an empty or unknown list', () => {
  const s = read('components/StoryPeople.tsx'); assert.match(s, /<Press key=\{p\.id\} onPress=\{\(\) => flip\(p\)\}/); assert.match(read('app/wave-settings.tsx'), /page === 'close'\) return <StoryPeople/);
  const c = read('app/story-create.tsx'); assert.match(c, /if \(!list\?\.friends\?\.length\)/); assert.match(c, /onLongPress=\{\(\) => router\.push\(\{ pathname: '\/story-settings', params: \{ page: 'close' \} \}\)\}/);
});
