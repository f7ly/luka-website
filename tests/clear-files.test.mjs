import test from 'node:test'; import assert from 'node:assert/strict'; import { clearFiles } from '../src/worker/clear-files.js';
const world = ({ list = '14,18', hidden = [14, 18], fail = () => false } = {}) => {
  const tracks = [...Array(250)].map((_, i) => ({ id: i + 1, artist_id: i % 2 ? 14 : 18, media_url: '/media/audio/' + (i + 1) + '.m4a' }));
  tracks.push({ id: 300, artist_id: 2, media_url: '/media/audio/300.m4a' }, { id: 301, artist_id: 14, media_url: '/media/hand/301.mp3' });
  const gone = [];
  const db = {
    async select(table, q) {
      if (table === 'app_private') return list ? [{ value: list }] : [];
      if (table === 'app_artists') return hidden.map((id) => ({ id }));
      const ids = q.match(/artist_id=in\.\(([\d,]+)\)/)[1].split(',').map(Number); const after = Number(q.match(/id=gt\.(\d+)/)[1]);
      return tracks.filter((t) => ids.includes(t.artist_id) && t.media_url.startsWith('/media/audio/') && t.id > after).slice(0, 100);
    },
    async update(_, q, patch) { for (const id of q.match(/\((.*)\)/)[1].split(',').map(Number)) Object.assign(tracks.find((t) => t.id === id), patch); },
  };
  return { db, tracks, gone, storage: { async removeMany(keys) { if (fail(keys)) throw new Error('no'); gone.push(...keys); } } };
};
test('only the files of the pages asked for go, a hundred at a time, and their links with them', async () => {
  const w = world(); assert.equal(await clearFiles(w.db, w.storage), true);
  assert.equal(w.gone.length, 250); assert.ok(!w.gone.includes('audio/300.m4a')); assert.ok(w.gone.every((k) => k.startsWith('audio/')));
  assert.equal(w.tracks.filter((t) => t.media_url).length, 2); assert.equal(await clearFiles(w.db, w.storage), false);
});
test('a hundred that failed keep their links and the rest go on', async () => {
  const w = world({ fail: (k) => k.includes('audio/101.m4a') }); await clearFiles(w.db, w.storage);
  assert.equal(w.gone.length, 150); assert.equal(w.tracks.filter((t) => t.media_url).length, 102);
});
test('one page showing again, or nothing asked: nothing goes', async () => {
  for (const w of [world({ hidden: [14] }), world({ list: '' })]) { assert.equal(await clearFiles(w.db, w.storage), false); assert.equal(w.gone.length, 0); }
});
