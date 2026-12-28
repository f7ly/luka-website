// LuKa Studio › WhatsApp. Meta is played by the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleWhatsApp, whyOf } from '../src/worker/whatsapp-admin.js';

const ENV = { WHATSAPP_TOKEN: 'tok-shh', WHATSAPP_APP_SECRET: 'app-shh', WHATSAPP_VERIFY_TOKEN: 'word-shh', WHATSAPP_PHONE_ID: '11111' };
const json = (d, status = 200) => Response.json(d, { status });
async function run(meta, fn, env = ENV) {
  const real = globalThis.fetch; const said = console.error; const logs = []; const asked = [];
  console.error = (...x) => logs.push(x.join(' '));
  globalThis.fetch = async (u, init = {}) => { const at = new URL(String(u)); const path = at.pathname.replace(/^\/v[\d.]+\//, ''); asked.push({ path, method: init.method, body: init.body ? JSON.parse(init.body) : null, auth: init.headers.authorization }); const r = meta(path, asked.at(-1)); return r instanceof Response ? r : Response.json(r); };
  const call = async (method, body, q = '') => { const r = await handleWhatsApp({ request: new Request('https://lukahere.com/api/admin/whatsapp' + q, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), env, json }); const text = await r.text(); for (const x of ['tok-shh', 'app-shh', 'word-shh']) assert.ok(!text.includes(x), 'a key was told'); return JSON.parse(text); };
  try { await fn(call, asked, logs); } finally { globalThis.fetch = real; console.error = said; }
}
const refuse = (code) => Response.json({ error: { code, message: 'secret words tok-shh' } }, { status: 400 });

test('the key, its accounts, numbers and templates are shown, and no secret is', () => run((path) => {
  if (path === 'debug_token') return { data: { is_valid: true, expires_at: 0, scopes: ['whatsapp_business_messaging'], granular_scopes: [{ scope: 'whatsapp_business_messaging', target_ids: ['77777'] }] } };
  if (path === '77777') return { name: 'LuKaWaves' };
  if (path === '77777/phone_numbers') return { data: [{ id: '11111', display_phone_number: '+966 5', status: 'CONNECTED', platform_type: 'CLOUD_API' }, { id: '22222', status: 'PENDING', platform_type: 'NOT_APPLICABLE' }] };
  if (path === '77777/message_templates') return { data: [{ name: 'login_code', language: 'ar', status: 'APPROVED' }, { name: 'ticket_reply', language: 'en', status: 'APPROVED' }] };
  return { data: [] };
}, async (call) => {
  const d = await call('GET');
  assert.deepEqual([d.key.ok, d.key.until, d.key.missing, d.open], [true, '', ['whatsapp_business_management'], false]);
  const a = d.accounts[0]; assert.equal(a.name, 'LuKaWaves'); assert.deepEqual(a.templates, { login_code: 'APPROVED', ticket_reply: '' }); assert.equal(a.reports, false);
  assert.deepEqual(a.numbers.map((n) => [n.using, n.cloud]), [[true, true], [false, false]]);
}));

test('a key that ended says so, and nothing else is asked', () => run(() => refuse(190), async (call, asked, logs) => {
  const d = await call('GET'); assert.deepEqual([d.key.ok, d.key.why, d.key.no, d.accounts], [false, 'key', 190, []]); assert.equal(asked.length, 1);
  assert.ok(!logs.join().includes('tok-shh'));
}));

test('registering: the PIN goes to Meta only, and is six digits', () => run((path) => (path === '22222/register' ? { success: true } : refuse(100)), async (call, asked, logs) => {
  assert.equal((await call('POST', { do: 'register', id: '22222', pin: '12a456' })).why, 'sixDigits'); assert.equal(asked.length, 0);
  assert.deepEqual(await call('POST', { do: 'register', id: '22222', pin: '482913' }), { ok: true });
  assert.deepEqual(asked[0].body, { messaging_product: 'whatsapp', pin: '482913' }); assert.ok(!logs.join().includes('482913'));
  assert.equal((await call('POST', { do: 'register', id: '../me', pin: '482913' })).why, 'id'); assert.equal(asked.length, 1);
}));

test('a code to try: from the number that was picked, to a Gulf number, with the reason when it fails', () => {
  let no = 0;
  return run(() => (no ? refuse(no) : { messages: [{ id: 'wamid.1' }] }), async (call, asked, logs) => {
    assert.equal((await call('POST', { do: 'try', id: '22222', phone: '+1 202 555 0100' })).why, 'phone'); assert.equal(asked.length, 0);
    assert.deepEqual(await call('POST', { do: 'try', id: '22222', phone: '0500000001' }), { ok: true });
    assert.equal(asked[0].path, '22222/messages'); assert.equal(asked[0].body.to, '966500000001'); assert.equal(asked[0].body.template.name, 'login_code');
    for (const [code, why] of [[131030, 'list'], [131042, 'pay'], [133010, 'register'], [132001, 'template'], [190, 'key'], [99999, 'other']]) { no = code; assert.deepEqual(await call('POST', { do: 'try', id: '22222', phone: '0500000001' }), { ok: false, no: code, why }); }
    assert.ok(!logs.join().includes('966500000001'));
  });
});

test('reports are asked for on the account', () => run(() => ({ success: true }), async (call, asked) => {
  assert.deepEqual(await call('POST', { do: 'reports', id: '77777' }), { ok: true }); assert.deepEqual([asked[0].method, asked[0].path], ['POST', '77777/subscribed_apps']); assert.equal(whyOf(133005), 'pin');
}));

test('the messages are added to an account: the code’s as Meta writes it, the ticket’s copied from the other account', () => {
  const copy = [{ type: 'BODY', text: 'رد على {{1}}', example: { body_text: [['55']] } }, { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'عرض', url: 'https://x.test/{{1}}', example: ['https://x.test/55'] }] }];
  let no = false;
  return run((path, a) => {
    if (a.method === 'POST') return no ? Response.json({ error: { code: 100, error_user_msg: 'الاسم مستخدم tok-shh' } }, { status: 400 }) : { id: '1', status: 'PENDING' };
    if (path === '88888/message_templates') return { data: [{ name: 'ticket_reply', language: 'ar', category: 'UTILITY', components: copy }] };
    return { data: [] };
  }, async (call, asked) => {
    assert.deepEqual(await call('POST', { do: 'template', id: '77777', name: 'login_code' }), { ok: true });
    assert.deepEqual([asked[0].path, asked[0].body.name, asked[0].body.language, asked[0].body.category], ['77777/message_templates', 'login_code', 'ar', 'AUTHENTICATION']);
    assert.deepEqual(await call('POST', { do: 'template', id: '77777', name: 'ticket_reply' }), { ok: true }); assert.deepEqual(asked.at(-1).body, { name: 'ticket_reply', language: 'ar', category: 'UTILITY', components: copy });
    assert.equal((await call('POST', { do: 'template', id: '88888', name: 'ticket_reply' })).why, 'noCopy');
    no = true; assert.equal((await call('POST', { do: 'template', id: '77777', name: 'login_code' })).said, 'الاسم مستخدم ');
  }, { ...ENV, WHATSAPP_ACCOUNTS: '77777, 88888' });
});

