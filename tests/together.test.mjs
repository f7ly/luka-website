// A song of two artists' (app_tracks.with_ids): once in the app, under both names and on both pages.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ownersOf, withCompanies } from '../app/src/lib/singers.ts';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('a song belongs to its artist first, then to whoever made it with them, each once', () => {
  assert.deepEqual(ownersOf({ artistId: 1, withIds: [2, 1] }), [1, 2]); assert.deepEqual(ownersOf({ artistId: 1 }), [1]); assert.deepEqual(ownersOf({ artistId: null }), []);
});

test("it stays on the second one's page when a company's songs join that page too", () => {
  const pages = [{ id: 1, name: 'A', verified: true }, { id: 2, name: 'B', verified: true }, { id: 63, name: 'Rotana', username: 'Rotana', verified: 'music' }];
  const songs = [{ id: 1, artistId: 1, withIds: [2], title: 'both', order: 5 }, { id: 2, artistId: 63, title: 'B - other', order: 9 }];
  assert.deepEqual(withCompanies(songs, pages).get(2).map((x) => x.id), [1, 2]);
});

test('the server sends who it is with, and the app names and opens each of them', () => {
  const api = read('src/worker/app-api.js'), sql = read('supabase/migrations/20270226_together.sql'), catalog = read('app/src/lib/catalog.tsx');
  assert.match(api, /genre,with_ids&published=eq\.1/); assert.match(api, /if \(!t\.with_ids\?\.length\) delete t\.with_ids/); assert.match(sql, /genre, with_ids from app_tracks/); assert.match(sql, /grant execute on function app_catalog_songs\(\) to service_role/);
  assert.match(catalog, /withIds: row\.with_ids\.map\(Number\)/); assert.match(catalog, /for \(const id of ownersOf\(x\)\)/); assert.match(catalog, /each\.map\(\(a\) => a\.name\)\.join\(' & '\)/);
  assert.match(read('app/src/components/TrackMenu.tsx'), /\.each \|\| \[catalog\.artistOf\(track\)\]/); assert.equal(read('app/src/app/player.tsx').match(/\.each \|\| \[/g).length, 3);
});
