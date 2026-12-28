// Signing in with a phone number: nothing is really sent here, WhatsApp is played by the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { setup } from './helpers.mjs';
import { readPhone } from '../app/src/lib/gulf.ts';
import { tellTicket } from '../src/worker/phone.js';
import { watchSignIns } from '../src/worker/account-guard.js';
import { createSupabase } from '../src/worker/supabase-db.js';
const KEYS = { WHATSAPP_TOKEN: 'tok', WHATSAPP_APP_SECRET: 'app-shh', WHATSAPP_VERIFY_TOKEN: 'word', WHATSAPP_PHONE_ID: '111', WHATSAPP_TEST_NUMBERS: '+966 50 000 0001, 0500000002' };
const ONE = '0500000001'; const TWO = '966500000002'; const BORN = { year: 1999, month: 4 };
/** The two database functions, as the migration has them. */
function base(s) {
  const rows = s.db.rowsOf('app_phone_codes'); const age = (r) => Date.now() - Date.parse(r.created_at);
  s.db.rpcs.set('app_phone_code_take', (p) => {
    s.asked = p; const n = (k, v, ms) => rows.filter((r) => r[k] === v && age(r) < ms).length;
    if (rows.filter((r) => r.counted).length >= p.p_most) return 'full';
    if (rows.some((r) => r.phone === p.p_phone && r.counted && age(r) < 58e3)) return 'wait';
    if (n('phone', p.p_phone, 36e5) >= 3 || (p.p_device && n('device', p.p_device, 36e5) >= 5) || (p.p_ip && n('ip', p.p_ip, 36e5) >= 8)) return 'many';
    for (const r of rows) if (r.ticket_hash === p.p_was && r.phone === p.p_phone) r.used = true;
    rows.push({ ticket_hash: p.p_ticket, code_hash: p.p_code, phone: p.p_phone, device: p.p_device, ip: p.p_ip, listener_id: p.p_listener, tries: 0, used: false, counted: true, state: 'sent', created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 3e5).toISOString() });
    return 'ok';
  });
  s.db.rpcs.set('app_phone_code_try', (p) => {
    const r = rows.find((x) => x.ticket_hash === p.p_ticket);
    if (!r || r.used || Date.parse(r.expires_at) <= Date.now()) return { said: 'late' };
    if (r.tries >= 5) return { said: 'spent' };
    r.tries++; if (r.code_hash === p.p_code) { r.used = true; return { said: 'ok', phone: r.phone, listener: r.listener_id }; }
    return { said: r.tries >= 5 ? 'spent' : 'wrong' };
  });
  return rows;
}
const run = (name, fn) => test('phone: ' + name, async () => {
  const s = setup(); const real = globalThis.fetch; Object.assign(s.env, KEYS); const rows = base(s); const wa = { sent: [], no: 0, mails: [] };
  globalThis.fetch = async (u, init) => {
    const at = String(u);
    if (at.startsWith('https://graph.facebook.com/')) { const b = JSON.parse(init.body); wa.sent.push({ at, auth: init.headers.authorization, ...b }); return wa.no ? Response.json({ error: { code: wa.no } }, { status: 400 }) : Response.json({ messages: [{ id: 'wamid.' + wa.sent.length }] }); }
    if (/\/auth\/v1\/(otp|recover)/.test(at)) { wa.mails.push(JSON.parse(init.body).email); return new Response('{}'); }
    if (/\/auth\/v1\/verify/.test(at)) return new Response('{}', { status: JSON.parse(init.body).token === '12345678' ? 200 : 403 });
    if (/\/auth\/v1\/admin/.test(at)) return new Response('{"id":"u"}');
    return real(u, init);
  };
  s.db.rpcs.set('app_auth_person', () => ({ id: 'u', ready: true }));
  let now = ONE;
  s.ask = (phone = ONE, more = {}, extra = {}) => ((now = phone),  s.call('POST', '/api/app/phone/code', { body: { phone, lang: 'ar', ...more }, ...extra }));
  s.use = (phone) => (now = phone);
  s.last = () => wa.sent.at(-1).template.components[0].parameters[0].text;
  s.check = (ticket, code = s.last(), extra = {}) => s.call('POST', '/api/app/phone/check', { body: { ticket, code, phone: now }, ...extra });
  s.later = () => rows.forEach((r) => { r.created_at = new Date(Date.parse(r.created_at) - 61e3).toISOString(); });
  s.way = (step, body, extra = {}) => s.call('POST', '/api/app/ways/' + step, { body, ...extra });
  s.come = async (phone = ONE, extra) => { const a = await s.ask(phone); assert.equal(a.status, 200); return s.check(a.data.ticket, undefined, extra); };
  s.join = async (body = {}, phone) => { const m = await s.come(phone); assert.equal(m.data.needMore, true); return s.way('complete', { ticket: m.data.ticket, name: 'Sara', username: 'saraa', ...BORN, ...body }); };
  s.link = (id, sub = '966500000001') => s.db.rows('app_sign_ins').push({ way: 'phone', sub, listener_id: id });
  s.hook = (statuses, { secret = 'app-shh', value = {}, id = '111' } = {}) => { const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: id }, statuses, ...value } }] }] }); return s.call('POST', '/api/app/whatsapp/webhook', { raw, headers: { 'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex') } }); };
  try { await fn(s, wa, rows); } finally { globalThis.fetch = real; s.done(); }
});

