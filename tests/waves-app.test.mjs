// The lists of the Waves tab on the phone: older pages, another account, and waves that are gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './app-lib.mjs';

const wave = (id, day, extra = {}) => ({ id, video: 'v', poster: '', at: new Date(Date.UTC(2026, 0, day)).toISOString(), author: { id: 9, name: 'n', username: 'n' }, liked: false, likes: 3, comments: 0, visibility: 'everyone', ...extra });
const days = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => wave(from - i, from - i));
const open = async () => { const app = await openApp(); return { W: await app.lib('waves'), db: await app.faked('wavesDb'), phone: app.phone }; };

test('Following: after new waves come in behind the screen, older ones still load', async () => {
  const { W } = await open(); W.fillFeeds('a'); const all = days(28, 1);
  const page = (before) => all.filter((w) => !before || w.at < before).slice(0, 5);
  W.takeFeed('following', all.slice(8, 13), 'a', false); W.feedAt.following = 2;   // left at days 20…16
  W.takeFeed('following', page(), 'a', true);                                      // came back: 28…24
  for (let i = 0; i < 8; i++) W.addPage('following', page(W.pageAfter('following')));
  assert.deepEqual(W.feedKept.following.map((w) => w.id).sort((a, b) => b - a), all.map((w) => w.id));
});
test('another account on the phone: none of the last one’s likes or taste', async () => {
  const { W, phone } = await open(); W.fillFeeds('a'); const w = wave(1, 1);
  let end; phone.answer = (p) => (p.includes('/like') ? new Promise((ok) => { end = () => ok({ likes: 9 }); }) : { waves: [w] });
  await W.feed('foryou', 'a'); const like = W.setMark(w, 'like', true, 'a'); await new Promise((r) => setTimeout(r, 5));
  assert.equal(W.withChanges(w).liked, true);
  W.fillFeeds('b'); end(); await like;
  assert.equal(W.withChanges(w).liked, false); assert.equal(W.withChanges(w).likes, 3);
  await W.feed('foryou', 'b'); assert.doesNotMatch(phone.asked.at(-1).path, /people=/);
});
test('a wave that’s gone leaves every tab, and the one on screen stays', async () => {
  const { W, db } = await open(); W.fillFeeds('a');
  for (const tab of ['foryou', 'following']) W.takeFeed(tab, days(5, 1), 'a', false);
  W.feedAt.foryou = 3; W.feedAt.following = 0; const seen = []; W.onFeedKept((t) => seen.push(t));
  db.dropWave(4);
  assert.deepEqual(W.feedKept.foryou.map((w) => w.id), [5, 3, 2, 1]); assert.equal(W.feedKept.foryou[W.feedAt.foryou].id, 2);
  assert.deepEqual(W.feedKept.following.map((w) => w.id), [5, 3, 2, 1]); assert.deepEqual(seen.sort(), ['following', 'foryou']);
  db.dropWavesBy('person', 9); assert.deepEqual([W.feedKept.foryou.length, W.feedAt.foryou], [0, 0]);
});
