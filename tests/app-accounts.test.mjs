// Two accounts on one phone: what one is making stays with it, and a post goes out once and from the right account.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp, until } from './app-lib.mjs';

const draft = (id, extra = {}) => ({ id, media: [{ uri: 'file:///cache/' + id + '.mp4', type: 'video', width: 1, height: 1, duration: 3 }], title: '', caption: id, savedAt: '', ...extra });
const phoneWith = (...files) => { const p = newPhone(); for (const f of files) p.files.add('file:///cache/' + f); return p; };
const slots = { video: { url: 'https://up/v', path: 'waves/1/a.mp4' }, poster: { url: 'https://up/p', path: 'waves/1/a-cover.jpg' } };
const input = (id, who) => ({ draft: draft(id), cover: '', token: 'token-' + who, list: 'person:' + who, ext: 'mp4', main: { uri: 'file:///cache/' + id + '.mp4', type: 'video/mp4' }, extra: [], poster: null, body: { caption: id } });
const server = (p, { lose = 0 } = {}) => { p.answer = async (path) => {
  if (path === '/api/app/w/upload') return slots;
  if (path === '/api/app/w/waves') { if (lose-- > 0) throw Object.assign(new Error('no answer'), { status: 0 }); return { wave: { id: 7, kind: 'video', video: 'v', poster: 'p' } }; }
  return {};
}; };

test('drafts of one account are not shown to the other; ones kept before this are the first account’s', async () => {
  const p = phoneWith('a.mp4', 'b.mp4'); p.kv.set('luka.waveDrafts', JSON.stringify([draft('old')]));
  const app = await openApp(p); const D = await app.lib('waveDraft'); await (await app.lib('who')).setFirst(1);
  app.as(1); await D.saveDraft(draft('a')); app.as(2); await D.saveDraft(draft('b'));
  assert.deepEqual((await D.listDrafts()).map((d) => d.id), ['b']);
  app.as(1); assert.deepEqual((await D.listDrafts()).map((d) => d.id), ['a', 'old']);
  await D.removeDraft('a'); app.as(2); assert.deepEqual((await D.listDrafts()).map((d) => d.id), ['b']);
  app.as(1); assert.deepEqual((await D.listDrafts()).map((d) => d.id), ['old']);
});
test('many drafts of one account never push out the other’s', async () => {
  const app = await openApp(phoneWith('a.mp4')); const D = await app.lib('waveDraft');
  app.as(1); await D.saveDraft(draft('a')); app.as(2);
  for (let i = 0; i < 33; i++) await D.saveDraft(draft('n' + i, { media: [{ uri: 'x', type: 'photo' }] }));
  app.as(1); assert.deepEqual((await D.listDrafts()).map((d) => d.id), ['a']);
});
test('what was being made when the app closed comes back to its own account', async () => {
  const p = phoneWith('a.mp4'); const app = await openApp(p); let D = await app.lib('waveDraft');
  app.as(1); await D.noteUnsaved(draft('a')); 
  const again = await openApp(p); D = await again.lib('waveDraft');
  again.as(2); assert.equal(await D.takeUnsaved(), null);
  again.as(1); assert.equal((await D.takeUnsaved())?.id, 'a');
});
test('a wave that failed is not offered to the other account, and is still there for its own', async () => {
  const p = phoneWith('a.mp4', 'b.mp4'); const app = await openApp(p); const U = await app.lib('waveUpload'); const D = await app.lib('waveDraft');
  p.answer = async () => { throw Object.assign(new Error('down'), { status: 500 }); };
  U.pace.stuck = 40; app.as(1); U.startUpload(input('a', 1)); await until(() => U.useUpload()?.state === 'failed', 'failed');
  app.as(2); assert.equal(U.useUpload(), null);
  assert.deepEqual(await D.listDrafts(), [], 'kept in the drafts of the one who made it');
  server(p); U.retryUpload(); await new Promise((r) => setTimeout(r, 30));
  assert.ok(!p.asked.some((x) => x.path === '/api/app/w/waves'), 'the other account cannot send it');
  U.startUpload(input('b', 2)); await until(() => U.useUpload()?.state === 'done', 'b up'); U.dismissUpload();
  // Closed and opened as the other account: its own is still there.
  const again = await openApp(p); const V = await again.lib('waveUpload');
  again.as(2); await V.wakeUpload('token-2'); assert.equal(V.useUpload(), null);
  again.as(1); await V.wakeUpload('token-1'); assert.equal(V.useUpload()?.state, 'failed');
  V.retryUpload(); await until(() => V.useUpload()?.state === 'done', 'a up');
  const last = p.asked.filter((x) => x.path === '/api/app/w/waves').at(-1);
  assert.deepEqual([last.token, last.body.caption], ['token-1', 'a']);
});
test('a failed wave kept before this update goes to the account that made it', async () => {
  const p = phoneWith(); p.files.add('file:///app/wave-keep/a-0.mp4');
  p.kv.set('luka.waveUpload', JSON.stringify({ ...input('a', 1), token: null, main: { uri: 'file:///app/wave-keep/a-0.mp4', type: 'video/mp4' }, at: Date.now() }));
  const app = await openApp(p); const U = await app.lib('waveUpload');
  app.as(2); await U.wakeUpload('token-2'); assert.equal(U.useUpload(), null);
  assert.ok(p.files.has('file:///app/wave-keep/a-0.mp4'), 'its file is kept');
  app.as(1); await U.wakeUpload('token-1'); assert.equal(U.useUpload()?.state, 'failed');
});
test('trying again says it is the same wave', async () => {
  const p = phoneWith('a.mp4', 'b.mp4'); server(p, { lose: 1 }); const app = await openApp(p); const U = await app.lib('waveUpload');
  U.pace.stuck = 40; app.as(1); U.startUpload(input('a', 1)); await until(() => U.useUpload()?.state === 'failed', 'failed');
  U.retryUpload(); await until(() => U.useUpload()?.state === 'done', 'up'); U.dismissUpload();
  U.startUpload(input('b', 1)); await until(() => U.useUpload()?.state === 'done', 'b up');
  const keys = p.asked.filter((x) => x.path === '/api/app/w/waves').map((x) => x.body.key);
  assert.ok(keys[0]); assert.equal(keys[0], keys[1]); assert.notEqual(keys[1], keys[2]);
});
test('a wave the server already has is not sent again', async () => {
  const p = phoneWith('a.mp4'); p.answer = async (path) => (path === '/api/app/w/upload' ? { posted: { id: 7, kind: 'video', video: 'v', poster: 'p' } } : {});
  const app = await openApp(p); const U = await app.lib('waveUpload');
  app.as(1); U.startUpload(input('a', 1)); await until(() => ['done', 'failed'].includes(U.useUpload()?.state), 'done');
  assert.equal(U.useUpload().state, 'done'); assert.equal(p.sent.length, 0);
});