test('what Meta said is kept for the owner, with no number, code or key in it', () => {
  const kept = []; const db = { upsert: async (t, rows) => { kept.push(rows[0]); } }; const real = globalThis.fetch; const said = console.error; console.error = () => {};
  globalThis.fetch = async () => Response.json({ error: { code: 132001, error_data: { details: 'login_code missing for 966500000001 tok-shh' } } }, { status: 404 });
  return handleWhatsApp({ request: new Request('https://lukahere.com/api/admin/whatsapp', { method: 'POST', body: JSON.stringify({ do: 'try', id: '22222', phone: '0500000001' }) }), env: ENV, json, db }).then(() => {
    assert.equal(kept[0].key, 'app_whatsapp_tried'); assert.match(readFileSync(new URL('../src/worker/index.js', import.meta.url), 'utf8'), /PRIVATE_SETTING = \/\^\(_\|app_/); // (kept from the public site)
    const v = JSON.parse(kept[0].value); assert.deepEqual([v.from, v.ok, v.no], ['22222', false, 132001]); assert.match(v.said, /login_code missing/); assert.ok(!/9665|tok-shh/.test(kept[0].value));
  }).finally(() => { globalThis.fetch = real; console.error = said; });
});

test('a code through the company: our own code, a Gulf number, and why when it says no', async () => {
  const real = globalThis.fetch; const said = console.error; console.error = () => {}; const asked = []; const kept = []; let answer = () => Response.json({ success: true });
  globalThis.fetch = async (u, init) => { asked.push({ u: String(u), key: init.headers['X-Authorization'], ...JSON.parse(init.body) }); return answer(); };
  const db = { upsert: async (t, rows) => { kept.push(rows[0].value); } };
  const go = async (env, phone = '0500000001') => (await handleWhatsApp({ request: new Request('https://lukahere.com/api/admin/whatsapp', { method: 'POST', body: JSON.stringify({ do: 'tryCompany', phone }) }), env, json, db })).json();
  const env = { ...ENV, AUTHENTICA_KEY: 'company-shh' };
  try {
    assert.equal((await go(ENV)).why, 'noCompany'); assert.equal((await go(env, '12')).why, 'phone'); assert.equal(asked.length, 0);
    assert.deepEqual(await go(env), { ok: true }); assert.deepEqual([asked[0].u, asked[0].key, asked[0].method, asked[0].phone], ['https://api.authentica.sa/api/v2/send-otp', 'company-shh', 'whatsapp', '+966500000001']); assert.match(asked[0].otp, /^\d{6}$/);
    answer = () => Response.json({ message: 'bad company-shh' }, { status: 401 }); const no = await go(env); assert.equal(no.why, 'companyKey'); assert.ok(!JSON.stringify([no, kept]).includes('company-shh')); assert.ok(!JSON.stringify(kept).includes('500000001'));
    answer = () => Response.json({ success: false, message: 'no balance' }); assert.deepEqual(await go(env), { ok: false, no: 200, why: 'company', said: 'no balance' });
  } finally { globalThis.fetch = real; console.error = said; }
});
