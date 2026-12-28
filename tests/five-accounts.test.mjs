// A phone keeps five accounts, and going from one to another waits for nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { PHONE_ACCOUNTS, PHONE_FULL, phoneFull } from '../src/worker/phone-accounts.js';
import { pbkdf2Sync } from 'node:crypto';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const hash = (v) => createHash('sha256').update(v).digest('base64url');
const SALT = Buffer.from('salt-for-tests-1');
const PHONE = 'phone-secret-0123456789-0123456789-abcdef'; const headers = { 'x-luka-device': PHONE };

async function phone(count) {
  const s = setup(); const password_hash = 'pbkdf2$1000$' + SALT.toString('base64') + '$' + pbkdf2Sync('Right-Pass-91', SALT, 1000, 32, 'sha256').toString('base64');
  for (let id = 1; id <= 7; id++) await s.person(id, { password_hash });
  s.db.seed('app_devices', Array.from({ length: count }, (_, i) => ({ device_hash: hash('device:' + PHONE), listener_id: i + 1, last_seen: new Date().toISOString() })));
  const login = (id, h = headers) => s.call('POST', '/api/app/login', { body: { email: `p${id}@luka.test`, password: 'Right-Pass-91' }, headers: { ...h, 'cf-connecting-ip': '10.0.0.' + id } });
  return { s, login };
}
test('a sixth account is refused, one of the five comes back in, and removing one makes room', async () => {
  const { s, login } = await phone(5); assert.equal(PHONE_ACCOUNTS, 5);
  const no = await login(6); assert.equal(no.status, 403); assert.equal(no.data.error, PHONE_FULL); assert.equal(no.data.token, undefined);
  assert.equal((await login(3)).status, 200);
  assert.equal((await login(6, { 'x-luka-device': 'another-phone-0123456789-0123456789-xyz' })).status, 200);
  assert.equal((await s.call('DELETE', '/api/app/device/accounts/2', { headers })).status, 200);
  assert.equal((await login(6)).status, 200);
});
test('the fifth goes in, and nobody new is made on a full phone', async () => {
  const { login } = await phone(4); assert.equal((await login(5)).status, 200);
  const w = read('src/worker/app-api.js'); assert.equal((w.match(/if \(await phoneFull\(db, request, sha256\)\) return fail\(PHONE_FULL, 403\);/g) || []).length, 2);
  assert.match(w, /closed: async [^\n]*phoneFull/);
  assert.equal(await phoneFull({ select: async () => { throw new Error(); } }, new Request('https://x.y', { headers }), async (v) => v), false);
});
test('every way to add an account holds to it, and says it in both languages', () => {
  for (const f of ['components/SwitchAccount.tsx', 'components/WaveMenu.tsx', 'components/SideMenu.tsx', 'app/who.tsx']) {
    const c = read('app/src/' + f); assert.match(c, /addAccount\(account\.saved, lang/, f); assert.match(c, /readyOthers\(account\.saved/, f);
  }
  assert.match(read('app/src/lib/accountsReady.ts'), /MOST_ACCOUNTS = 5/); assert.ok(read('app/src/lib/serverWords.ts').includes(PHONE_FULL));
});
test('switching starts from the phone, with no wait written in, and asks the server once', () => {
  const a = read('app/src/lib/account.tsx'); const change = a.slice(a.indexOf('switchTo: async'), a.indexOf('forget: async'));
  assert.doesNotMatch(change, /550|1300/); assert.match(change, /if \(!known\) await Promise\.race/);
  const all = a.slice(a.indexOf('const [me, liked, lists, f]')); assert.match(all.slice(0, 420), /api\/app\/follows/);
  assert.match(read('app/src/app/_layout.tsx'), /readyOthers\(others\.current, here/);
  // What's read ahead is never written over the account in use.
  assert.match(read('app/src/lib/accountsReady.ts'), /whoNow\(\) !== listener\.id && keepLists/);
});
test('an account coming in never shows what waits in the one being left', () => {
  assert.match(read('app/src/components/WavesBar.tsx'), /ours = !me \|\| me\.id === whoNow\(\)/); assert.match(read('app/src/app/wave-profile.tsx'), /waiting\.drafts && account\.listener\?\.id === waiting\.of/); assert.match(read('app/src/lib/waves.ts'), /token !== badgeFor/);
});
