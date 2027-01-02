// A profile keeps only the pictures it shows: the ones before leave the storage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

const watched = (s) => {
  const gone = []; const files = {}; const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url?.url || url); const method = init.method || url?.method;
    if (/\/storage\/v1\/object\/luka-(media|private)$/.test(u) && method === 'DELETE') { const names = JSON.parse(init.body).prefixes; gone.push(...names.filter((n) => !n.endsWith('.small.jpg'))); /* (a picture's small copy goes with it: small-pictures.test.mjs) */ return Response.json(names.map((name) => ({ name }))); }
    if (/\/storage\/v1\/object\/luka-(media|private)\//.test(u) && method === 'POST') return new Response('{}', { status: 200 });
    const at = u.split(/\/object\/luka-(?:media|private)\//)[1]; if (at && files[at]) return new Response(files[at].head, { status: 206, headers: { 'content-range': 'bytes 0-5/' + files[at].size } });
    return real(url, init);
  };
  const used = new Set(); s.db.rpcs.set('app_files_used', ({ p_paths }) => p_paths.filter((p) => used.has(p) || JSON.stringify([s.db.rows('app_wave_settings'), s.db.rows('app_listeners'), s.db.rows('app_artists')]).includes(p)));
  return { gone, files, used, back: () => { globalThis.fetch = real; } };
};

test('a new background, or none, deletes the picture and video before it; one still used stays', async () => {
  const s = setup(); const w = watched(s);
  try {
    const a = await s.person(1); const set = async (body) => { const r = await s.call('PATCH', '/api/app/w/settings', { token: a, body }); await s.settle(); return r.status; };
    // (One with a video, from before those were taken away.)
    s.db.seed('app_wave_settings', [{ account_id: 1, background_path: 'waves/1/abc-cover.jpg', background_video: 'waves/1/abc.mp4' }]);
    assert.equal(await set({ background: 'waves/1/new-cover.jpg' }), 200);
    assert.deepEqual(w.gone, ['waves/1/abc-cover.jpg', 'waves/1/abc.mp4']);
    assert.equal(await set({ background: 'waves/1/new-cover.jpg' }), 200); assert.equal(await set({ read_status: true }), 200);
    assert.equal(w.gone.length, 2, 'the one showing is never deleted');
    w.used.add('waves/1/new-cover.jpg'); assert.equal(await set({ background: '' }), 200); assert.equal(w.gone.length, 2, 'a wave uses it');
  } finally { w.back(); s.done(); }
});

test('a new profile photo deletes the one before; removing it deletes it too; not sure means it stays', async () => {
  const s = setup(); const w = watched(s);
  try {
    const a = await s.person(1); const row = () => s.db.rows('app_listeners').find((x) => x.id === 1);
    row().avatar_url = '/media/listeners/1-old.jpg';
    s.db.seed('app_artists', [{ id: 5, account_id: 1, name: 'LuKa', username: 'luka', avatar_url: '/media/artists/5-avatar-a.jpg', listener_page: 0, published: 1, wave_name: 'L', wave_username: 'l', wave_avatar: '/media/waves/1/one-cover.jpg' }]);
    assert.equal((await s.call('PATCH', '/api/app/w/identity', { token: a, body: { avatar: 'waves/1/two-cover.jpg' } })).status, 200); await s.settle();
    // (What was sent up goes too: everyone sees a copy of it in the open room.)
    assert.deepEqual(w.gone, ['waves/1/one-cover.jpg', 'waves/1/two-cover.jpg']);
    assert.match(s.db.rows('app_artists')[0].wave_avatar, /^\/media\/faces\/[0-9a-f-]{36}\.jpg$/);
    assert.equal((await s.call('PATCH', '/api/app/me', { token: a, body: { avatar: '' } })).status, 200); await s.settle();
    assert.deepEqual(w.gone.slice(2), ['listeners/1-old.jpg']);
    s.db.rpcs.delete('app_files_used');
    assert.equal((await s.call('PATCH', '/api/app/w/identity', { token: a, body: { avatar: 'waves/1/three-cover.jpg' } })).status, 200); await s.settle();
    assert.equal(w.gone.length, 3);
  } finally { w.back(); s.done(); }
});

test('a GIF is fine for the photo and the background: a real one, 5 MB at most; a refused one does not stay', async () => {
  const s = setup(); const w = watched(s);
  try {
    const a = await s.person(1); const set = async (p) => { const r = await s.call('PATCH', '/api/app/w/settings', { token: a, body: { background: p } }); await s.settle(); return r.status; };
    s.db.seed('app_artists', [{ id: 5, account_id: 1, name: 'LuKa', username: 'luka', avatar_url: '', listener_page: 0, published: 1, wave_name: 'L', wave_username: 'l', wave_avatar: '' }]);
    Object.assign(w.files, { 'waves/1/ok.gif': { head: 'GIF89a', size: 4e6 }, 'waves/1/big.gif': { head: 'GIF89a', size: 6e6 }, 'waves/1/film.gif': { head: '\0\0\0 ft', size: 1e6 } });
    assert.equal(await set('waves/1/ok.gif'), 200); assert.equal(await set('waves/1/big.gif'), 413); assert.equal(await set('waves/1/film.gif'), 415);
    assert.deepEqual(w.gone, ['waves/1/big.gif', 'waves/1/film.gif']);
    assert.equal((await s.call('PATCH', '/api/app/w/identity', { token: a, body: { avatar: 'waves/1/ok.gif' } })).status, 200);
    const up = await s.call('POST', '/api/app/w/upload', { token: a, body: { ext: 'gif', what: 'background' } }); assert.match(up.data.video.path, /\.gif$/);
    const no = await s.call('POST', '/api/app/w/upload', { token: a, body: { ext: 'mp4', what: 'background' } }); assert.match(no.data.video.path, /\.mp4$/);
  } finally { w.back(); s.done(); }
});
