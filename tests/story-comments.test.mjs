// Comments on a story: whoever can open it reads and writes them; blocks, limits, filtered words and switched-off replies hold here too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { byTalk, lastSaid, mentionAt, putMention, stillAnswering } from '../app/src/lib/storySaid.ts';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const at = (h) => new Date(Date.now() + h * 36e5).toISOString();
const story = (id, account, extra = {}) => ({ id, account_id: account, kind: 'photo', media_path: `waves/${account}/a${id}.jpg`, status: 'live', audience: 'everyone', caption: 'my words', stickers: [], overlays: [], expires_at: at(20), created_at: at(-1), ...extra });
async function room(extra = {}) {
  const s = setup(); const T = {};
  for (const [id, name] of [[9, 'maker'], [7, 'fan'], [5, 'other'], [3, 'far']]) T[name] = await s.person(id, { name, username: name });
  s.db.seed('app_people_follows', [7, 5].map((x) => ({ follower_id: x, followee_id: 9, created_at: at(-9) })));
  s.db.seed('app_stories', [story(1, 9, extra), story(2, 9)]);
  const say = (who, body, more = {}, id = 1) => s.call('POST', `/api/app/w/stories/${id}/comments`, { token: T[who], body: { body, ...more } });
  const list = async (who, id = 1) => (await s.call('GET', `/api/app/w/stories/${id}/comments`, { token: T[who] })).data;
  const settle = () => new Promise((r) => setTimeout(r, 60));
  return { s, T, say, list, settle };
}

test('said by a fan, read by everyone who can open it, on the story itself, and its maker hears of it', async () => {
  const { s, T, say, list, settle } = await room();
  try {
    const c = await say('fan', 'nice one'); assert.equal(c.status, 200); assert.equal(c.data.comment.mine, true); assert.equal(c.data.comment.change, true); assert.equal(c.data.comment.author, false);
    const under = await say('maker', 'thanks', { parentId: c.data.comment.id }); assert.equal(under.data.comment.parentId, c.data.comment.id); assert.equal(under.data.comment.author, true);
    const other = await list('other'); assert.deepEqual(other.comments.map((x) => x.body), ['thanks', 'nice one']); assert.equal(other.open, true); assert.equal(other.author.username, 'maker');
    assert.equal(other.comments[0].change, undefined, "someone else's isn't theirs to change");
    const seen = (await s.call('GET', '/api/app/w/stories', { token: T.other })).data.groups.flatMap((g) => g.stories);
    assert.deepEqual(seen.map((x) => [x.id, x.comments, x.comment?.body]).sort(), [[1, 2, 'thanks'], [2, undefined, undefined]]);
    await settle(); const told = s.db.rowsOf('app_alerts');
    assert.deepEqual(told.map((a) => [Number(a.listener_id), a.title]).sort((a, b) => a[0] - b[0]), [[7, 'New reply to your comment'], [9, 'New comment on your story']]);
    assert.ok(told.every((a) => a.link === '/story?id=1&comments=1'));
  } finally { s.done(); }
});

test('nobody who cannot open the story reads, writes, changes or reports there', async () => {
  const { s, T, say, settle } = await room({ audience: 'friends' });
  try {
    s.db.seed('app_close_friends', [{ owner_id: 9, friend_id: 7 }]);
    const c = await say('fan', 'hi @other @far'); assert.equal(c.status, 200);
    assert.equal((await say('other', 'me too')).status, 404);
    assert.equal((await s.call('GET', '/api/app/w/stories/1/comments', { token: T.other })).status, 404);
    assert.equal((await s.call('POST', `/api/app/w/stories/comments/${c.data.comment.id}/report`, { token: T.other, body: { reason: 'spam' } })).status, 404);
    await settle(); assert.deepEqual(s.db.rowsOf('app_alerts').map((a) => Number(a.listener_id)), [9], 'mentioned people who cannot open it are not told');
  } finally { s.done(); }
});

test('replies off, followers only, and an over story: no new comments', async () => {
  const off = await room({ allow_replies: false });
  try { assert.equal((await off.say('fan', 'x')).status, 403); assert.equal((await off.list('fan')).open, false); } finally { off.s.done(); }
  const some = await room();
  try {
    some.s.db.seed('app_wave_settings', [{ account_id: 9, story_replies: 'off' }]);
    assert.equal((await some.say('fan', 'x')).status, 403); assert.equal((await some.say('maker', 'x')).status, 200, 'your own is yours to write under');
  } finally { some.s.done(); }
  const over = await room({ expires_at: at(-1) });
  try { assert.equal((await over.say('fan', 'x')).status, 404); } finally { over.s.done(); }
});

