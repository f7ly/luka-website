// "About this account": the country is the one it's used from; what isn't known isn't made up; nothing private is in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './app-lib.mjs';
import { setup } from './helpers.mjs';
const { countryOf } = await import('../src/worker/account-about.js');
const { lib } = await openApp(); const D = await lib('saudiDate'); const { countryName } = await lib('countries');

test('only a real country is kept, and only that', () => {
  const from = (cf) => countryOf({ cf });
  assert.deepEqual(from({ country: 'SA', city: 'Riyadh' }), { country: 'SA' });
  for (const cf of [undefined, {}, { country: 'XX' }, { country: 'T1' }, { country: 'Saudi' }]) assert.deepEqual(from(cf), {});
});
test('the country follows where the account is used from, and only that is kept', async () => {
  const s = setup();
  try {
    const at = (id) => s.db.rows('app_listeners').find((x) => x.id === id); const token = { 5: await s.person(5, {}), 19: await s.person(19, { country: 'SA' }) };
    const from = (id, country) => s.call('GET', '/api/app/me', { token: token[id], cf: { country, city: 'Dubai' }, headers: { 'cf-connecting-ip': '1.2.3.4' } });
    await from(5, 'SA'); assert.equal(at(5).country, 'SA'); await from(5, 'AE'); assert.equal(at(5).country, 'AE');
    await from(5, 'T1'); await from(5, undefined); assert.equal(at(5).country, 'AE'); await from(19, 'AE'); assert.equal(at(19).country, 'SA');
    assert.ok(!/Dubai|1\.2\.3\.4/.test(JSON.stringify(at(5))));
  } finally { s.done(); }
});
test('the day is the one in Saudi Arabia, the country in the app\'s language', () => {
  assert.equal(D.dayMonthYear('2026-12-23T21:30:00Z', 'ar'), '24 ديسمبر 2026'); assert.equal(D.dayMonthYear('2026-12-23T20:30:00Z', 'en'), 'December 23, 2026');
  assert.equal(D.monthYear('2026-12-31T22:00:00Z', 'en'), 'January 2027'); assert.equal(D.monthYear('what', 'en'), '');
  assert.equal(countryName('SA', 'ar'), 'السعودية'); assert.equal(countryName('SA', 'en'), 'Saudi Arabia'); assert.equal(countryName('??', 'en'), '');
});
test('what is known is said, what isn\'t is left out, and a private account keeps it to itself', async () => {
  const s = setup();
  try {
    s.db.rpcs.set('app_follow_counts', () => null);
    const born = { created_at: '2026-12-10T12:00:00+00:00', born: '1999-01-01', city: 'Jeddah' };
    const one = await s.person(1, { ...born, country: 'SA', verified: 1, verified_at: null, handle_changes: 2, handle_at: '2026-12-25T10:00:00+00:00' }); const two = await s.person(2, { ...born }); await s.person(3, { ...born, locked: 'ban' });
    const about = (id, token) => s.call('GET', '/api/app/w/about/' + id, { token });
    const a = await about(1, two); assert.equal(a.status, 200);
    assert.equal(a.data.country, 'SA'); assert.equal(a.data.createdAt, born.created_at); assert.equal(a.data.verified, true); assert.equal(a.data.verifiedAt, null);
    assert.deepEqual(a.data.renamed, { times: 2, last: '2026-12-25T10:00:00+00:00' });
    assert.ok(!/luka\.test|Jeddah|1999/.test(JSON.stringify(a.data)), 'no email, city or birthday');
    const b = (await about(2, one)).data; assert.equal(b.country, ''); assert.equal(b.verified, false); assert.equal(b.renamed, undefined);
    assert.equal((await about(1)).status, 200); assert.equal((await about(3, one)).status, 404); assert.equal((await about(99, one)).status, 404);
    const profile = async (token) => (await s.call('GET', '/api/app/w/profile/person/2', { token })).data;
    assert.equal((await profile(one)).joinedAt, born.created_at);
    s.db.seed('app_wave_settings', [{ account_id: 2, private: true }]);
    assert.equal((await about(2, one)).status, 403); assert.equal((await profile(one)).joinedAt, undefined); assert.equal((await about(2, two)).status, 200);
    s.db.seed('app_message_blocks', [{ blocker_id: 1, blocked_id: 2 }]); assert.equal((await about(1, two)).status, 404);
  } finally { s.done(); }
});