const story = (id) => ({ main: { uri: 'file:///cache/' + id + '.jpg', type: 'image/jpeg' }, ext: 'jpg', poster: null, kind: 'photo', duration: 0, trackId: null, soundStart: 0, caption: id, asArtist: false, overlays: [], stickers: [], audience: 'everyone', videoMuted: false, allowReplies: true, filter: '' });
const face = (id) => ({ id, name: 'P' + id, username: 'p' + id, avatar: '', verified: false });
test('a story that failed goes out from the account that made it, never the other', async () => {
  const p = phoneWith('a.jpg', 'b.jpg'); const app = await openApp(p); const S = await app.lib('stories');
  p.answer = async (path) => { if (path === '/api/app/w/stories') return { groups: [] }; throw Object.assign(new Error('Too many.'), { status: 429 }); };
  app.as(1); await S.postStories([story('a')], 'token-1', face(1)); assert.equal(S.storyPostingNow(), 'failed');
  app.as(2); await S.loadStories('token-2');
  assert.equal(S.storyPostingNow(), null); assert.equal(S.storiesNow().length, 0, 'not on the other account’s ring');
  p.answer = async (path, o) => (path === '/api/app/w/upload' ? slots : o?.method === 'POST' ? {} : { groups: [] });
  p.asked.length = 0; await S.postStories([story('b')], 'token-2', face(2));
  const sent = () => p.asked.filter((x) => x.path === '/api/app/w/stories' && x.method === 'POST').map((x) => [x.token, x.body.caption]);
  assert.deepEqual(sent(), [['token-2', 'b']]);
  // Closed and opened again as the other: it waits for its own account.
  const again = await openApp(p); const R = await again.lib('stories'); p.asked.length = 0;
  again.as(2); await R.wakeStories('token-2'); assert.deepEqual(sent(), []);
  again.as(1); await R.wakeStories('token-1'); await until(() => sent().length, 'sent'); assert.deepEqual(sent(), [['token-1', 'a']]);
});
test('stories waiting from before this update carry on from the account that made them', async () => {
  const p = phoneWith(); p.files.add('file:///app/story-keep/a.jpg');
  p.kv.set('luka.storiesWaiting', JSON.stringify({ at: Date.now(), owner: face(1), list: [{ ...story('a'), main: { uri: 'file:///app/story-keep/a.jpg', type: 'image/jpeg' } }] }));
  p.answer = async (path, o) => (path === '/api/app/w/upload' ? slots : o?.method === 'POST' ? {} : { groups: [] });
  const app = await openApp(p); const S = await app.lib('stories'); const sent = () => p.asked.filter((x) => x.path === '/api/app/w/stories' && x.method === 'POST').map((x) => x.token);
  app.as(2); await S.wakeStories('token-2'); assert.deepEqual(sent(), []);
  app.as(1); await S.wakeStories('token-1'); await until(() => sent().length, 'sent'); assert.deepEqual(sent(), ['token-1']);
});
test('story drafts are each account’s own, and older ones the first account’s', async () => {
  const p = newPhone(); p.os = 'web'; p.kv.set('luka.storyDrafts', JSON.stringify([{ id: 1, at: 1, cover: '', data: { items: [] } }]));
  const app = await openApp(p); const L = await app.lib('localData'); await (await app.lib('who')).setFirst(2);
  app.as(1); await L.saveStoryDraft([{ uri: 'a', kind: 'photo' }], {}); await new Promise((r) => setTimeout(r, 5));
  app.as(2); assert.deepEqual(L.storyDrafts().map((d) => d.id), [1]);
  await L.saveStoryDraft([{ uri: 'b', kind: 'photo' }], {}); assert.equal(L.storyDrafts().length, 2);
  L.deleteStoryDraft(L.storyDrafts()[0].id); app.as(1); assert.equal(L.storyDrafts().length, 1, 'the other’s is still there');
});

