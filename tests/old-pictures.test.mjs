// A profile keeps only the pictures it shows: the ones before leave the storage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

const watched = (s) => {
  const gone = []; const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url?.url || url); const method = init.method || url?.method;
    if (/\/storage\/v1\/object\/luka-media$/.test(u) && method === 'DELETE') { gone.push(...JSON.parse(init.body).prefixes); return new Response('[]', { status: 200 }); }
    if (/\/storage\/v1\/object\/luka-media\//.test(u) && method === 'POST') return new Response('{}', { status: 200 });
    return real(url, init);
  };
  const used = new Set(); s.db.rpcs.set('app_files_used', ({ p_paths }) => p_paths.filter((p) => used.has(p) || JSON.stringify([s.db.rows('app_wave_settings'), s.db.rows('app_listeners'), s.db.rows('app_artists')]).includes(p)));
  return { gone, used, back: () => { globalThis.fetch = real; } };
};

test('a new background, or none, deletes the picture and video before it; one still used stays', async () => {
  const s = setup(); const w = watched(s);
  try {
    const a = await s.person(1); const set = async (body) => { const r = await s.call('PATCH', '/api/app/w/settings', { token: a, body }); await s.settle(); return r.status; };
    assert.equal(await set({ background: 'waves/1/abc-cover.jpg', background_video: 'waves/1/abc.mp4', looks: ['waves/1/abcp1.jpg'] }), 200);
    assert.deepEqual(w.gone, ['waves/1/abcp1.jpg'], 'pictures only looked at do not stay');
    assert.equal(await set({ background: 'waves/1/new-cover.jpg' }), 200);
    assert.deepEqual(w.gone.slice(1), ['waves/1/abc-cover.jpg', 'waves/1/abc.mp4']);
    assert.equal(await set({ background: 'waves/1/new-cover.jpg' }), 200); assert.equal(await set({ read_status: true }), 200);
    assert.equal(w.gone.length, 3, 'the one showing is never deleted');
    w.used.add('waves/1/new-cover.jpg'); assert.equal(await set({ background: '' }), 200); assert.equal(w.gone.length, 3, 'a wave uses it');
  } finally { w.back(); s.done(); }
});

test('a new profile photo deletes the one before; removing it deletes it too; not sure means it stays', async () => {
  const s = setup(); const w = watched(s);
  try {
    const a = await s.person(1); const row = () => s.db.rows('app_listeners').find((x) => x.id === 1);
    row().avatar_url = '/media/listeners/1-old.jpg';
    s.db.seed('app_artists', [{ id: 5, account_id: 1, name: 'LuKa', username: 'luka', avatar_url: '/media/artists/5-avatar-a.jpg', listener_page: 0, published: 1, wave_name: 'L', wave_username: 'l', wave_avatar: '/media/waves/1/one-cover.jpg' }]);
    assert.equal((await s.call('PATCH', '/api/app/w/identity', { token: a, body: { avatar: 'waves/1/two-cover.jpg' } })).status, 200); await s.settle();
    assert.deepEqual(w.gone, ['waves/1/one-cover.jpg']);
    assert.equal((await s.call('PATCH', '/api/app/me', { token: a, body: { avatar: '' } })).status, 200); await s.settle();
    assert.deepEqual(w.gone.slice(1), ['listeners/1-old.jpg']);
    s.db.rpcs.delete('app_files_used');
    assert.equal((await s.call('PATCH', '/api/app/w/identity', { token: a, body: { avatar: 'waves/1/three-cover.jpg' } })).status, 200); await s.settle();
    assert.equal(w.gone.length, 2);
  } finally { w.back(); s.done(); }
});
