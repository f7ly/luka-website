import { readFileSync } from 'node:fs';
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
const tables = (p) => p.db.execSync('CREATE TABLE outbox (id INTEGER PRIMARY KEY, method TEXT, path TEXT, body TEXT, token TEXT, at INTEGER, tries INTEGER); CREATE TABLE answers (key TEXT PRIMARY KEY, data TEXT, at INTEGER)');
test('messages written with no connection and sent too quickly at once wait their turn; one that can’t be sent goes', async () => {
  const p = phone(); tables(p); const app = await openApp(p); const A = await app.lib('api'); const was = globalThis.fetch;
  const say = (id) => p.db.runSync("INSERT INTO outbox (method, path, body, token, at, tries) VALUES ('POST', '/api/app/s/messages/5', ?, 'one', 1, 0)", JSON.stringify({ body: String(id) }));
  const left = () => p.db.getAllSync('SELECT body FROM outbox ORDER BY id').map((r) => JSON.parse(r.body).body);
  try {
    [1, 2, 3, 4].forEach(say); let room = 2; const got = [];
    globalThis.fetch = async (_u, o) => { const b = JSON.parse(o.body).body; if (b === '1') return new Response('{"error":"no"}', { status: 403 }); if (room-- <= 0) return new Response('{"error":"Slow down a little."}', { status: 429 }); got.push(b); return new Response('{}'); };
    await A.flushOutbox(); assert.deepEqual(got, ['2', '3']); assert.deepEqual(left(), ['4']);
    room = 5; await A.flushOutbox(); assert.deepEqual(got, ['2', '3', '4']); assert.deepEqual(left(), []);
  } finally { globalThis.fetch = was; }
});
test('an account taken off the phone leaves none of its answers there, whatever its key looks like', async () => {
  const p = phone(); tables(p); const app = await openApp(p); const A = await app.lib('api'); const key = 'secret-ab_cd_efghij'; const other = 'secret-abXcdXefghij';
  for (const t of [key, other]) p.db.runSync('INSERT INTO answers VALUES (?, ?, 1)', t.slice(-12) + ' /api/app/me', '{}');
  A.keepAnswer('/api/app/w/profile/person/1', key, { a: 1 }); A.forgetAnswers(key); await new Promise((ok) => setTimeout(ok, 1000));
  assert.deepEqual(p.db.getAllSync('SELECT key FROM answers').map((r) => r.key), [other.slice(-12) + ' /api/app/me']);
});
test('a download taken off (or added) with no connection reaches the account once there is one, and whoever asks waits for it', async () => {
  const p = phone(); tables(p); const app = await openApp(p); const A = await app.lib('api'); const was = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw new TypeError('Network request failed'); };
    await A.api('/api/app/s/downloads', { method: 'DELETE', body: { ids: [7] }, token: 'one' }).catch(() => {});
    await A.api('/api/app/s/downloads', { method: 'POST', body: { ids: [8] }, token: 'one' }).catch(() => {});
    const got = []; globalThis.fetch = async (u, o) => { await new Promise((ok) => setTimeout(ok, 10)); got.push(o.method + ' ' + String(u).split('/').pop() + ' ' + o.body); return new Response('{}'); };
    A.flushOutbox(); await A.flushOutbox();
    assert.deepEqual(got, ['DELETE downloads {"ids":[7]}', 'POST downloads {"ids":[8]}']);
  } finally { globalThis.fetch = was; }
});
test('the list of downloads is read after what waited has gone up', () => {
  const s = readFileSync(new URL('../app/src/lib/downloadSync.tsx', import.meta.url), 'utf8');
  assert.match(s, /await flushOutbox\(\)[^\n]*\n[^\n]*api<\{ ids: number\[\] \}>\('\/api\/app\/s\/downloads'/);
});
test('songs taken off are already out of the account’s list when the phone writes it down', async () => {
  const app = await openApp(phone()); const C = await app.lib('songCache'); const wrote = [];
  C.setOwnedDownloads(['a.mp3', 'b.mp3', 'c.mp3']);
  C.onDownloadChange({ remove: (gone) => wrote.push([gone.map(C.nameOfSong), C.ownedNames()]) });
  await C.removeDownloads(['https://x/a.mp3']); await C.removeAllDownloads();
  assert.deepEqual(wrote, [[['a.mp3'], ['b.mp3', 'c.mp3']], [['b.mp3', 'c.mp3'], []]]);
});
