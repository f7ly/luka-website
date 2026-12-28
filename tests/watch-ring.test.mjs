import { test } from 'node:test'; import assert from 'node:assert/strict'; import { createHash } from 'node:crypto';
import { watchRing } from '../src/worker/watch-ring.js';
const KEY = 'k'.repeat(44); const rows = { app_private: [{ value: createHash('sha256').update(KEY).digest('hex') }], app_errors: [{ id: 4, last_at: 'z' }],
  tickets: [{ id: 1, user_replies: '[]' }, { id: 2, user_replies: '[{"sender":"admin","message":"hi"},{"sender":"visitor","message":"secret words"}]' }, { id: 3, user_replies: 'bad' }] };
const ask = (key) => watchRing(new Request('https://x.test/', { headers: key ? { 'x-watch-key': key } : {} }), { select: async (t) => rows[t] });
test('what waits is told as numbers, to the holder of the key alone', async () => {
  for (const k of ['', 'short', 'w'.repeat(44)]) assert.equal((await ask(k)).status, 204);
  assert.deepEqual(await (await ask(KEY)).json(), { tickets: [1, 3], fault: '4@z' });
  rows.app_private = []; assert.equal((await ask(KEY)).status, 204);
});