run('somebody new: the code, then name, username and birthday, no email; next time it’s the same account', async (s, wa, rows) => {
  const a = await s.ask('٠٥٠٠٠٠٠٠٠١'); assert.deepEqual([a.status, a.data.digits, a.data.wait], [200, 6, 60]);
  const m = wa.sent[0]; assert.match(m.at, /\/111\/messages$/); assert.equal(m.auth, 'Bearer tok'); assert.deepEqual([m.to, m.type, m.template.name, m.template.language.code], ['966500000001', 'template', 'login_code', 'ar']);
  assert.match(s.last(), /^\d{6}$/); assert.deepEqual(m.template.components[1], { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: s.last() }] });
  assert.ok(!JSON.stringify(rows).includes(s.last()), 'kept only as a hash'); assert.ok(!JSON.stringify(a.data).includes(s.last())); assert.ok(!JSON.stringify(rows).includes(a.data.ticket)); assert.ok(!JSON.stringify(rows).includes('500000001'), 'nor the number');
  const more = (await s.check(a.data.ticket)).data; assert.equal(more.needMore, true); assert.equal(more.token, undefined); assert.equal(s.db.rows('app_listeners').length, 0); assert.ok(!JSON.stringify(s.db.rows('app_sign_in_tries')).includes('500000001'));
  assert.equal((await s.way('complete', { ticket: more.ticket, name: 'Sara', username: 'saraa' })).status, 400, 'the birthday is needed');
  const one = (await s.way('complete', { ticket: more.ticket, name: 'Sara', username: 'saraa', ...BORN })).data; assert.ok(one.token); assert.deepEqual([one.listener.email, one.listener.username], ['', 'saraa']);
  assert.ok(!JSON.stringify(s.db.rows('app_listeners')).includes('500000001'), 'the number isn’t on the profile');
  s.later(); const two = (await s.come()).data; assert.equal(two.listener.id, one.listener.id); assert.ok(two.token); assert.equal(s.db.rows('app_listeners').length, 1);
});
run('the same answer whether the number is here or not', async (s) => {
  await s.person(7); s.link(7); const a = await s.ask(ONE); const b = await s.ask(TWO);
  assert.deepEqual([a.status, Object.keys(a.data), a.data.wait], [b.status, Object.keys(b.data), b.data.wait]);
});
run('a wrong code, five of them, and one used twice', async (s) => {
  const a = await s.ask(); const no = s.last() === '000000' ? '111111' : '000000';
  for (let i = 0; i < 4; i++) assert.equal((await s.check(a.data.ticket, no)).status, 401);
  assert.equal((await s.check(a.data.ticket, no)).status, 429); assert.equal((await s.check(a.data.ticket)).status, 429, 'even the right one now');
  s.later(); const b = await s.ask(); assert.equal((await s.check(b.data.ticket)).status, 200); assert.equal((await s.check(b.data.ticket)).status, 410);
  assert.equal((await s.check('made-up', '123456')).status, 410);
});
run('one that expired, and one asked for again', async (s, wa, rows) => {
  const a = await s.ask(); const first = s.last(); rows[0].expires_at = new Date(Date.now() - 1).toISOString(); assert.equal((await s.check(a.data.ticket)).status, 410);
  rows[0].expires_at = new Date(Date.now() + 3e5).toISOString(); assert.equal((await s.ask(ONE, { was: a.data.ticket })).status, 429, 'not before a minute'); assert.equal(wa.sent.length, 1);
  s.later(); const b = await s.ask(ONE, { was: a.data.ticket }); assert.equal((await s.check(a.data.ticket, first)).status, 410); assert.equal((await s.check(b.data.ticket)).status, 200);
});
run('the day’s most: nothing more is sent, and it can be changed', async (s, wa) => {
  s.env.WHATSAPP_DAILY_LIMIT = '1'; assert.equal((await s.ask()).status, 200); const r = await s.ask(TWO); assert.equal(r.status, 503); assert.match(r.data.error, /another way/); assert.equal(wa.sent.length, 1);
  s.env.WHATSAPP_DAILY_LIMIT = '2'; assert.equal((await s.ask(TWO)).status, 200); delete s.env.WHATSAPP_DAILY_LIMIT; await s.ask(TWO); assert.equal(s.asked.p_most, 50);
});
run('too many for one number, and the phone and address are kept only as hashes', async (s, wa, rows) => {
  const headers = { 'x-luka-device': 'device-one', 'cf-connecting-ip': '9.9.9.9' };
  for (let i = 0; i < 3; i++) { assert.equal((await s.ask(ONE, {}, { headers })).status, 200); s.later(); }
  assert.equal((await s.ask(ONE, {}, { headers })).status, 429); assert.equal(wa.sent.length, 3); assert.ok(rows[0].device && rows[0].ip); assert.ok(!/device-one|9\.9\.9\.9/.test(JSON.stringify(rows)));
});
run('WhatsApp refuses it: said, not counted, and the ticket is no good', async (s, wa, rows) => {
  wa.no = 131000; const r = await s.ask(); assert.equal(r.status, 502); assert.equal(r.data.ticket, undefined); assert.deepEqual([rows[0].counted, rows[0].used, rows[0].state], [false, true, 'failed']);
  wa.no = 0; assert.equal((await s.ask()).status, 200, 'and it can be tried again');
});
run('the Arabic template goes to everyone, in English too, and once', async (s, wa) => { assert.equal((await s.ask(ONE, { lang: 'en' })).status, 200); assert.deepEqual(wa.sent.map((m) => m.template.language.code), ['ar']); });
run('only the numbers allowed, only Gulf mobiles, and nobody when none are written', async (s, wa, rows) => {
  assert.equal((await s.ask('0500000009')).status, 403); for (const bad of ['+14155550100', '0112345678', '05000', '', '+97150000001']) assert.equal((await s.ask(bad)).status, 400, bad); assert.equal(rows.length, 0);
  delete s.env.WHATSAPP_TEST_NUMBERS; assert.equal((await s.ask()).status, 403); assert.equal(wa.sent.length, 0);
  s.env.WHATSAPP_OPEN = 'yes'; assert.equal((await s.ask('0500000009')).status, 200);
});
run('the six Gulf countries, however the number is written, and always kept as one', async (s, wa) => {
  s.env.WHATSAPP_OPEN = 'yes'; s.env.WHATSAPP_DAILY_LIMIT = '6'; const all = [['966', '501234567'], ['971', '501234567'], ['965', '51234567'], ['974', '33123456'], ['973', '39123456'], ['968', '92123456']];
  for (const [key, n] of all) {
    const ar = (x) => x.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
    for (const [typed, k] of [[n, key], ['0' + n, key], [key + n, '966'], ['+' + key + n, '966'], ['00' + key + '0' + n, '966'], [ar('+' + key + ' ' + n), '966'], [ar('0' + n), key], [n.slice(0, 3) + '-' + n.slice(3), key]]) assert.equal(readPhone(typed, k).phone, key + n, typed);
    for (const bad of [n.slice(1), n + '1', '1' + n.slice(1)]) assert.equal(readPhone(bad, key).phone, undefined, key + bad);
    assert.equal((await s.ask(n, { key })).status, 200); assert.equal(wa.sent.at(-1).to, key + n);
  }
  assert.equal((await s.ask('502222222', { key: '971' })).status, 503, 'the day’s most is for all of them together');
  for (const far of ['+14155550100', '0020 100 123 4567', '+905321234567', '447911123456']) { const r = await s.ask(far); assert.equal(r.status, 400); assert.match(r.data.error, /isn’t supported/); } assert.equal(wa.sent.length, 6);
});
run('one number is one account, however it’s written; each country opens on its own key', async (s) => {
  s.env.WHATSAPP_OPEN = 'yes'; const m = await s.come('+971 50 123 4567'); await s.way('complete', { ticket: m.data.ticket, name: 'Sara', username: 'saraa', ...BORN }); assert.equal(s.db.rows('app_sign_ins')[0].sub, '971501234567');
  s.later(); const a = await s.ask('٠٥٠١٢٣٤٥٦٧', { key: '971' }); assert.ok((await s.call('POST', '/api/app/phone/check', { body: { ticket: a.data.ticket, code: s.last(), phone: '0501234567', key: '971' } })).data.token); assert.equal(s.db.rows('app_listeners').length, 1);
  const at = async (country) => (await s.call('GET', '/api/app/phone/ready', { cf: { country } })).data.key; assert.deepEqual([await at('KW'), await at('om'), await at('US'), await at(undefined)], ['965', '968', '966', '966']);
});
run('it isn’t shown until it’s open, nor when a key is missing', async (s) => {
  const ways = async () => (await s.call('GET', '/api/app/config')).data.ways; assert.deepEqual(await ways(), []); assert.equal((await s.call('GET', '/api/app/phone/ready')).data.on, true);
  s.env.WHATSAPP_OPEN = 'yes'; assert.deepEqual(await ways(), ['phone']);
  for (const k of ['WHATSAPP_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_PHONE_ID']) { const v = s.env[k]; delete s.env[k]; assert.deepEqual(await ways(), []); assert.equal((await s.call('GET', '/api/app/phone/ready')).data.on, false); assert.equal((await s.ask()).status, 503); s.env[k] = v; }
});
run('WhatsApp’s side: its word to start, its signature after, and only how a code went', async (s, wa, rows) => {
  const get = (t) => s.call('GET', '/api/app/whatsapp/webhook?hub.mode=subscribe&hub.challenge=4455&hub.verify_token=' + t);
  assert.deepEqual([(await get('word')).status, String((await get('word')).data)], [200, '4455']); assert.equal((await get('other')).status, 403); assert.equal((await get('')).status, 403);
  const a = await s.ask(); const state = async () => (await s.call('POST', '/api/app/phone/state', { body: { ticket: a.data.ticket } })).data.state; assert.equal(await state(), 'sent');
  const failed = [{ id: 'wamid.1', status: 'failed', errors: [{ code: 131026 }] }];
  assert.equal((await s.hook(failed, { secret: 'nope' })).status, 401); assert.equal((await s.call('POST', '/api/app/whatsapp/webhook', { body: {} })).status, 401); await s.hook(failed, { id: '999' }); assert.equal(await state(), 'sent');
  assert.equal((await s.hook(failed)).status, 200); assert.equal(await state(), 'failed');
  await s.hook([{ id: 'wamid.1', status: 'delivered' }]); await s.hook(failed); assert.equal(await state(), 'delivered');
  const before = JSON.stringify([...s.db.tables]); const r = await s.hook(undefined, { value: { messages: [{ from: '966511111111', text: { body: 'hello there' } }] } }); assert.equal(r.status, 200); assert.equal(JSON.stringify([...s.db.tables]), before, 'what people write is not kept');
});
run('an email with it: proven first; one that’s somebody’s is never put together', async (s, wa) => {
  await s.person(7, { email: 'mine@x.com' }); const m = (await s.come()).data; const mail = (email) => s.way('email', { ticket: m.ticket, email });
  assert.equal((await mail('nope')).status, 400); const a = await mail('mine@x.com'); const b = await mail('new@x.com'); assert.deepEqual([a.status, a.data.needEmail, Object.keys(a.data)], [b.status, b.data.needEmail, Object.keys(b.data)]);
  await mail('mine@x.com'); assert.equal((await s.way('confirm', { ticket: m.ticket, code: '12345678' })).status, 409); assert.equal(s.db.rows('app_sign_ins').length, 0);
  await mail('new@x.com'); assert.equal((await s.way('confirm', { ticket: m.ticket, code: '00000000' })).status, 401); assert.equal((await s.way('confirm', { ticket: m.ticket, code: '12345678' })).data.needMore, true);
  const r = (await s.way('complete', { ticket: m.ticket, name: 'Sara', username: 'saraa', mail: true, ...BORN })).data; assert.equal(r.listener.email, 'new@x.com'); assert.notEqual(Number(r.listener.id), 7);
});
run('an email not proven, or skipped, isn’t kept', async (s) => {
  const m = (await s.come()).data; await s.way('email', { ticket: m.ticket, email: 'new@x.com' });
  assert.equal((await s.way('complete', { ticket: m.ticket, name: 'Sara', username: 'saraa', mail: false, ...BORN })).data.listener.email, '');
});
run('the number said with the code has to be the one it was sent to; what’s old goes by itself', async (s, wa, rows) => {
  const a = await s.ask(); s.use(TWO); assert.equal((await s.check(a.data.ticket)).status, 410); assert.equal(s.db.rows('app_sign_in_tries').length, 0);
  rows[0].created_at = new Date(Date.now() - 3 * 864e5).toISOString(); await watchSignIns(createSupabase(s.env)); assert.equal(s.db.rows('app_phone_codes').length, 0);
});
run('a reply on a ticket: told to whoever has a number, not twice in a row', async (s, wa) => {
  const db = createSupabase(s.env); const tell = (account, ticket = 55) => tellTicket({ db, env: s.env, ticket, account });
  await s.person(7); await s.person(8); assert.equal(await tell(8), false); s.link(7); assert.equal(await tell(7), true);
  const { to, template: m } = wa.sent[0]; assert.deepEqual([to, m.name, m.language.code], ['966500000001', 'ticket_reply', 'ar']); assert.deepEqual(m.components.map((c) => [c.type, c.sub_type, c.index, c.parameters[0].text]), [['body', undefined, undefined, '55'], ['button', 'url', '0', '55']]);
  assert.equal(await tell(7), false); assert.equal(await tell(7, 56), true); assert.equal(wa.sent[1].template.language.code, 'ar');
  s.env.WHATSAPP_DAILY_LIMIT = '2'; assert.equal(await tell(7, 57), false); delete s.env.WHATSAPP_DAILY_LIMIT; s.env.WHATSAPP_TEST_NUMBERS = ''; assert.equal(await tell(7, 58), false); assert.equal(wa.sent.length, 2);
});
run('no new account over a VPN', async (s) => {
  const a = await s.ask(); const r = await s.check(a.data.ticket, undefined, { cf: { asn: 9009, country: 'NL' } }); assert.equal(r.status, 403); assert.equal(s.db.rows('app_listeners').length, 0);
});
run('banned, and 2-step', async (s) => {
  const t = await s.person(7, { locked: 'ban' }); void t; s.link(7); const r = await s.come(); assert.ok(r.status >= 400); assert.equal(r.data.token, undefined);
  await s.person(8, { email: 'b@x.com' }); s.link(8, '966500000002'); s.db.rows('app_wave_settings').push({ account_id: 8, two_step: true });
  const two = (await s.come(TWO)).data; assert.equal(two.needCode, true); assert.equal(two.token, undefined);
});
run('under 13: kept shut, whatever is said next time', async (s) => {
  assert.equal((await s.join({ year: new Date().getUTCFullYear() - 9 })).data.locked, true); s.later(); const r = await s.come(); assert.ok(r.status >= 400); assert.equal(r.data.token, undefined);
});
run('Settings: added, changed, seen by its person only, and never the last way in taken off', async (s, wa) => {
  const token = await s.person(7, { email: 'a@x.com' }); s.db.rows('app_sessions').find((x) => x.listener_id === 7).made_by = 'code'; const code = { code: '12345678' };
  const ask = (phone, body = code) => s.use(phone) && s.call('POST', '/api/app/me/ways/phone', { token, body: { phone, lang: 'en', ...body } });
  assert.equal((await ask(ONE, {})).status, 403, 'only once it’s really them'); assert.equal(wa.sent.length, 0);
  const a = await ask(ONE); assert.equal(a.status, 200); assert.equal((await s.check(a.data.ticket)).status, 403, 'not from a phone where it isn’t open');
  s.later(); const b = await ask(ONE); assert.equal((await s.check(b.data.ticket, undefined, { token })).data.connected, 'phone');
  const c = await ask(TWO); assert.equal((await s.check(c.data.ticket, undefined, { token })).data.connected, 'phone'); assert.deepEqual(s.db.rows('app_sign_ins').map((r) => [r.sub, Number(r.listener_id)]), [[TWO, 7]]);
  const sec = (await s.call('GET', '/api/app/me/security', { token })).data; assert.equal(sec.phone, '+966 •••• 0002'); assert.equal(sec.phoneOn, false);
  const other = await s.person(9); const seen = JSON.stringify([(await s.call('GET', '/api/app/people/7', { token: other })).data, (await s.call('GET', '/api/app/me', { token })).data]); assert.ok(!/0000002|0002/.test(seen));
  assert.ok(s.db.rows('app_system_notes').some((n) => n.kind === 'wayOn' && n.data.way === 'Phone number'));
  assert.equal((await s.call('POST', '/api/app/me/ways/phone/off', { token, body: code })).status, 200); assert.equal(s.db.rows('app_sign_ins').length, 0);
});
run('a number on another account is refused there too', async (s) => {
  const token = await s.person(7, { email: 'a@x.com' }); await s.person(8); s.link(8); const a = await s.call('POST', '/api/app/me/ways/phone', { token, body: { phone: ONE, code: '12345678' } });
  assert.equal(a.status, 200); assert.equal((await s.check(a.data.ticket, undefined, { token })).status, 409); assert.equal(Number(s.db.rows('app_sign_ins')[0].listener_id), 8);
});
run('the only way in stays', async (s) => {
  const { token } = (await s.join()).data; const r = await s.call('POST', '/api/app/me/ways/phone/off', { token, body: {} }); assert.equal(r.status, 409); assert.equal(s.db.rows('app_sign_ins').length, 1);
});

