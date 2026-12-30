// What a message answers is told over it with its picture: the wave's own, a photo's, a video's first one; never one that's
// looked at once, nor one taken back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp } from './app-lib.mjs';

test('the picture shown for a message that is answered', async () => {
  const app = await openApp(newPhone()); const { answeredPic, waveOf } = await app.lib('answered');
  const to = (x) => ({ id: 5, mine: false, gone: false, body: '', trackId: null, media: '', ...x });
  const link = 'look https://app.lukahere.com/wave?id=740'; assert.equal(waveOf(link), 740); assert.equal(waveOf(link + ' nice'), 0);
  assert.equal(answeredPic(to({ body: link }), undefined, { kind: 'video', poster: 'p.jpg' }), 'p.jpg');
  assert.equal(answeredPic(to({ body: link }), undefined, { kind: 'photo', photos: ['a.jpg'] }), 'a.jpg');
  assert.equal(answeredPic(to({ body: link }), undefined, null), '', 'gone since');
  assert.equal(answeredPic(to({ media: 'photo' }), { media: { kind: 'photo', url: 'x.jpg' } }), 'x.jpg');
  assert.equal(answeredPic(to({ media: 'video' }), { media: { kind: 'video', url: 'x.mp4', poster: 'x.jpg' } }), 'x.jpg');
  assert.equal(answeredPic(to({ media: 'photo' }), { media: { kind: 'photo', url: 'x.jpg', once: true } }), '');
  assert.equal(answeredPic(to({ media: 'photo', gone: true }), { media: { kind: 'photo', url: 'x.jpg' } }), '');
  assert.equal(answeredPic(to({ media: 'photo' })), '', 'further back than what was read');
  assert.equal(answeredPic(to({ trackId: 9 }), undefined, undefined, 'c.jpg'), 'c.jpg'); assert.equal(answeredPic(to({ body: 'hi', trackId: 9 }), undefined, undefined, 'c.jpg'), '');
});
