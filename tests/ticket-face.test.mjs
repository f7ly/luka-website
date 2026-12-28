// The picture of who sent a ticket: an account that runs an artist page keeps its picture on that page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { openApp } from './app-lib.mjs';
import { withListeners } from '../src/worker/faces.js';

test('tickets in LuKa Studio carry the picture of the artist page when the account has none itself', async () => {
  const s = setup();
  try {
    s.db.seed('app_listeners', [{ id: 1, name: 'Runs a page', avatar_url: '' }, { id: 2, name: 'Own', avatar_url: '/media/own.jpg' }, { id: 3, name: 'None', avatar_url: '' }]);
    s.db.seed('app_artists', [{ id: 9, name: 'Page', account_id: 1, listener_page: 0, avatar_url: '/media/page.jpg', wave_avatar: '' }]);
    const { createSupabase } = await import('../src/worker/supabase-db.js');
    const got = await withListeners(createSupabase(s.env), [{ id: 1, listener_id: 1 }, { id: 2, listener_id: 2 }, { id: 3, listener_id: 3 }, { id: 4, listener_id: null }]);
    assert.deepEqual(got.map((t) => t.listener?.avatar), ['/media/page.jpg', '/media/own.jpg', '', undefined]);
  } finally { s.done(); }
});

test('your own picture in the app: yours, else your artist page’s, never one of a page you only help with', async () => {
  const { myPicture } = await (await openApp()).lib('myProfile');
  assert.equal(myPicture({ avatar: 'a', artist: { avatar: 'b' } }), 'a');
  assert.equal(myPicture({ avatar: '', artist: { avatar: 'b' } }), 'b');
  assert.equal(myPicture({ avatar: '', artist: { avatar: 'b', waves: { avatar: 'c' } } }), 'c');
  assert.equal(myPicture({ avatar: '', artist: { avatar: 'b', team: true } }), undefined);
  assert.equal(myPicture(null), undefined);
});

test('your mark: an artist page’s counts as yours, one you only help with doesn’t', async () => {
  const { myBadge } = await (await openApp()).lib('myProfile');
  assert.ok(myBadge({ verified: 1 })); assert.ok(myBadge({ verified: false, artist: { verified: true } }));
  assert.equal(myBadge({ verified: false, artist: { verified: true, team: true } }), false); assert.equal(myBadge({}), false);
});
