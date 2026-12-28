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

test("the sound's cover is its wave's own picture, also when someone else uses it; a private or closed wave's picture is never given away", async () => {
  const s = setup();
  try {
    await s.person(10); const b = await s.person(11); await s.person(12);
    s.wave(1, 10, { own_sound_path: 'waves/10/v1-sound.m4a', poster_path: 'waves/10/v1-cover.jpg' }); s.wave(2, 11, { sound_wave_id: 1 });
    s.wave(3, 10, { kind: 'photo', video_path: 'waves/10/p1.jpg', poster_path: '', own_sound_path: 'waves/10/v3-sound.m4a' }); s.wave(4, 11, { matched_wave_id: 3 });
    s.wave(5, 10, { own_sound_path: 'waves/10/v5-sound.m4a', poster_path: 'waves/10/v5-cover.jpg', visibility: 'me' }); s.wave(6, 11, { sound_wave_id: 5 });
    s.wave(7, 12, { own_sound_path: 'waves/12/v7-sound.m4a', poster_path: 'waves/12/v7-cover.jpg' }); s.wave(8, 11, { sound_wave_id: 7 }); s.db.rows('app_wave_settings').push({ account_id: 12, private: true });
    const cover = async (id) => (await s.call('GET', '/api/app/w/waves/' + id, { token: b })).data.wave.original.cover || '';
    assert.match(await cover(1), /v1-cover\.jpg$/); assert.match(await cover(2), /v1-cover\.jpg$/); assert.match(await cover(4), /p1\.jpg$/);
    assert.doesNotMatch(await cover(6), /v5-cover/); assert.doesNotMatch(await cover(8), /v7-cover/);
  } finally { s.done(); }
});

test("a wave's own sound can be saved, and shows with your saved sounds while the wave can be seen", async () => {
  const s = setup();
  try {
    await s.person(10); const b = await s.person(11);
    s.wave(1, 10, { own_sound_path: 'waves/10/v1-sound.m4a' }); s.wave(2, 10, { own_sound_path: 'waves/10/v2-sound.m4a', visibility: 'me' }); s.wave(3, 10);
    const save = async (id, how = 'POST') => (await s.call(how, `/api/app/w/sounds/${id}/save`, { token: b })).status;
    const mine = async () => (await s.call('GET', '/api/app/w/sounds', { token: b })).data;
    assert.equal(await save(-1), 200); assert.equal(await save(-2), 404); assert.equal(await save(-3), 404); assert.equal(await save(-99), 404);
    let r = await mine(); assert.deepEqual(r.saved, [-1]); assert.equal(r.originals[0].by, 'Person 10'); assert.match(r.originals[0].url, /v1-sound\.m4a$/); assert.equal(r.originals[0].open, true);
    s.db.rows('app_waves').find((w) => w.id === 1).visibility = 'me';
    r = await mine(); assert.deepEqual(r.saved, []); assert.equal(r.originals, undefined);
    s.db.rows('app_waves').find((w) => w.id === 1).visibility = 'everyone';
    assert.equal(await save(-1, 'DELETE'), 200); assert.deepEqual((await mine()).saved, []);
  } finally { s.done(); }
});
