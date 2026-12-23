// Original sounds: a wave's own sound gets its maker's name, others can use it while it's open to them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

test('an unknown sound becomes an original one; used by others; closed ones are not', async () => {
  const s = setup();
  try {
    const a = await s.person(10); const b = await s.person(11);
    s.wave(1, 10, { own_sound_path: 'waves/10/v1-sound.m4a' }); s.wave(2, 11, { matched_wave_id: 1 }); s.wave(3, 10, { own_sound_path: 'waves/10/v3-sound.m4a', allow_reuse: false });
    const one = (await s.call('GET', '/api/app/w/waves/1', { token: b })).data.wave.original;
    assert.equal(one.by, 'Person 10'); assert.equal(one.played, false); assert.equal(one.open, true); assert.match(one.url, /v1-sound\.m4a$/);
    assert.equal((await s.call('GET', '/api/app/w/waves/2', { token: b })).data.wave.original.waveId, 1);
    const post = (id) => s.call('POST', '/api/app/w/waves', { token: b, body: { video: 'waves/11/abc.mp4', poster: 'waves/11/abc-cover.jpg', trackId: -id } });
    const made = await post(1); assert.equal(made.status, 200); assert.equal(made.data.wave.original.played, true); assert.equal(made.data.wave.trackId, null);
    Object.assign(s.db.rows('app_waves').find((w) => w.id === made.data.wave.id), { status: 'live', visibility: 'everyone' }); // (the database's own defaults)
    assert.equal((await post(3)).status, 400);
    assert.deepEqual((await s.call('GET', '/api/app/w/original/1', { token: b })).data.waves.map((w) => w.id).sort(), [1, 2, made.data.wave.id].sort());
    assert.equal((await s.call('GET', '/api/app/w/waves/1/checks', { token: a })).data.sound, 'own');
    assert.equal((await s.call('GET', '/api/app/w/waves/1/checks', { token: b })).status, 403);
    assert.equal((await s.call('POST', '/api/app/w/check', { token: b, body: { picture: 'x' } })).data.state, 'later');
  } finally { s.done(); }
});
