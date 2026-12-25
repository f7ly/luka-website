// The phone's albums: which one is everything, and what comes first in the list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPhone, openApp } from './app-lib.mjs';

const P = await (await openApp(newPhone())).lib('phonePhotos');
const a = (id, title, assetCount, type = 'smartAlbum') => ({ id, title, assetCount, type });
const phone = [a('v', 'Videos', 5389), a('p', 'Pinterest', 713, 'album'), a('s', 'Recently Saved', 13057), a('r', 'Recents', 13348), a('e', 'Hidden', 0), a('x', 'Recents', 4, 'album')];

test('everything is the phone’s own Recents, in any language, never one somebody made', () => {
  assert.equal(P.allOf(phone), 'r'); assert.equal(P.allOf([a('1', 'Récents', 90), a('2', 'Vidéos', 20), a('3', 'Mine', 90, 'album')], 90), '1'); assert.equal(P.allOf([]), '');
  assert.equal(P.allOf([a('2', 'Vidéos', 20), a('4', 'Favoris', 5)], 90), '', 'never one that leaves photos out');
});
test('Recents is not said twice, and Recently Saved comes first', () => {
  assert.deepEqual(P.inOrder(phone, 'r').map((x) => x.id), ['s', 'v', 'p', 'x']);
  assert.deepEqual(P.inOrder([a('v', 'Videos', 50), a('s', 'Recently Saved', 9)], '').map((x) => x.id), ['s', 'v']);
});
test('Favorites stands right after Recents, before Recently Saved', () => {
  assert.deepEqual(P.inOrder([...phone, a('f', 'Favorites', 3)], 'r').map((x) => x.id)[0], 'f'); assert.equal(P.inOrder([...phone, a('f', 'المفضلة', 3)], 'r')[0].id, 'f');
  assert.notEqual(P.inOrder([...phone, a('m', 'Favorites', 3, 'album')], 'r')[0].id, 'm', 'one somebody made with that name stays in its place');
});
const lib = (rows) => { const asked = []; return { asked, getAlbumsAsync: async () => phone, getAssetsAsync: async (q) => { asked.push(q); return rows(q); } }; };
test('photos are read in the phone’s order from its album of everything, the next page from the same place', async () => {
  const ML = lib(() => ({ assets: [], endCursor: 'c', hasNextPage: true, totalCount: 7 })); const one = await P.readPhotos(ML, { first: 90 });
  assert.equal(ML.asked[0].album, 'r'); assert.equal(ML.asked[0].sortBy, undefined, 'its own order: by when it was saved'); assert.equal(one.from, 'r');
  await P.readPhotos(ML, { first: 90, after: 'c', from: one.from }); assert.deepEqual([ML.asked[1].album, ML.asked[1].after], ['r', 'c']);
  await P.readPhotos(ML, { first: 90, album: 'p' }); assert.equal(ML.asked[2].album, 'p');
});
test('an album kept from another phone: everything is read without it', async () => {
  const ML = lib((q) => { if (q.album) throw new Error('no album'); return { assets: [1] }; }); const p = await P.readPhotos(ML, { first: 1 });
  assert.deepEqual([p.assets, p.from], [[1], '']);
});
