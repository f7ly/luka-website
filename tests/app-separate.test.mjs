// More than one account on the same phone: nothing of one shows in, or goes out from, another.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDb, newPhone, openApp, until } from './app-lib.mjs';
const phone = (more = {}) => Object.assign(newPhone(), { db: newDb() }, more);

test('what waits to be sent shows only for the account that wrote it (chats and groups)', async () => {
  const p = phone(); p.db.execSync('CREATE TABLE outbox (id INTEGER PRIMARY KEY, method TEXT, path TEXT, body TEXT, token TEXT, at INTEGER, tries INTEGER)');
  const app = await openApp(p); const A = await app.lib('api');
  for (const [path, token] of [['/api/app/s/messages/5', 'one'], ['/api/app/s/messages/5', 'two'], ['/api/app/s/groups/3/messages', 'one']]) p.db.runSync("INSERT INTO outbox (method, path, body, token, at, tries) VALUES ('POST', ?, ?, ?, 1, 0)", path, JSON.stringify({ body: token }), token);
  assert.deepEqual(A.waitingFor('/api/app/s/messages/5', 'one').map((x) => x.body.body), ['one']);
  assert.deepEqual(A.waitingFor('/api/app/s/messages/5', 'two').map((x) => x.body.body), ['two']);
  assert.deepEqual(A.waitingFor('/api/app/s/groups/3/messages', 'two'), []); assert.deepEqual(A.waitingFor('/api/app/s/messages/5', null), []);
  assert.equal(p.db.getAllSync('SELECT id FROM outbox').length, 3);
});
test('people and watched stories: each account its own', async () => {
  const p = phone(); const app = await openApp(p); const D = await app.lib('localData'); const who = (id) => ({ id, name: 'N' + id, username: 'u' + id, avatar: '', verified: false });
  app.as(1); D.rememberPeople([who(10)]); D.noteStorySeen(7); app.as(2); D.rememberPeople([who(20)]);
  assert.deepEqual([D.localPeople().map((x) => x.id), D.findPeopleLocal('u1').length, [...D.storiesSeenLocal([7])]], [[20], 0, []]);
  app.as(3); assert.deepEqual(D.localPeople(), []); app.as(1); assert.deepEqual([D.localPeople().map((x) => x.id), [...D.storiesSeenLocal([7])]], [[10], [7]]);
  const again = await openApp(p); again.as(1); assert.deepEqual([...(await again.lib('localData')).storiesSeenLocal([7])], [7]);
});
test('recent stickers and searches: each account its own, and those kept before go to the one in use', async () => {
  const p = phone(); p.kv.set('luka.recentStickers', '[{"path":"old"}]'); const app = await openApp(p); const M = await app.lib('mine');
  app.as(1); assert.deepEqual(await M.readMine('luka.recentStickers'), [{ path: 'old' }]); await M.keepMine('luka.recentStickers', [{ path: 'one' }]);
  app.as(2); assert.deepEqual(await M.readMine('luka.recentStickers'), []); await M.keepMine('luka.recentStickers', [{ path: 'two' }]);
  app.as(3); assert.deepEqual(await M.readMine('luka.recentStickers'), []); app.as(1); assert.deepEqual(await M.readMine('luka.recentStickers'), [{ path: 'one' }]);
});
test('a song going up is finished with the account that began it, whoever is in use then, and shows to nobody else', async () => {
  const p = phone(); p.files.add('file:///s.mp3'); const app = await openApp(p); const S = await app.lib('songUpload'); let let_go; const held = new Promise((ok) => { let_go = ok; });
  p.answer = async (path) => (path.endsWith('/file') ? (await held, { parts: ['https://up/x'], piece: 1e7 }) : path.endsWith('/file/done') ? { state: 'ready' } : {});
  app.as(1); S.sendSong('one', { id: 4, title: 'T', uri: 'file:///s.mp3', name: 's.mp3', ext: 'mp3', type: 'audio/mpeg', size: 10, publish: false });
  app.as(2); await S.wakeSongs('two'); assert.deepEqual(Object.keys(S.useSongJobs()), []); let_go();
  await until(() => p.asked.some((x) => x.path.endsWith('/file/done')), 'done'); assert.deepEqual([...new Set(p.asked.map((x) => x.token))], ['one']);
});
test('drafts: the 31st is refused with a word and none is thrown away; the cover stays with it', async () => {
  const p = phone({ files: new Set(['file:///v.mp4', 'file:///c.jpg']) }); const app = await openApp(p); const D = await app.lib('waveDraft'); app.as(1);
  const one = (i) => ({ id: 'd' + i, at: i, media: [{ uri: 'file:///v.mp4', type: 'video' }], cover: 'file:///c.jpg', caption: '', trackId: null, soundStart: 0 });
  for (let i = 1; i <= D.MOST_DRAFTS; i++) await D.saveDraft(one(i), 1, false);
  await assert.rejects(D.saveDraft(one(99), 1, false), /draftsFull/); assert.equal((await D.listDrafts()).length, D.MOST_DRAFTS);
  const kept = (await D.listDrafts()).find((x) => x.id === 'd1'); assert.match(kept.cover, /wave-drafts/); assert.ok(p.files.has(kept.cover));
  await D.saveDraft(one(100)); assert.equal((await D.listDrafts()).length, D.MOST_DRAFTS + 1);
});
