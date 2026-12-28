// LuKa Studio › WhatsApp. The sender (luka-notify) is played by the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleWhatsApp } from '../src/worker/whatsapp-admin.js';

const json = (d, status = 200) => Response.json(d, { status });
const LOOK = { linked: true, since: '', open: false, seen: '', today: { sent: 1, delivered: 2, failed: 0, most: 300, spent: 5, mostSpent: 1500 }, log: [], words: [] };
const ROWS = { app_sign_ins: [{ sub: '966500000001', listener_id: 7, created_at: 'x' }], app_listeners: [{ id: 7, name: 'Sara', username: 'saraa' }], app_phone_codes: [{ state: 'delivered', used: true, tries: 1 }, { state: 'sent', used: false, tries: 0 }, { state: 'failed', used: true, tries: 0 }] };
const make = (more = {}) => {
  const told = []; const NOTIFY = { look: async () => LOOK, send: async (m) => { told.push(m); return { id: 'A', state: 'sent' }; }, setWords: async (...a) => { told.push(a); return a[2].includes('{code}') ? {} : { no: 'needs' }; }, relink: async () => ({ no: 'linked' }), ...more };
  return { told, call: async (method, body) => { const r = await handleWhatsApp({ request: new Request('https://lukahere.com/api/admin/whatsapp', { method, ...(body ? { body: JSON.stringify(body) } : {}) }), env: { NOTIFY }, json, db: { select: async (t) => ROWS[t] } }); return { status: r.status, text: await r.clone().text(), ...(await r.json()) }; } };
};

test('whatsapp page: the number, its people and the day’s codes, with no whole number', async () => {
  const d = await make().call('GET'); assert.equal(d.linked, true); assert.equal(d.everyone, false); assert.deepEqual(d.codes, { asked: 3, right: 1, failed: 1 });
  assert.deepEqual(d.people.map((p) => [p.name, p.username, p.phone]), [['Sara', 'saraa', '+966 •••• 0001']]); assert.ok(!d.text.includes('966500000001'));
});
test('whatsapp page: a code to try goes to a Gulf number only, and is never answered', async () => {
  const s = make(); assert.equal((await s.call('POST', { do: 'try', phone: '+1 202 555 0100' })).why, 'phone'); assert.equal(s.told.length, 0);
  const r = await s.call('POST', { do: 'try', phone: '0500000001', lang: 'en' }); assert.equal(r.ok, true); assert.deepEqual([s.told[0].to, s.told[0].kind, s.told[0].lang], ['966500000001', 'code', 'en']); assert.ok(!r.text.includes(s.told[0].values.code));
  assert.equal((await make({ send: async () => ({ no: 'gone' }) }).call('POST', { do: 'try', phone: '0500000001' })).why, 'gone');
});
test('whatsapp page: the words, linking, and a sender that’s away', async () => {
  const s = make(); assert.equal((await s.call('POST', { do: 'words', kind: 'code', lang: 'ar', text: 'رمزك {code}' })).ok, true); assert.equal((await s.call('POST', { do: 'words', kind: 'code', lang: 'ar', text: 'رمزك' })).why, 'needs');
  assert.equal((await s.call('POST', { do: 'link' })).why, 'linked'); assert.equal((await make({ relink: async () => ({ code: 'ABCD-1234' }) }).call('POST', { do: 'link' })).code, 'ABCD-1234');
  const said = console.error; console.error = () => {}; try { assert.equal((await make({ look: async () => { throw new Error('x'); } }).call('GET')).status, 502); } finally { console.error = said; }
  assert.equal((await handleWhatsApp({ request: new Request('https://x.test/'), env: {}, json })).status, 503);
});
test('whatsapp page: every sentence is in Arabic too', () => {
  const at = (p) => readFileSync(new URL('../public/assets/admin/' + p, import.meta.url), 'utf8'); const ar = at('locales/ar.js'); const page = at('pages/whatsapp.js');
  for (const m of page.matchAll(/\bt\('([^']+)'/g)) assert.ok(ar.includes(`"${m[1]}":`) || ar.includes(`'${m[1]}':`), m[1]);
});
