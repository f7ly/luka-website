import { test } from 'node:test'; import assert from 'node:assert/strict'; import { createHash } from 'node:crypto';
import { watchRing } from '../src/worker/watch-ring.js';
const KEY = 'k'.repeat(44); const rows = { app_private: [{ value: createHash('sha256').update(KEY).digest('hex') }], app_errors: [{ id: 4, last_at: 'z' }],
  tickets: [{ id: 1, user_replies: '[]' }, { id: 2, user_replies: '[{"sender":"admin","message":"hi"},{"sender":"visitor","message":"secret words"}]' }, { id: 3, user_replies: 'bad' }] };
const ask = (key) => watchRing(new Request('https://x.test/', { headers: key ? { 'x-watch-key': key } : {} }), { select: async (t) => rows[t] || [], count: async () => rows.wrong || 0 });
test('what waits is told as numbers, to the holder of the key alone', async () => {
  for (const k of ['', 'short', 'w'.repeat(44)]) assert.equal((await ask(k)).status, 204);
  assert.deepEqual(await (await ask(KEY)).json(), { tickets: [1, 3], fault: '4@z', marks: { reports: 0, messages: 0, stories: 0, comments: 0, review: 0, verify: 0, appeals: 0, wrong: 0 } });
  Object.assign(rows, { app_wave_reports: [{ id: 7 }], app_verify_requests: [{ id: 2 }], app_wave_appeals: [{ wave_id: 9 }], wrong: 31 }); const { marks } = await (await ask(KEY)).json(); assert.deepEqual([marks.reports, marks.verify, marks.appeals, marks.wrong], [7, 2, 9, 1]);
  rows.app_private = []; assert.equal((await ask(KEY)).status, 204);
});
