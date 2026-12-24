// Long lists go on past their first page, in the order asked for, and only for whoever may see them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

const at = (i) => new Date(Date.UTC(2026, 0, 1) + i * 6e4).toISOString();
const ids = (r) => r.data.waves.map((w) => w.id);
const world = async () => {
  const s = setup(); const me = await s.person(1); const them = await s.person(2);
  for (let i = 1; i <= 450; i++) s.wave(i, 2, { caption: 'sea ' + i, views: (i * 37) % 451, created_at: at(i) });
  return { s, me, them };
};
const all = async (s, token, path) => { const out = []; let from = 0; do { const r = await s.call('GET', `${path}&from=${from}`, { token }); assert.equal(r.status, 200); out.push(...r.data.waves); from = r.data.next; } while (from); return out; };

test('a profile goes on past 200, newest first, with nothing twice and nothing missing', async () => {
  const { s, me } = await world();
  try {
    const first = await s.call('GET', '/api/app/w/profile/person/2', { token: me });
    assert.equal(first.data.waves.length, 200); assert.equal(first.data.next.waves, 200);
    const got = [...first.data.waves]; let from = first.data.next.waves;
    while (from) { const r = await s.call('GET', `/api/app/w/profile/person/2?part=waves&from=${from}`, { token: me }); got.push(...r.data.waves); from = r.data.next; }
    assert.deepEqual(got.map((w) => w.id), Array.from({ length: 450 }, (_, i) => 450 - i));
  } finally { s.done(); }
});

test('Popular and Oldest are put in order over all of them', async () => {
  const { s, me } = await world();
  try {
    const top = await all(s, me, '/api/app/w/profile/person/2?part=waves&sort=top');
    assert.equal(new Set(top.map((w) => w.id)).size, 450); assert.ok(top.every((w, i) => !i || top[i - 1].views >= w.views));
    assert.deepEqual((await all(s, me, '/api/app/w/profile/person/2?part=waves&sort=old')).map((w) => w.id), Array.from({ length: 450 }, (_, i) => i + 1));
  } finally { s.done(); }
});

test('yours: the ones only you see stay in their own list, all of them', async () => {
  const { s, them } = await world();
  try {
    for (const w of s.db.rows('app_waves')) if (w.id % 3 === 0) w.visibility = 'me';
    const first = (await s.call('GET', '/api/app/w/profile/person/2', { token: them })).data;
    const open = [...first.waves, ...await (async () => { const o = []; let f = first.next.waves; while (f) { const r = await s.call('GET', `/api/app/w/profile/person/2?part=waves&from=${f}`, { token: them }); o.push(...r.data.waves); f = r.data.next; } return o; })()].map((w) => w.id);
    const shut = [...first.privateWaves]; let f = first.next.private; while (f) { const r = await s.call('GET', `/api/app/w/profile/person/2?part=private&from=${f}`, { token: them }); shut.push(...r.data.waves); f = r.data.next; }
    assert.equal(open.length, 300); assert.equal(new Set(open).size, 300); assert.equal(new Set(shut.map((w) => w.id)).size, 150); assert.ok(shut.every((w) => w.id % 3 === 0));
  } finally { s.done(); }
});

test('private, blocked, saved and liked lists stay shut to others by this way too', async () => {
  const { s, me } = await world();
  try {
    s.db.seed('app_wave_saves', [{ account_id: 2, wave_id: 5, created_at: at(1) }]); s.db.seed('app_wave_likes', [{ account_id: 2, wave_id: 5, created_at: at(1) }]);
    s.db.rows('app_waves').find((w) => w.id === 7).visibility = 'me';
    const part = (p) => s.call('GET', '/api/app/w/profile/person/2?part=' + p, { token: me });
    for (const p of ['saved', 'private', 'liked', 'nothing']) assert.deepEqual(ids(await part(p)), []);
    assert.ok(!(await all(s, me, '/api/app/w/profile/person/2?part=waves')).some((w) => w.id === 7));
    s.db.seed('app_wave_settings', [{ account_id: 2, private: true }]);
    for (const p of ['waves', 'waves&sort=top', 'reposts']) assert.deepEqual(ids(await part(p)), []);
  } finally { s.done(); }
  const b = await world();
  try {
    b.s.db.seed('app_message_blocks', [{ blocker_id: 2, blocked_id: 1 }]);
    assert.deepEqual(ids(await b.s.call('GET', '/api/app/w/profile/person/2?part=waves', { token: b.me })), []);
  } finally { b.s.done(); }
});

test('search goes on past 60 waves, with nothing twice', async () => {
  const { s, me } = await world();
  try {
    const got = []; let page = 0, more = true;
    while (more) { const r = await s.call('GET', `/api/app/w/search?q=sea&page=${page}`, { token: me }); got.push(...r.data.waves); more = r.data.more; if (page) assert.deepEqual(r.data.people, []); page++; }
    assert.equal(got.length, 450); assert.equal(new Set(got.map((w) => w.id)).size, 450);
  } finally { s.done(); }
});
