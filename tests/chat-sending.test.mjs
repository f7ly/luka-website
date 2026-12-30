// What's on its way in a chat: it shows at once, waits for the network and goes on by itself, can be stopped, and one that
// wasn't taken stays to be tried again. Nothing is ever sent or seen twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp, until } from './app-lib.mjs';
import { setup } from './helpers.mjs';

const drop = () => new TypeError('Network request failed'); const refused = (status) => Object.assign(new Error('no'), { status });
/** Waiting for the network is a matter of moments here. */
const quick = async (f) => { const real = globalThis.setTimeout; globalThis.setTimeout = (g, ms, ...a) => real(g, ms >= 3000 ? 15 : ms, ...a); try { return await f(); } finally { globalThis.setTimeout = real; } };
const open = async () => { const p = newPhone(); p.files.add('file:///a.jpg'); p.files.add('file:///b.jpg'); const app = await openApp(p); app.as(1); const X = await app.lib('sending'); const C = await app.lib('chatSend'); let n = 500; p.posts = [];
  p.answer = async (path, o) => { if (path.endsWith('message-upload')) return { url: 'https://up/' + (p.slots = (p.slots || 0) + 1), path: 'dm/1/' + p.slots + '.jpg' }; if (p.offline) throw drop(); if (p.no) throw refused(p.no); p.posts.push(o.body); return { ok: true, id: ++n }; };
  const place = { id: 7, group: false }; const words = []; const say = { place, token: 't', me: 1, onFail: (w) => words.push(w) };
  return { p, X, C, place, say, words, now: () => X.useGoing(7, false), states: () => X.useGoing(7, false).filter((m) => !m.done).map((m) => m.out) }; };
const photo = (f = 'a') => ({ uri: `file:///${f}.jpg`, w: 10, h: 10 });

test('words show at once, and are never seen twice once they are there', async () => {
  const { X, C, say, now, p } = await open();
  const going = C.sayWords(say, 'hi'); assert.deepEqual(now().map((m) => [m.body, m.out]), [['hi', 'up']]); await going;
  assert.equal(p.posts.length, 1); const [m] = now(); assert.equal(m.done, 501);
  // The chat has read it: the one from the server takes its place, under the same name.
  assert.deepEqual(X.withGoing([{ id: 501, body: 'hi' }], now()).map((x) => x.id), [501]); assert.equal(X.wasHere(501).key, 'w' + m.id);
  assert.equal(X.withGoing([], now()).length, 1, 'not read yet: it stays');
});
test('with no connection it waits, then goes by itself, once', () => quick(async () => {
  const { p, C, say, states } = await open(); p.offline = true;
  const going = C.sayPhoto(say, photo(), 'look'); await until(() => states()[0] === 'waiting', 'waiting'); p.offline = false; await going;
  assert.deepEqual(p.posts.map((x) => [x.body, x.media.path]), [['look', 'dm/1/1.jpg']]); assert.equal(p.sent.length, 1, 'the file went up once');
}));
test('not taken: it stays, says why, and goes when it is tried again', async () => {
  const { p, X, C, place, say, words, now, states } = await open(); p.no = 403;
  await C.sayWords(say, 'late'); assert.deepEqual([states(), words], [['failed'], ['no']]);
  p.no = 0; X.sendAgain(place, now()[0].id); await until(() => p.posts.length === 1, 'sent again'); await until(() => !states().length, 'there');
});
test('trying one again, tapped twice behind a photo still going up, sends it once', async () => {
  const { p, X, C, place, say, now, states } = await open(); p.no = 403; await C.sayPhoto(say, photo('b'), 'b'); assert.deepEqual(states(), ['failed']); p.no = 0;
  let free; p.uploads = (_u, uri) => (uri.includes('a.jpg') ? new Promise((ok) => { free = () => ok(200); }) : 200);
  const failed = now()[0].id; C.sayPhoto(say, photo('a'), 'a'); await until(() => free, 'the first is going up');
  X.sendAgain(place, failed); assert.deepEqual(states(), ['up', 'up'], 'it says so at once'); X.sendAgain(place, failed);
  free(); await until(() => p.posts.length >= 2, 'both are there'); await until(() => !states().length, 'done'); await new Promise((ok) => setTimeout(ok, 40));
  assert.deepEqual(p.posts.map((x) => x.body), ['a', 'b']);
});
test('stopped while it goes up: the upload ends, nothing is posted and the next one goes', async () => {
  const { p, X, C, place, say, now, states } = await open(); p.uploads = (_u, uri) => (uri.includes('a.jpg') ? ((p.busy = uri), new Promise(() => {})) : 200);
  C.sayPhoto(say, photo('a')); const b = C.sayPhoto(say, photo('b')); await until(() => p.busy, 'going'); assert.deepEqual(states(), ['up', 'up']);
  X.letGo(place, now()[0].id); await b;
  assert.deepEqual([p.cancelled.length, p.posts.length], [1, 1]); assert.equal(now().filter((m) => !m.done).length, 0);
});
test('photos arrive in the order they were picked, and another account sees none of them', async () => {
  const { p, C, X, say } = await open(); await Promise.all(['a', 'b'].map((f) => C.sayPhoto(say, photo(f), f)));
  assert.deepEqual(p.posts.map((x) => x.body), ['a', 'b']); assert.equal(X.useGoing(7, true).length, 0, 'nor a group of the same number');
});

test('the chat tells which of yours they have read, even when you wrote more since', async () => {
  const s = setup(); try { const a = await s.person(1); const b = await s.person(2); const say = (t, to, body) => s.call('POST', '/api/app/s/messages/' + to, { token: t, body: { body } });
  await say(a, 2, 'hey'); await say(b, 1, 'hey you');
  const first = (await say(a, 2, 'one')).data.id; await s.call('GET', '/api/app/s/messages/1', { token: b });
  await say(a, 2, 'two');
  const got = (await s.call('GET', '/api/app/s/messages/2', { token: a })).data; assert.equal(got.seen.id, first); assert.ok(got.seen.at); assert.equal(got.seenAt, null);
  } finally { s.done(); }
});
