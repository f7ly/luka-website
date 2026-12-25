// A story never stays stuck on its cover: a copy the phone cleared isn't played, and one that doesn't start goes on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp } from './app-lib.mjs';

const URL1 = 'https://x/media/waves/6/story12.mp4'; const LIST = 'luka.media.index';
const kept = (p) => new Map(JSON.parse(p.kv.get(LIST) || '[]'));
const settle = () => new Promise((r) => setTimeout(r, 60));

test('the file cleared by the phone, still on the list: played from its address, and fetched again', async () => {
  const phone = newPhone(); let app = await openApp(phone); let M = await app.lib('mediaCache');
  const at = await M.keepMedia(URL1); assert.ok(at); assert.equal(M.cachedFile(URL1), at, 'there: from the phone');
  phone.files.delete(at);
  assert.equal(M.cachedFile(URL1), null, 'gone while the app is open: its address');
  assert.equal(await M.keepMedia(URL1), at, 'fetched again'); assert.equal(phone.fetched.length, 2);
  phone.sizes[at] = 3000; assert.equal(M.cachedFile(URL1), null, 'cut short: not played'); assert.ok(!phone.files.has(at));
  // A copy that didn't play is let go.
  assert.ok(await M.keepMedia(URL1)); M.forgetFile(URL1); assert.equal(M.cachedFile(URL1), null);
});
test('the old list, with whole paths, is put right by itself when the app opens', async () => {
  const phone = newPhone(); const e = (path, size) => ({ path, size, used: 1, expires: 0 });
  phone.files.add('file:///cache/media/a.mp4'); phone.sizes['file:///cache/media/a.mp4'] = 5000; phone.files.add('file:///cache/media/left.mp4.part');
  phone.kv.set(LIST, JSON.stringify([['https://x/a.mp4', e('file:///OLD-PLACE/media/a.mp4', 5000)], ['https://x/b.mp4', e('file:///OLD-PLACE/media/b.mp4', 5000)]]));
  const app = await openApp(phone); const M = await app.lib('mediaCache'); await settle();
  assert.equal(M.cachedFile('https://x/a.mp4'), 'file:///cache/media/a.mp4', 'where the folder is now'); assert.equal(M.cachedFile('https://x/b.mp4'), null);
  assert.ok(!phone.files.has('file:///cache/media/left.mp4.part'));
  await new Promise((r) => setTimeout(r, 900)); assert.deepEqual([...kept(phone).keys()], ['https://x/a.mp4']); assert.equal(kept(phone).get('https://x/a.mp4').path, 'a.mp4');
});
test('a download cut on the way is never kept', async () => {
  const phone = newPhone(); phone.says = { 'Content-Length': '9000' }; const M = await (await openApp(phone)).lib('mediaCache');
  assert.equal(await M.keepMedia(URL1), null); assert.equal(M.cachedFile(URL1), null);
});
test('songs too: one the phone cleared streams', async () => {
  const phone = newPhone(); phone.files.add('file:///cache/songs/s.mp3'); phone.sizes['file:///cache/songs/s.mp3'] = 50000;
  const S = await (await openApp(phone)).lib('songCache'); await S.songCacheReady;
  assert.equal(S.localSong('https://x/s.mp3'), 'file:///cache/songs/s.mp3'); phone.files.delete('file:///cache/songs/s.mp3'); assert.equal(S.localSong('https://x/s.mp3'), null);
});

/** Watches one for `secs`, asking `at(second)` what the player says; answers what was said and when. */
const watchIt = (W, from, at, secs = 30) => { const w = W.storyWatch(from); const out = []; for (let ms = 0; ms <= secs * 1000; ms += 250) { const say = w({ now: 1e6 + ms, held: false, playing: false, time: 0, length: 10, status: 'loading', ...at(ms / 1000) }); if (!['ok', 'wait'].includes(say)) out.push([say, ms / 1000]); if (say === 'again' || say === 'next') break; } return out; };
test('what the viewer does with one that doesn\'t play', async () => {
  const W = await (await openApp()).lib('storyWatch'); const end = (l) => l[l.length - 1];
  assert.deepEqual(end(watchIt(W, 'phone', () => ({}))), ['again', 4], 'four seconds from the phone, then its address');
  assert.deepEqual(end(watchIt(W, 'phone', () => ({ status: 'error' }))), ['again', 0]); assert.deepEqual(end(watchIt(W, 'retry', () => ({ status: 'error' }))), ['next', 0]);
  assert.deepEqual(end(watchIt(W, 'retry', () => ({}))), ['next', 12]);
  assert.deepEqual(end(watchIt(W, 'link', () => ({}))), ['next', 12], 'slow network: given its time, never for ever');
  assert.deepEqual(end(watchIt(W, 'link', () => ({ status: 'idle' }))), ['again', 4]);
  assert.deepEqual(end(watchIt(W, 'retry', () => ({ status: 'idle' }))), ['next', 4]);
  assert.equal(watchIt(W, 'link', () => ({}))[0][0], 'play', 'asked to play before anything');
  assert.deepEqual(watchIt(W, 'link', (s) => ({ playing: true, status: s < 9 ? 'loading' : 'readyToPlay', time: Math.max(0, s - 9) }), 18), [], 'slow, then it plays: left alone');
  assert.deepEqual(watchIt(W, 'phone', (s) => ({ playing: true, time: s }), 9), [], 'moving is enough, whatever it says');
  assert.deepEqual(end(watchIt(W, 'phone', (s) => ({ playing: true, time: Math.min(s, 3) }))), ['again', 7], 'stopped half-way');
  assert.equal(end(watchIt(W, 'phone', (s) => ({ status: 'readyToPlay', time: Math.min(s, 10) })))[0], 'next', 'over without saying so');
  assert.deepEqual(watchIt(W, 'phone', () => ({ held: true })), [], 'held as long as you like');
});
