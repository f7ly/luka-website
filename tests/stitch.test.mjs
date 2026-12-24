// Stitch: only what may be reused, and gone when it's gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { stitchIn, stitchesOf } from '../src/worker/stitch.js';
import { extraEdits } from '../src/worker/waves-more.js';
import { createSupabase } from '../src/worker/supabase-db.js';
const num = (v, lo, hi, d = lo) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : d);
test('stitch: allowed, cut to five seconds, and shown only while the other wave is there', async () => {
  const s = setup(); try {
    await s.person(1); const b = await s.person(2); s.wave(5, 1, { kind: 'video', duration: 20, visibility: 'everyone', video_path: 'waves/1/a.mp4' }); s.wave(6, 1, { kind: 'photo', visibility: 'everyone' }); s.wave(7, 1, { kind: 'video', visibility: 'everyone', allow_reuse: false });
    const db = createSupabase(s.env); const h = { db, num, canSee: async () => true, mayReuse: async (w) => w.allow_reuse !== false };
    assert.deepEqual(await stitchIn({ id: 5, from: 12, seconds: 60 }, h), { id: 5, from: 12, seconds: 5 }); assert.equal(await stitchIn({ id: 6 }, h), null); assert.equal(await stitchIn({ id: 7 }, h), null); assert.equal(await stitchIn({ id: 99 }, h), null);
    s.wave(8, 2, { kind: 'video', visibility: 'everyone', stitch: { id: 5, from: 12, seconds: 4 } });
    const see = (private_ = false, off = []) => stitchesOf([s.db.rows('app_waves').at(-1)], { db, me: 2, authors: async () => () => ({ name: 'A', username: 'a' }), settingsOf: async () => () => ({ private: private_, duets: 'everyone' }), blockedWith: async () => new Set(off), publicFile: (p) => p }).then((f) => f({ stitch: { id: 5, from: 12, seconds: 4 } }));
    assert.equal((await see()).stitch.seconds, 4); assert.deepEqual(await see(true), {}); assert.deepEqual(await see(false, [1]), {});
    s.db.rows('app_waves')[0].status = 'removed'; assert.deepEqual(await see(), {}); assert.ok(b);
  } finally { s.done(); }
});
test('edits: only the paces and voices there are', () => {
  assert.deepEqual(extraEdits({ pace: 1, motion: 'zoom' }, { num, me: 1 }), { motion: 'zoom', pace: 1 }); assert.deepEqual(extraEdits({ pace: 0.01 }, { num, me: 1 }), {});
  assert.equal(extraEdits({ voice: { path: 'waves/1/cabc.m4a', seconds: 3, effect: 'tiny' } }, { num, me: 1 }).voice.effect, 'tiny'); assert.equal(extraEdits({ voice: { path: 'waves/1/cabc.m4a', effect: 'x' } }, { num, me: 1 }).voice.effect, undefined);
});
test('places: only from waves you could open; an artist is told by their page name', async () => {
  const s = setup(); try {
    const a = await s.person(1); await s.person(2); await s.person(3); s.wave(5, 2, { visibility: 'everyone', location: 'Corniche' }); s.wave(6, 3, { visibility: 'everyone', location: 'My home' }); s.db.seed('app_wave_settings', [{ account_id: 3, private: true }]);
    assert.deepEqual((await s.call('GET', '/api/app/w/places', { token: a })).data.places.map((p) => p.name), ['Corniche']);
  } finally { s.done(); }
});
