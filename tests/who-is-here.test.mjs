// The green dot: the server says who's here, to whom it may be said, and nothing when your own status is off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
test('saying you are here answers with who else is, and only when yours is on', async () => {
  const s = setup();
  try {
    const a = await s.person(1); const asked = [];
    s.db.rpcs.set('app_who_is_here', (x) => { asked.push(x.p_me); return [5, 7]; });
    assert.deepEqual((await s.call('POST', '/api/app/s/here', { token: a })).data, { ok: true, here: [1, 5, 7] }); assert.deepEqual(asked, [1]);
    assert.equal(s.db.rows('app_presence').length, 1);
    s.db.seed('app_wave_settings', [{ account_id: 1, show_active: false }]);
    assert.deepEqual((await s.call('POST', '/api/app/s/here', { token: a })).data.here, []);
    assert.equal((await s.call('POST', '/api/app/s/here', {})).status, 401);
  } finally { s.done(); }
});