/** Our own sender, played by the test. */
const sender = (s) => { const told = []; const n = { told, answer: () => ({ id: 'OURS' + told.length, state: 'delivered' }) }; s.env.NOTIFY = { send: async (m) => { told.push(m); return n.answer(); } }; for (const k of ['WHATSAPP_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_PHONE_ID']) delete s.env[k]; return n; };
run('our own sender: the code goes through it, in their language, and nothing goes to Meta', async (s, wa, rows) => {
  const n = sender(s); assert.equal((await s.call('GET', '/api/app/phone/ready')).data.on, true); const a = await s.ask(ONE, { lang: 'en' }); assert.equal(a.status, 200);
  const { to, kind, lang, values } = n.told[0]; assert.deepEqual([to, kind, lang], ['966500000001', 'code', 'en']); assert.match(values.code, /^\d{6}$/); assert.equal(rows[0].state, 'delivered'); assert.ok(!JSON.stringify([rows, a.data]).includes(values.code));
  assert.equal((await s.check(a.data.ticket, values.code)).data.needMore, true); assert.equal(wa.sent.length, 0);
  assert.equal((await s.ask('0500000009')).status, 403, 'still only the numbers allowed'); s.env.WHATSAPP_MORE_NUMBERS = '0500000009'; assert.equal((await s.ask('0500000009')).status, 200);
});
run('our own sender can’t, or isn’t there: said, not counted, and it can be asked again', async (s, wa, rows) => {
  const n = sender(s); const fine = n.answer; n.answer = () => ({ no: 'link' }); assert.equal((await s.ask()).status, 502); assert.deepEqual([rows[0].counted, rows[0].used, rows[0].state], [false, true, 'failed']);
  n.answer = () => { throw new Error('gone'); }; assert.equal((await s.ask()).status, 502); n.answer = fine; assert.equal((await s.ask()).status, 200); assert.equal(s.db.rows('settings').length, 0);
});
run('our own sender: a ticket opened, answered and moved are each told once', async (s) => {
  const n = sender(s); const db = createSupabase(s.env); const tell = (more = {}) => tellTicket({ db, env: s.env, ticket: 55, account: 7, ...more }); await s.person(7); s.link(7);
  assert.deepEqual([await tell({ kind: 'ticket_new' }), await tell(), await tell({ kind: 'ticket_closed' }), await tell({ kind: 'ticket_new' }), await tell(), await tell({ kind: 'ticket_closed' })], [true, true, true, false, false, false]);
  assert.deepEqual(n.told.map((m) => [m.kind, m.values.number, m.lang]), [['ticket_new', 55, 'ar'], ['ticket_reply', 55, 'ar'], ['ticket_closed', 55, 'ar']]);
  s.db.rows('tickets').push({ id: 56, message: 'My song is missing' }, { id: 57, message: 'أغنيتي missing' }); for (const ticket of [56, 57]) await tell({ ticket }); assert.deepEqual(n.told.slice(-2).map((m) => m.lang), ['en', 'ar'], 'in the language it was written in');
});
run('with Meta only, opening and moving a ticket say nothing', async (s, wa) => { const db = createSupabase(s.env); await s.person(7); s.link(7); assert.equal(await tellTicket({ db, env: s.env, ticket: 5, account: 7, kind: 'ticket_new' }), false); assert.equal(wa.sent.length, 0); });

