// Affiliates: one list for everyone; only the app's own account ties one to its main account and unties it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { openApp } from './app-lib.mjs';

test('the list shows who belongs with whom, and only the app\'s own account changes it', async () => {
  const s = setup(); try {
    const official = await s.person(19, { name: 'LuKaWaves', username: 'LuKaWaves', avatar_url: '/a/logo.png' }); const luka = await s.person(6, { name: 'LuKa', username: 'luka', email: 'secret@x.y' }); await s.person(7, { name: 'Sara', username: 'sara' });
    const list = () => s.call('GET', '/api/app/w/affiliates').then((r) => r.data);
    assert.deepEqual((await list()).links, []); assert.equal((await list()).official.id, 19);
    s.db.rpcs.set('app_full_affiliate', (a) => { const R = s.db.rows('app_affiliates'); const i = R.findIndex((x) => x.account_id === a.p_account); if (i >= 0) R.splice(i, 1); if (a.p_main) s.db.seed('app_affiliates', [{ account_id: a.p_account, main_id: a.p_main, created_at: '2026-12-25T00:00:00Z' }]); return a.p_main === a.p_account ? 'tied' : 'ok'; });
    assert.equal((await s.call('POST', '/api/app/w/full/person/6', { token: luka, body: { act: 'tie', main: 19 } })).status, 403);
    assert.equal((await s.call('POST', '/api/app/w/full/person/6', { token: official, body: { act: 'tie' } })).status, 404);
    const tied = await s.call('POST', '/api/app/w/full/person/6', { token: official, body: { act: 'tie', main: 19 } }); assert.equal(tied.status, 200); assert.equal(tied.data.full.main, 'untie');
    const now = await list(); assert.deepEqual(now.links.map((l) => [l.who.id, l.main.id, l.main.username]), [[6, 19, 'LuKaWaves']]); assert.ok(!JSON.stringify(now).includes('secret'));
    s.db.seed('app_paused', [{ account_id: 6 }]); assert.deepEqual((await list()).links, [], 'hidden: not shown');
    assert.equal((await s.call('POST', '/api/app/w/full/person/6', { token: official, body: { act: 'untie' } })).data.full.main, 'tie');
  } finally { s.done(); }
});
test('on the phone: an account and its page both carry the main one, and pictures are matched by address', async () => {
  const { lib } = await openApp(); const A = await lib('affiliates');
  assert.equal(A.pictureKey('https://app.lukahere.com/a/logo.png?v=2'), A.pictureKey('/a/logo.png')); assert.equal(A.mainOf({ id: 6 }), undefined); assert.ok(A.cornerOf(100) > 15 && A.cornerOf(100) < 35);
});
test('Requests stand over the chats whether or not anyone is asking', () => {
  const page = readFileSync(new URL('../app/src/app/messages.tsx', import.meta.url), 'utf8');
  assert.match(page, /\{waves && !searching \? <View[^\n]*requestsWord[^\n]*asks \? <Count/);
});
