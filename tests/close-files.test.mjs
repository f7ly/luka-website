// A wave closed to people gets new addresses for its files, and the old ones leave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeFiles, newName } from '../src/worker/close-files.js';
import { createSupabase } from '../src/worker/supabase-db.js';
import { setup } from './helpers.mjs';

const box = (names, failing = []) => { const has = new Set(names); return { has, make: () => ({ async copy(a, b) { if (failing.includes(a)) throw new Error('no'); assert.ok(has.has(a), a); has.add(b); }, async removeMany(l) { l.forEach((x) => has.delete(x)); } }) }; };
const W = { id: 3, account_id: 1, kind: 'video', status: 'live', visibility: 'me', fronted: true, created_at: '2026-12-01T00:00:00Z', video_path: 'waves/1/abc-1080.mp4', poster_path: 'waves/1/abc-cover.jpg', own_sound_path: 'waves/1/abc-sound.m4a', media: ['waves/1/abcp1.jpg'], hide_files: true };

test('new names keep the folder and the kind of file', () => {
  assert.equal(newName('waves/1/abc-1080.mp4', 0, 'k'), 'waves/1/k0-1080.mp4'); assert.equal(newName('waves/1/abcp1.jpg', 3, 'k'), 'waves/1/k3.jpg'); assert.equal(newName('audio/x.m4a', 0, 'k'), null);
});
test('its files move, the old ones go ten minutes later unless something else shows them', async () => {
  const s = setup();
  try {
    s.db.seed('app_waves', [{ ...W }, { ...W, id: 4, hide_files: false, video_path: 'waves/1/open.mp4' }]); s.db.seed('app_system_notes', [{ id: 1, account_id: 1, cover: W.poster_path }]);
    const db = createSupabase(s.env); const old = [W.video_path, W.poster_path, W.own_sound_path, W.media[0]]; const b = box(old); const row = () => s.db.rows('app_waves').find((x) => x.id === 3);
    assert.equal(await closeFiles(db, s.env, b.make), 1);
    const now = [row().video_path, row().poster_path, row().own_sound_path, row().media[0]];
    for (const [i, p] of now.entries()) { assert.notEqual(p, old[i]); assert.ok(b.has.has(p)); assert.ok(b.has.has(old[i]), 'still there for a few minutes'); }
    assert.match(row().video_path, /-1080\.mp4$/); assert.match(row().poster_path, /-cover\.jpg$/); assert.equal(row().hide_files, false); assert.equal(s.db.rows('app_system_notes')[0].cover, row().poster_path);
    assert.equal(s.db.rows('app_waves').find((x) => x.id === 4).video_path, 'waves/1/open.mp4');
    row().files_moved_at = new Date(Date.now() - 11 * 60e3).toISOString();
    await closeFiles(db, s.env, b.make); assert.ok(b.has.has(old[0]), 'not sure: they stay'); assert.ok(row().old_files);
    s.db.rpcs.set('app_files_used', () => [old[2]]); await closeFiles(db, s.env, b.make);
    assert.deepEqual(old.map((p) => b.has.has(p)), [false, false, true, false]); assert.equal(row().old_files, null);
  } finally { s.done(); }
});
test('one that fails half way keeps its files and is tried again', async () => {
  const s = setup();
  try {
    s.db.seed('app_waves', [{ ...W }]); const all = [W.video_path, W.poster_path, W.own_sound_path, W.media[0]]; const b = box(all, [W.own_sound_path]);
    assert.equal(await closeFiles(createSupabase(s.env), s.env, b.make), 0);
    assert.deepEqual([...b.has].sort(), [...all].sort()); assert.equal(s.db.rows('app_waves')[0].hide_files, true); assert.equal(s.db.rows('app_waves')[0].video_path, W.video_path);
  } finally { s.done(); }
});
