// Reads asked together: their words are understood exactly, and one that can't be is asked alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OneTrip, readParts } from '../src/worker/one-trip.js';
import { setup } from './helpers.mjs';
import { remindStreaks } from '../src/worker/app-social.js';
import { createSupabase } from '../src/worker/supabase-db.js';

test('a read in the REST API’s words becomes plain parts', () => {
  assert.deepEqual(readParts('app_waves', 'select=id,tags&status=eq.live&or=(and(a.is.null,b.in.(1,2)),c.ilike.*x%2Cy*)&created_at=gt.2026-01-01T00%3A00%3A00%2B00%3A00&order=created_at.desc.nullslast,id&limit=5000&offset=20'), null, 'a comma it can’t place is left alone');
  assert.deepEqual(readParts('t', 'select=*&n=not.in.(1,"a,b")&d=not.is.null&order=x.desc'), { t: 't', c: [], w: [['n', true, 'in', ['1', 'a,b']], ['d', true, 'is', 'null']], o: [['x', true, true]], l: 1000, s: 0 });
  assert.equal(readParts('t', 'select=id,other(name)'), null);
  assert.equal(readParts('t', 'select=id&data->>x=eq.1'), null);
  assert.equal(readParts('t', 'select=id&a=fts.word'), null);
  assert.equal(readParts('t;drop', 'select=id'), null);
});

test('asked together, answered in order; a failed one, or a failed trip, is asked alone', async () => {
  let trips = 0;
  const trip = new OneTrip(async (list) => { trips++; return list.map((x) => (x.t === 'bad' ? null : [{ t: x.t }])); });
  const got = await Promise.all(['a', 'bad', 'c'].map((t) => trip.ask(t, 'select=id')));
  assert.equal(trips, 1); assert.deepEqual(got[0], [{ t: 'a' }]); assert.equal(typeof got[1], 'symbol'); assert.deepEqual(got[2], [{ t: 'c' }]);
  const broken = new OneTrip(async () => { throw new Error('x'); });
  assert.equal(typeof await broken.ask('a', 'select=id'), 'symbol'); assert.equal(broken.ask('a', 'select=id'), undefined);
});

test('streaks come with the chats, and the evening reminder goes to whoever still has to write', async () => {
  const s = setup();
  try {
    const me = await s.person(10); await s.person(11); s.db.seed('app_people_follows', [{ follower_id: 10, followee_id: 11 }]);
    s.db.seed('app_messages', [{ from_id: 11, to_id: 10, body: 'hi', gone_at: null }]);
    s.db.rpcs.set('app_streaks', () => [{ person: 11, days: 5, today: false, mine_today: false }]);
    s.db.rpcs.set('app_streaks_ending', () => [{ account: 10, person: 11, days: 5 }]);
    assert.deepEqual((await s.call('GET', '/api/app/s/inbox', { token: me })).data.threads[0].streak, { days: 5, today: false, mineToday: false });
    assert.equal((await s.call('GET', '/api/app/s/messages/11', { token: me })).data.streak.days, 5);
    assert.equal(await remindStreaks(createSupabase(s.env)), 1);
    assert.equal(s.db.rows('app_alerts')[0].link, '/chat?id=11');
  } finally { s.done(); }
});
