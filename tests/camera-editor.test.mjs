// The camera and the editing screens: what's kept, what's cut, and what goes up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp, storage, until } from './app-lib.mjs';

const photo = (uri) => ({ uri, type: 'photo', width: 1080, height: 1920, duration: 0 });
const draft = (media, more = {}) => ({ id: 'd1', media, trackId: null, soundStart: 0, soundVolume: 1, videoVolume: 1, title: '', caption: '', location: '', visibility: 'everyone', allowComments: true, allowDownload: true, ai: false, overlays: [], cover: null, savedAt: '', ...more });
/** A phone that remembers what each file holds, so one written over another is seen. */
const phone = (...files) => { const p = newPhone(); files.forEach((f, i) => { p.files.add(f); p.sizes[f] = 1000 + i; }); return p; };
const A = 'file:///cache/a.jpg', B = 'file:///cache/b.jpg', C = 'file:///cache/c.jpg';

test('a kept draft opened again: a new photo never lands on one that is still in it', async () => {
  const p = phone(A, B, C); const app = await openApp(p); app.as(1); const D = await app.lib('waveDraft');
  await D.saveDraft(draft([photo(A), photo(B)]), 1); let [d] = await D.listDrafts();
  // The first is taken out, a new one put at the end: it would be written where the second is kept.
  await D.saveDraft(draft([d.media[1], photo(C)]), 1); [d] = await D.listDrafts();
  assert.equal(new Set(d.media.map((m) => m.uri)).size, 2, 'two photos, two files'); for (const m of d.media) assert.ok(p.files.has(m.uri), m.uri);
  assert.equal([...p.files].filter((f) => f.includes('/wave-drafts/')).length, 2, 'the one taken out leaves nothing behind');
});
test('a new cover for a kept draft is a new file, and the old one goes', async () => {
  const p = phone(A, B, C); const app = await openApp(p); app.as(1); const D = await app.lib('waveDraft');
  await D.saveDraft(draft([photo(A)], { cover: B }), 1); let [d] = await D.listDrafts(); const was = d.cover;
  await D.saveDraft({ ...d, cover: C }, 1); [d] = await D.listDrafts();
  assert.notEqual(d.cover, was); assert.ok(p.files.has(d.cover)); assert.ok(!p.files.has(was)); assert.ok(p.files.has(d.media[0].uri));
});
test('two drafts kept at the same moment: both stay', async () => {
  const p = phone(A, B); const app = await openApp(p); app.as(1); const D = await app.lib('waveDraft');
  await Promise.all([D.saveDraft({ ...draft([photo(A)]), id: 'x' }, 1), D.saveDraft({ ...draft([photo(B)]), id: 'y' }, 1)]);
  assert.deepEqual((await D.listDrafts()).map((d) => d.id).sort(), ['x', 'y']);
});
test('a kept draft put on your story: every photo of it goes up, though the draft is gone', async () => {
  const p = phone(A, B); storage(p); const ups = [];
  p.answer = async (path, o) => { if (path === '/api/app/w/upload') { const n = ups.length + 1; const at = (x) => ({ url: 'https://up/storage/v1/object/upload/sign/luka-media/waves/1/' + n + x + '?token=KEY', path: n + x }); return { video: at('a.jpg'), poster: at('c.jpg') }; } if (path === '/api/app/w/stories' && o?.method === 'POST') { ups.push(1); return { story: { id: ups.length, kind: 'photo', media: 'm' } }; } return { groups: [] }; };
  const app = await openApp(p); app.as(1); const D = await app.lib('waveDraft'); const S = await app.lib('stories');
  await D.saveDraft(draft([photo(A), photo(B)]), 1); const [d] = await D.listDrafts();
  const list = await S.ownFiles(d.media.map((m) => ({ main: { uri: m.uri, type: 'image/jpeg' }, ext: 'jpg', poster: null, kind: 'photo', duration: 0, trackId: null, soundStart: 0, caption: '', asArtist: false, overlays: [], stickers: [], audience: 'everyone' })));
  const going = S.postStories(list, 't', { id: 1, name: 'P', username: 'p', avatar: '', verified: false }); await D.removeDraft(d.id); await going;
  await until(() => ups.length === 2, 'both up'); assert.equal(S.storyPostingNow(), null);
  assert.equal([...p.files].filter((f) => f.includes('/story-keep/')).length, 2, 'both files were there to send');
});
test('a kept story is found where the app is now, after it was installed again', async () => {
  const p = phone(); const app = await openApp(p); const D = await app.lib('waveDraft');
  assert.equal(D.here('file:///old/Documents/story-drafts/17/a.jpg'), 'file:///app/story-drafts/17/a.jpg');
});
test('how long to film, and how long it plays for', async () => {
  const { filmLimit, playedSeconds, openTrim, stillAt } = await (await openApp()).lib('waveEdit');
  assert.deepEqual([[60, 1], [60, 2], [60, 0.5], [15, 0.5], [15, 1.5]].map(([s, v]) => filmLimit(s, v) / v), [60, 60, 60, 15, 15]);
  assert.equal(playedSeconds(120, { speed: 2 }), 60); assert.equal(playedSeconds(50, { speed: 0.5 }), 100); assert.equal(playedSeconds(50, { trimStart: 10, trimEnd: 20 }), 10);
  assert.deepEqual(openTrim(0, 120, 120, 60), { from: 0, to: 60 }); assert.deepEqual(openTrim(5, 20, 50, 60), { from: 5, to: 20 }); assert.deepEqual(openTrim(0, 0, 40, 60), { from: 0, to: 40 });
  assert.equal(stillAt(20, 40), 20.5); assert.equal(stillAt(0, 0.4), 0.2);
});
test('a row of many photos that was moved along: it lands where the finger is', async () => {
  const { placeInRow } = await (await openApp()).lib('waveEdit');
  assert.equal(placeInRow(40, 16, 0, 42, 6, 20), 0); assert.equal(placeInRow(40, 16, 480, 42, 6, 20), 10); assert.equal(placeInRow(9999, 16, 480, 42, 6, 20), 19);
});
test('the part is changed: words stay on their moment, and none is lost', async () => {
  const { retime, voiceWithin } = await (await openApp()).lib('waveEdit');
  assert.deepEqual(retime([{ from: 5, to: 8 }, { text: 'all' }, { from: 1, to: 2 }], 4, 10), [{ from: 1, to: 4 }, { text: 'all' }, { from: undefined, to: undefined }]);
  assert.equal(voiceWithin({ from: 20, seconds: 4 }, 10).from, 6); assert.equal(voiceWithin({ from: 2, seconds: 4 }, 10).from, 2); assert.equal(voiceWithin(undefined, 10), undefined);
});
test('photos a page at a time: never the same page twice, nor one from the album before', async () => {
  const { pageTurns } = await (await openApp()).lib('waveEdit'); const p = pageTurns();
  const first = p.begin(true); assert.equal(p.begin(false), 0); p.end(first); const second = p.begin(false); assert.ok(second);
  const other = p.begin(true); assert.equal(p.now(second), false); p.end(second); assert.equal(p.begin(false), 0); p.end(other); assert.ok(p.begin(false));
});