test('a story that could not be deleted comes back, and says so', async () => {
  const p = newPhone(); const app = await openApp(p); const S = await app.lib('stories'); app.as(1);
  p.answer = async () => ({ groups: [{ key: 'person:1', owner: face(1), mine: true, latest: '', allSeen: true, stories: [{ id: 5, at: '', mine: true, seen: true, kind: 'photo' }, { id: 6, at: '', mine: true, seen: true, kind: 'photo' }] }] });
  await S.loadStories('token-1');
  p.answer = async () => { throw Object.assign(new Error('no'), { status: 500 }); };
  await assert.rejects(() => S.deleteStory(5, 'token-1'));
  assert.deepEqual(S.storiesNow()[0].stories.map((s) => s.id), [5, 6]);
});

test('a change to a wave that did not go through is put back', async () => {
  const p = newPhone(); const app = await openApp(p); const C = await app.lib('waveChange'); app.as(1);
  p.answer = async () => { throw Object.assign(new Error('no'), { status: 500 }); };
  const wave = { id: 4, visibility: 'everyone', allowComments: true };
  await assert.rejects(() => C.changeWave(wave, { visibility: 'me' }, 'token-1')); assert.equal(p.waves.get(4).visibility, 'everyone');
  await assert.rejects(() => C.deleteWave(4, 'token-1')); assert.deepEqual(p.dropped, []);
  p.answer = async () => ({}); await C.changeWave(wave, { visibility: 'me' }, 'token-1'); assert.equal(p.waves.get(4).visibility, 'me');
  await C.deleteWave(4, 'token-1'); assert.deepEqual(p.dropped, [4]);
});
test('a wave put on your story is for the same people', async () => {
  const app = await openApp(); const S = await app.lib('stories');
  assert.deepEqual(['everyone', 'followers', 'friends', 'me'].map(S.storyAudience), ['everyone', 'followers', 'friends', null]);
});

test('back from the editor to the gallery: the same ones chosen again carry on as they were left, others start afresh', async () => {
  const app = await openApp(phoneWith('a.jpg')); const D = await app.lib('waveDraft');
  const left = { id: 'x', media: [{ uri: 'file:///a.jpg', type: 'photo', width: 1, height: 1, duration: 0 }], overlays: [{ text: 'hi' }] };
  assert.equal(D.carryOn(':1'), false); D.leaveAs(left);
  assert.equal(D.carryOn(':1'), true); assert.equal(D.takeDraft().overlays[0].text, 'hi');
  // Others chosen: what was left goes, and choosing the first again starts afresh.
  D.leaveAs(left); assert.equal(D.carryOn(':1,2'), false); assert.equal(D.carryOn(':1'), false);
  // Nothing worth keeping yet.
  D.leaveAs(null); assert.equal(D.carryOn(':1'), false);
});
