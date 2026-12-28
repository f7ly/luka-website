// Two replies sent to a ticket at the same moment both stay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
test('replies sent together all stay, in the app', async () => {
  const s = setup();
  try {
    const t = await s.person(7); s.db.seed('tickets', [{ id: 4, listener_id: 7, status: 'open', message: 'hi', user_replies: '[]', created_at: new Date().toISOString() }]);
    // Each has read the ticket before any of them writes.
    const send = globalThis.fetch; globalThis.fetch = async (u, o) => { if (o?.method === 'PATCH' || /rpc\/app_ticket_say/.test(String(u?.url || u))) await new Promise((ok) => setTimeout(ok, 40)); return send(u, o); };
    const say = (message) => s.call('POST', '/api/app/support/4/reply', { token: t, body: { message } });
    const got = await Promise.all(['a', 'b', 'c'].map(say)); assert.deepEqual(got.map((r) => r.status), [200, 200, 200]);
    assert.deepEqual(JSON.parse(s.db.rows('tickets')[0].user_replies).map((r) => r.message).sort(), ['a', 'b', 'c']);
  } finally { s.done(); }
});
