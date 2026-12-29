// Story settings: who it's hidden from and close friends kept in one go, the archive, sharing on and sending; and the pages over the story.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
const read = (p) => readFileSync(new URL('../app/src/' + p, import.meta.url), 'utf8');
const at = (h) => new Date(Date.now() + h * 36e5).toISOString();
const story = (id, by, more = {}) => ({ id, account_id: by, artist_id: null, kind: 'photo', media_path: `waves/${by}/s${id}.jpg`, poster_path: '', status: 'live', audience: 'everyone', allow_replies: true, stickers: [], overlays: [], kept: true, created_at: at(-1), expires_at: at(23), ...more });
async function world() {
  const s = setup(); const t = {}; for (const [id, name] of [[6, 'friend'], [7, 'fan'], [8, 'stranger'], [9, 'maker']]) t[id] = await s.person(id, { name, username: name });
  s.db.seed('app_people_follows', [{ follower_id: 7, followee_id: 9, created_at: at(-9) }]);
  const ask = (m, p, who, body) => s.call(m, p, { token: t[who], ...(m === 'GET' ? {} : { body: body || {} }) });
  return { s, ask, get: async (p, who) => (await ask('GET', p, who)).data, set: async (patch) => assert.equal((await ask('PATCH', '/api/app/w/settings', 9, patch)).status, 200) };
}
const run = (name, body) => test(name, async () => { const w = await world(); try { await body(w); } finally { w.s.done(); } });

run('both lists are changed in one go, only with people there are, and never someone blocked as a close friend', async ({ s, ask, get }) => {
  const people = (list, add, remove = []) => ask('POST', '/api/app/w/stories/people', 9, { list, add, remove });
  assert.equal((await people('hidden', [7, 8, 9, 999, 'x'])).status, 200);
  assert.deepEqual((await get('/api/app/w/stories/hidden', 9)).people.map((p) => p.id).sort(), [7, 8]);
  await people('hidden', [], [7]); assert.deepEqual((await get('/api/app/w/stories/hidden', 9)).people.map((p) => p.id), [8]);
  s.db.seed('app_message_blocks', [{ blocker_id: 9, blocked_id: 8 }]);
  await people('close', [6, 7, 8]); assert.deepEqual((await get('/api/app/w/close-friends', 9)).friends.map((p) => p.id).sort(), [6, 7]);
  await people('close', [], [6, 7]); assert.equal((await get('/api/app/w/close-friends', 9)).friends.length, 0);
  // (Blocked: they aren't shown in it, and what was picked is kept.)
  assert.equal((await get('/api/app/w/stories/hidden', 9)).people.length, 0); assert.deepEqual(s.db.rowsOf('app_story_hidden').map((r) => r.viewer_id), [8], 'one list never touches the other');
  assert.equal((await people('else', [7])).status, 404);
});

run('sending my story in Messages: off for others, never for me', async ({ s, ask, get, set }) => {
  s.db.seed('app_stories', [story(5, 9)]); const send = async (who) => (await ask('POST', '/api/app/w/stories/5/send', who, { to: [6] })).status;
  const mine = async (who) => (await get('/api/app/w/stories', who)).groups.flatMap((g) => g.stories).find((x) => x.id === 5);
  assert.equal(await send(7), 200); assert.equal((await mine(7)).noSend, undefined);
  await set({ story_send_on: false }); assert.equal(await send(7), 403); assert.equal((await mine(7)).noSend, true);
  assert.equal(await send(9), 200); assert.equal((await mine(9)).noSend, undefined);
});

run('someone mentioned adds it to theirs only while I let them', async ({ s, ask, get, set }) => {
  s.db.seed('app_stories', [story(5, 9, { stickers: [{ type: 'mention', id: 7, username: 'fan', x: 0.5, y: 0.5, scale: 1 }] })]);
  const { storySticker } = await import('../src/worker/story-activity.js');
  const conf = (on) => async () => () => ({ private: false, story_reshare: on });
  const make = (on) => storySticker({ select: async () => s.db.rowsOf('app_stories') }, {}, { storyId: 5 }, { me: 7, blockedWith: async () => new Set(), settingsOf: conf(on), authors: async () => () => ({ username: 'maker' }), publicFile: (x) => x });
  assert.equal((await make(true)).storyId, 5); assert.equal(await make(false), null);
  await set({ story_reshare: false }); assert.equal((await get('/api/app/w/stories', 7)).groups.flatMap((g) => g.stories).find((x) => x.id === 5).noReshare, true);
});

run('the archive: a story put up while it was off is gone from it after its day; the others stay', async ({ s, ask, get }) => {
  s.db.seed('app_stories', [story(1, 9, { expires_at: at(-2) }), story(2, 9, { expires_at: at(-2), kept: false }), story(3, 9, { kept: false })]);
  assert.deepEqual((await get('/api/app/w/stories/archive', 9)).stories.map((x) => x.id).sort(), [1, 3]);
  await ask('PATCH', '/api/app/w/stories/3', 9, { archive: true }); assert.deepEqual((await get('/api/app/w/stories/archive', 9)).stories.map((x) => x.id).sort(), [1, 3], 'archived by hand: kept');
});

test('its pages come over the story, which waits and is still there after', () => {
  const page = read('app/story.tsx'); assert.doesNotMatch(page, /wave-settings/); assert.match(page, /const paused = !inFront \|\|/); assert.match(page, /const closeList = \(\) => router\.push\(\{ pathname: '\/story-settings'/);
  assert.match(read('app/_layout.tsx'), /name="story-settings" options=\{\{ presentation: 'fullScreenModal'/); assert.doesNotMatch(read('app/story-create.tsx'), /wave-settings/);
  // The ✕ keeps nothing; done, or leaving the page another way, keeps it once.
  const lists = read('components/StoryPeople.tsx'); assert.match(lists, /const drop = \(\) => \{ over\.current = true; goBack\(\); \};/); assert.match(lists, /if \(over\.current\) return; over\.current = true;/);
});

test('the caption box stands at the side with no pill behind it, over a light shade', () => {
  const src = readFileSync(new URL('../app/src/app/story-create.tsx', import.meta.url), 'utf8'); const box = src.slice(src.indexOf("placeholder={t('addCaption')}")).split('/>')[0];
  assert.match(box, /textAlign: rtl \? 'right' : 'left', *\}|fontSize: 13, fontWeight: '600', textAlign: rtl \? 'right' : 'left'/); assert.doesNotMatch(box, /borderRadius|backgroundColor/);
  assert.match(src, /alignItems: rtl \? 'flex-end' : 'flex-start'/);
  assert.match(src, /picked\.kind === 'video' \? \[\] : \[media \? \{ key: 'background'/, 'a video has no background choice');
});