test('blocked, limited and filtered: their words stay out, and nobody is told', async () => {
  const { s, T, say, list, settle } = await room();
  try {
    s.db.seed('app_wave_settings', [{ account_id: 9, filter_words: ['badword'] }]);
    s.db.seed('app_restricts', [{ account_id: 9, other_id: 5 }]);
    await say('fan', 'a badword here'); await say('other', 'from someone limited'); await settle();
    assert.equal(s.db.rowsOf('app_alerts').length, 0);
    assert.deepEqual((await list('far')).comments.map((c) => c.body), []); assert.deepEqual((await list('fan')).comments.map((c) => c.body), ['a badword here']); assert.equal((await list('maker')).comments.length, 2);
    s.db.seed('app_message_blocks', [{ blocker_id: 3, blocked_id: 5 }]);
    s.db.rowsOf('app_restricts').length = 0; const far = (await list('far')).comments; assert.ok(!far.some((c) => c.person.id === 5));
    void T;
  } finally { s.done(); }
});

test('yours can be changed for a quarter of an hour; taken away by you or the story\'s maker, with its answers', async () => {
  const { s, T, say, list } = await room();
  try {
    const id = (await say('fan', 'first')).data.comment.id; await say('other', 'under it', { parentId: id });
    const url = '/api/app/w/stories/comments/' + id;
    assert.equal((await s.call('PATCH', url, { token: T.other, body: { body: 'x' } })).status, 403);
    assert.equal((await s.call('PATCH', url, { token: T.fan, body: { body: 'second' } })).status, 200);
    const now = (await list('other')).comments.find((c) => c.id === id); assert.equal(now.body, 'second'); assert.equal(now.edited, true);
    s.db.rowsOf('app_story_comments').find((c) => Number(c.id) === id).created_at = at(-1);
    assert.equal((await s.call('PATCH', url, { token: T.fan, body: { body: 'third' } })).status, 403);
    assert.equal((await s.call('DELETE', url, { token: T.other })).status, 403);
    assert.equal((await s.call('DELETE', url, { token: T.maker })).status, 200); assert.equal((await list('maker')).comments.length, 0);
    assert.equal((await say('fan', 'late', { parentId: id })).status, 404);
    const far = (await say('fan', 'there', {}, 2)).data.comment.id; assert.equal((await say('fan', 'x', { parentId: far })).status, 404, "an answer to another story's comment");
  } finally { s.done(); }
});

test('reported: gone for who reported it, for everyone after three, and it waits in the Studio', async () => {
  const { s, T, say, list } = await room();
  try {
    const id = (await say('fan', 'rude')).data.comment.id; const report = (who) => s.call('POST', `/api/app/w/stories/comments/${id}/report`, { token: T[who], body: { reason: 'abuse' } });
    assert.equal((await report('fan')).status, 400); assert.equal((await report('other')).status, 200); assert.equal((await list('other')).comments.length, 0); assert.equal((await list('far')).comments.length, 1);
    await report('far'); await report('maker'); T.new = await s.person(2, { name: 'new', username: 'new' });
    assert.equal((await list('new')).comments.length, 0); assert.equal((await list('fan')).comments.length, 1);
  } finally { s.done(); }
  const studio = read('src/worker/safety-admin.js'); assert.match(studio, /app_story_comment_reports/); assert.match(studio, /story\|comment\|story-comment/);
  const sql = read('supabase/migrations/20270224_story_comments.sql'); assert.equal((sql.match(/enable row level security/g) || []).length, 2); assert.match(sql, /revoke all .* from anon, authenticated/);
});

test('on the story: the last said, else its own words; their order; and @ while writing', () => {
  const owner = { name: 'M', avatar: 'm' };
  assert.equal(lastSaid({ caption: 'c', comment: { body: 'b', name: 'F', avatar: 'f' } }, owner).name, 'F'); assert.deepEqual(lastSaid({ caption: 'c' }, owner), { body: 'c', name: 'M', avatar: 'm' }); assert.equal(lastSaid({ caption: '' }, owner), null);
  const list = [[-1, null], [5, 1], [4, 1], [3, null], [1, null]].map(([id, parentId]) => ({ id, parentId }));
  assert.deepEqual(byTalk(list, false).map((r) => r.c.id), [-1, 3, 1]); assert.deepEqual(byTalk(list, true).map((r) => [r.c.id, r.under.map((u) => u.id)]), [[-1, []], [1, [4, 5]], [3, []]]);
  assert.equal(mentionAt('hi @lu'), 'lu'); assert.equal(mentionAt('@'), ''); assert.equal(mentionAt('a@b'), undefined); assert.equal(putMention('hi @lu', 'luka'), 'hi @luka ');
  assert.ok(stillAnswering('@luka yes', 'luka')); assert.ok(!stillAnswering('yes', 'luka'));
  const page = read('app/src/app/story.tsx');
  assert.match(page, /const paused = [^;]*saidOpen/, 'it waits while they are open'); assert.match(page, /const free = [^;]*saidOpen/);
  assert.match(page, /name="w-comment"/); assert.ok(!/bottom: 18, alignItems: 'center' \}, chrome\]\}>\s*<T weight="bold" size=\{16\}/.test(page));
});
