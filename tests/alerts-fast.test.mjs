// Alerts and messages arrive with the live note itself, from wherever they were written, and a message doesn't wait on one question after another.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ringingAlerts } from '../src/worker/live-notes.js';
import { createSupabase } from '../src/worker/supabase-db.js';
import { setup } from './helpers.mjs';
const room = () => { const notes = []; return { notes, LIVE: { idFromName: (n) => n, get: (n) => ({ fetch: async (_u, i) => { notes.push({ to: n, ...JSON.parse(i.body) }); return new Response('ok'); } }) } }; };

test('an alert written by a clock or the Studio rings, and the note carries it; wrapped twice it rings once', async () => {
  const s = setup(); const r = room();
  try {
    const env = { ...s.env, LIVE: r.LIVE }; const row = { title: 'A', body: 'hello', listener_id: 7, link: '/chat?id=3' };
    assert.equal(await createSupabase(env).insert('app_alerts', row, { returning: false }), undefined);
    assert.equal(r.notes.length, 1); assert.equal(r.notes[0].to, 'a7'); assert.equal(r.notes[0].alert.body, 'hello'); assert.equal(r.notes[0].alert.link, '/chat?id=3'); assert.ok(r.notes[0].alert.id);
    await ringingAlerts(createSupabase(env), env, { waitUntil() {} }).insert('app_alerts', { ...row, body: 'two' }, { returning: false }); assert.equal(r.notes.length, 2);
    await createSupabase(env).insert('app_alerts', { title: 'A', body: 'for all' }, { returning: false }); assert.equal(r.notes.length, 2);
    // One person's note never carries another's words.
    await createSupabase(env).insert('app_alerts', [{ ...row, listener_id: 8, body: 'eight' }, { ...row, listener_id: 9, body: 'nine' }]); assert.deepEqual(r.notes.slice(2).map((n) => [n.to, n.alert.body]), [['a8', 'eight'], ['a9', 'nine']]);
  } finally { s.done(); }
});
test('a message of plain words is in the note for the one it’s to; a photo or an answer isn’t; and what stops one still does', async () => {
  const s = setup(); const r = room(); s.env.LIVE = r.LIVE;
  try {
    const a = await s.person(1); const b = await s.person(2); r.notes.length = 0;
    const say = (token, to, body) => s.call('POST', '/api/app/s/messages/' + to, { token, body });
    const id = (await say(a, 2, { body: 'hello' })).data.id; const said = r.notes.filter((n) => n.t === 'message');
    assert.deepEqual([said.find((n) => n.to === 'a2')?.said?.body, said.find((n) => n.to === 'a2')?.said?.id], ['hello', id]); assert.equal(said.find((n) => n.from === 1 && n.said && n.to !== 'a2'), undefined);
    assert.ok(r.notes.find((n) => n.t === 'alert' && n.to === 'a2')?.alert?.id);
    r.notes.length = 0; await say(b, 1, { body: 'yes', reply_to: id }); assert.equal(r.notes.find((n) => n.t === 'message' && n.said), undefined);
    s.db.seed('app_message_blocks', [{ blocker_id: 2, blocked_id: 1 }]); r.notes.length = 0; assert.equal((await say(a, 2, { body: 'again' })).status, 403); assert.equal(r.notes.length, 0);
  } finally { s.done(); }
});
