// Whoever a change touches is told at once, and only them; and the numbers on a wave can be asked for on their own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { ringChange } from '../src/worker/live-changes.js';
import { createSupabase } from '../src/worker/supabase-db.js';
test('a change rings the people it is about and your other phones, never for looking or a refused change', async () => {
  const s = setup();
  try {
    s.db.seed('app_artists', [{ id: 5, account_id: 2, listener_page: 0 }]); s.db.seed('app_waves', [{ id: 9, account_id: 3 }]); s.db.seed('app_wave_comments', [{ id: 4, wave_id: 9, account_id: 6 }]);
    s.db.seed('app_people_follows', [{ follower_id: 7, followee_id: 1, created_at: '2026-01-01' }]);
    const db = createSupabase(s.env);
    const said = async (method, path, status = 200) => { const out = []; await ringChange({ env: s.env, db, method, path, status, account: async () => 1, tell: async (_e, _c, id, n) => { out.push(id + ':' + (n.id || n.what || '')); } }); return out.sort(); };
    assert.deepEqual(await said('PUT', '/api/app/people/8/follow'), ['1:', '8:']);
    assert.deepEqual(await said('DELETE', '/api/app/follows/5'), ['1:', '2:']);
    assert.deepEqual(await said('POST', '/api/app/w/waves/9/like'), ['1:9', '3:9']);
    assert.deepEqual(await said('POST', '/api/app/w/comments/4/like'), ['1:9', '3:9', '6:9']);
    assert.deepEqual(await said('POST', '/api/app/w/stories'), ['1:', '7:stories']);
    assert.deepEqual(await said('POST', '/api/app/w/waves/9/view'), []); assert.deepEqual(await said('GET', '/api/app/w/waves/9'), []); assert.deepEqual(await said('PUT', '/api/app/people/8/follow', 403), []);
  } finally { s.done(); }
});
test('numbers of waves: public ones and your own, nothing else', async () => {
  const s = setup();
  try {
    const a = await s.person(1, { name: 'A' });
    s.db.seed('app_waves', [{ id: 1, account_id: 2, status: 'live', visibility: 'everyone', likes: 4, comments: 2, saves: 1, shares: 0, views: 9 }, { id: 2, account_id: 2, status: 'live', visibility: 'me', likes: 1 }, { id: 3, account_id: 1, status: 'live', visibility: 'me', likes: 5 }]);
    s.db.rpcs.set('app_repost_counts', () => [{ wave_id: 1, n: 3 }]);
    const r = (await s.call('GET', '/api/app/w/numbers?ids=1,2,3,x', { token: a })).data.waves;
    assert.deepEqual(r.map((w) => [w.id, w.likes, w.reposts]), [[1, 4, 3], [3, 5, 0]]);
  } finally { s.done(); }
});