const PASS = 'right-pass-1';
const EMAIL = '12345678';
/** Somebody with a password, an email, 2-step on and (`sub`) a number. */
const stepped = async (s, sub = '966500000001') => {
  const token = await s.person(7, { email: 'a@x.com', password_hash: 'code$' }); assert.equal((await s.call('POST', '/api/app/me/password', { token, body: { password: PASS, code: EMAIL } })).status, 200);
  assert.equal((await s.call('POST', '/api/app/me/two-step', { token, body: { on: true, code: EMAIL } })).status, 200); if (sub) s.link(7, sub);
  const n = sender(s); n.login = (more = {}) => s.call('POST', '/api/app/login', { body: { email: 'a@x.com', password: PASS, lang: 'ar', ...more } }); n.again = (ticket, by) => s.call('POST', '/api/app/two-step/send', { body: { ticket, by, lang: 'ar' } });
  n.enter = (ticket, code, email = 'a@x.com') => s.call('POST', '/api/app/code/verify', { body: { email, code, ticket } }); n.last = () => n.told.at(-1).values.code; return n;
};
run('2-step: the password, then a code to the number on WhatsApp', async (s, wa) => {
  const n = await stepped(s); const mails = wa.mails.length; const a = (await n.login()).data;
  assert.deepEqual([a.needCode, a.by, a.can, a.digits, a.sentTo, a.token], [true, 'phone', ['phone', 'email'], 6, '+966 •••• 0001', undefined]); assert.equal(wa.mails.length, mails, 'no email too'); assert.ok(!JSON.stringify(a).includes(n.last()));
  assert.equal((await n.enter(a.ticket, n.last() === '000000' ? '111111' : '000000')).status, 401); assert.equal((await n.enter('made-up', n.last())).status, 401, 'only with its ticket'); assert.equal((await n.enter(a.ticket, n.last(), 'b@x.com')).status, 401);
  const r = (await n.enter(a.ticket, n.last())).data; assert.ok(r.token); assert.equal(Number(r.listener.id), 7); assert.equal((await n.enter(a.ticket, n.last())).status, 401, 'once');
});
run('2-step: the email instead, and back; the one before stops', async (s, wa) => {
  const n = await stepped(s); const a = (await n.login()).data; const first = n.last(); const b = (await n.again(a.ticket, 'email')).data; assert.deepEqual([b.by, b.can], ['email', ['phone', 'email']]); assert.equal(wa.mails.at(-1), 'a@x.com');
  assert.equal((await n.enter(a.ticket, first)).status, 401); assert.equal((await n.again(b.ticket, 'phone')).status, 429, 'not within a minute'); s.later(); const c = (await n.again(b.ticket, 'phone')).data; assert.equal(c.by, 'phone'); assert.equal((await n.enter(b.ticket, EMAIL)).status, 401); assert.ok((await n.enter(c.ticket, n.last())).data.token);
  const d = (await n.login()).data; assert.equal(d.by, 'email', 'asked too soon for WhatsApp: the email has it'); assert.ok((await n.enter(d.ticket, EMAIL)).data.token);
  assert.equal((await n.again('made-up', 'email')).status, 410);
});
run('2-step: WhatsApp down, no number, or a number not allowed: the email, as before', async (s) => {
  const n = await stepped(s, ''); const none = (await n.login()).data; assert.deepEqual([none.by, none.can], ['email', ['email']]); assert.equal((await n.again(none.ticket, 'phone')).status, 503);
  s.link(7); n.answer = () => ({ no: 'link' }); const down = (await n.login()).data; assert.equal(down.by, 'email'); assert.ok((await n.enter(down.ticket, EMAIL)).data.token);
  s.db.rows('app_sign_ins')[0].sub = '966500000009'; n.told.length = 0; assert.deepEqual((await n.login()).data.can, ['email']); assert.equal(n.told.length, 0);
});
run('2-step: coming in with the number itself, the second step is the email and never the same number', async (s) => {
  const n = await stepped(s); const a = await s.ask(); const r = (await s.check(a.data.ticket, n.last())).data; assert.deepEqual([r.needCode, r.by, r.can, r.token], [true, 'email', ['email'], undefined]);
  s.later(); assert.equal((await n.again(r.ticket, 'phone')).status, 503); const again = (await n.again(r.ticket, 'email')).data; s.later(); const b = await s.ask(); assert.equal((await n.enter(again.ticket, n.last())).status, 401); void b;
  assert.ok((await n.enter(again.ticket, EMAIL)).data.token);
});
run('2-step: the second step’s ticket opens nothing by itself', async (s) => {
  const n = await stepped(s); const a = (await n.login()).data; s.use(ONE); const r = await s.check(a.ticket, n.last()); assert.equal(r.status, 403); assert.equal(r.data.token, undefined);
});
run('2-step: with both to pick from nothing is sent until they say which', async (s, wa) => {
  const n = await stepped(s); const mails = wa.mails.length; const a = (await n.login({ choose: true })).data; assert.deepEqual([a.needCode, a.choose, a.can, a.to.phone, a.by], [true, true, ['phone', 'email'], '+966 •••• 0001', undefined]); assert.match(a.to.email, /@x\.com$/);
  assert.equal(n.told.length, 0); assert.equal(wa.mails.length, mails); assert.equal((await n.enter(a.ticket, '123456')).status, 401);
  const b = (await n.again(a.ticket, 'phone')).data; assert.equal(b.by, 'phone'); assert.equal(wa.mails.length, mails); assert.ok((await n.enter(b.ticket, n.last())).data.token);
  const c = (await n.again((await n.login({ choose: true })).data.ticket, 'email')).data; assert.equal(c.by, 'email'); assert.equal(n.told.length, 1); assert.ok((await n.enter(c.ticket, EMAIL)).data.token);
  s.db.rows('app_sign_ins').length = 0; const d = (await n.login({ choose: true })).data; assert.deepEqual([d.by, d.choose], ['email', undefined], 'only the email: it goes at once');
});
