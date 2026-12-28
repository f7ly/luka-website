// Signing in with a phone number. The code is ours: made here, kept only as a hash, and sent from LuKaWaves' own number by our
// own sender (the luka-notify Worker, NOTIFY; where there's none, WhatsApp's Cloud API). Once it comes back right, the rest is the same as the other ways in (outside.js). Every code costs
// money, so the database counts them before any is sent (app_phone_code_take).
import { hashOf, whoIsAsking } from './account-guard.js';
import { beginPhone } from './outside.js';
import { markOf } from './phone-secret.js';
import { keyOfPlace, readPhone } from '../../app/src/lib/gulf.ts';

const KEYS = ['WHATSAPP_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_PHONE_ID'];
export const GRAPH = 'https://graph.facebook.com/v24.0/';
/** Their names at WhatsApp: the code (Authentication), and a new reply on a ticket (Utility). */
export const CODE = 'login_code'; export const TICKET = 'ticket_reply';
export const val = (env, k) => String(env[k] || '').trim();
const enc = new TextEncoder();

/** Our own sender, when it's there: it says { id, state } or { no }, and tries again by itself. */
const ours = async (env, phone, kind, lang, values) => {
  try { const r = await env.NOTIFY.send({ to: phone, kind, lang: lang === 'en' ? 'en' : 'ar', values }); if (!r?.id) console.error('whatsapp not sent', kind, String(r?.no || '')); return r?.id ? r : { no: String(r?.no || 'line') }; }
  catch (e) { console.error('whatsapp not sent', kind, String(e?.name || 'failed')); return { no: 'line' }; }
};
/** Whether there's anything to send with. */
export const phoneReady = (env) => Boolean(env.NOTIFY) || KEYS.every((k) => Boolean(val(env, k)));
/** For everyone, once it's said so (WHATSAPP_OPEN = yes). Until then only the numbers in WHATSAPP_TEST_NUMBERS are sent to. */
export const phoneOpen = (env) => phoneReady(env) && /^(yes|on|true|1)$/i.test(val(env, 'WHATSAPP_OPEN'));
/** Codes in a day, for the whole app. */
const mostOf = (env) => { const v = val(env, 'WHATSAPP_DAILY_LIMIT'); return /^\d{1,6}$/.test(v) ? Number(v) : 50; };

/** The number as it's kept (9665…, 9715…), or '' when it isn't a Gulf mobile. One written there with no key is a Saudi one. */
export const gulf = (typed, key) => readPhone(typed, String(key || '')).phone || '';
const allowed = (env, phone) => phoneOpen(env) || (val(env, 'WHATSAPP_TEST_NUMBERS') + ',' + val(env, 'WHATSAPP_MORE_NUMBERS')).split(/[,;\n]+/).some((x) => gulf(x) === phone);
/** What its own person sees of it. */
export const shownPhone = (phone) => (phone ? '+' + String(phone).slice(0, 3) + ' •••• ' + String(phone).slice(-4) : '');

const random = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** Six digits, evenly picked. */
export const sixDigits = () => { let s = ''; while (s.length < 6) for (const b of crypto.getRandomValues(new Uint8Array(12))) if (b < 250 && s.length < 6) s += b % 10; return s; };
const codeHash = (ticket, code) => hashOf('phone:' + ticket + ':' + code);

/** Meta's words about an error, with no key and no number in them. */
const clean = (env, said, phone) => String(said || '').split(val(env, 'WHATSAPP_TOKEN')).join('').split(phone).join('…').replace(/\d{9,}/g, '…').slice(0, 240);
/** The last answers of Meta, for the owner's WhatsApp page: never a number or a code. */
export const keepLast = (db, part, value) => db.upsert('settings', [{ key: 'app_whatsapp_' + part, value: JSON.stringify({ at: new Date().toISOString(), ...value }).slice(0, 4000) }], { onConflict: 'key', returning: false }).catch(() => {});

/** Sends one of them from a number of ours: { id } at WhatsApp, or { no, said }, its kind of error and Meta's words. `button`: what goes in its first button. */
export async function sendFrom(env, from, phone, name, said, button) {
  try {
    // The templates are kept in Arabic only.
    const answer = await fetch(GRAPH + encodeURIComponent(from) + '/messages', {
      method: 'POST', signal: AbortSignal.timeout(12000), headers: { authorization: 'Bearer ' + val(env, 'WHATSAPP_TOKEN'), 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: phone, type: 'template', template: { name, language: { code: 'ar' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: said }] }, { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: button }] }] } }),
    });
    const told = await answer.json().catch(() => null);
    const r = answer.ok && told?.messages?.[0]?.id ? { id: String(told.messages[0].id) } : { no: Number(told?.error?.code) || answer.status, said: clean(env, told?.error?.error_data?.details || told?.error?.message, phone) };
    // Only the kind of error: never the number or the code.
    if (!r.id) console.error('whatsapp not sent', name, r.no);
    return r;
  } catch (e) { console.error('whatsapp not sent', name, String(e?.name || 'failed')); return { no: 0 }; }
}
const send = async (env, ...what) => (await sendFrom(env, val(env, 'WHATSAPP_PHONE_ID'), ...what)).id || null;

/** Asks for a code. The answer is the same whoever the number belongs to. `listener`: adding it to that account. */
export async function askCode({ db, env, request, data, fail, reply, listener = null }) {
  if (!phoneReady(env)) return fail('That isn’t available right now.', 503);
  // Before anything is counted or sent: a mobile, as long as they are in its country, in one of the six.
  const { phone, no } = readPhone(data.phone, String(data.key || ''));
  if (no === 'far') return fail(listener ? 'This number isn’t supported.' : 'This number isn’t supported. Sign in with your email, Telegram, Google or Discord.');
  if (!phone) return fail('Check the number. It has to be a mobile number.');
  if (!allowed(env, phone)) return fail('This number can’t get a code yet. Sign in another way.', 403);
  const ticket = random(); const room = await sendCode({ db, env, request, phone, ticket, listener, was: data.was, lang: data.lang });
  return NOT_SENT[room] ? fail(...NOT_SENT[room]) : reply({ ticket, digits: 6, wait: 60 });
}
const LOST = ['We couldn’t send the code on WhatsApp. Try again later, or sign in another way.', 502];
const NOT_SENT = { full: ['No more codes on WhatsApp today. Sign in another way.', 503], wait: ['Wait a minute, then ask for another code.', 429], many: ['Too many codes for now. Try later, or sign in another way.', 429], lost: LOST };

/** Makes a code for `ticket` and sends it: 'ok', or what stopped it ('full', 'wait', 'many', 'lost'). */
async function sendCode({ db, env, request, phone, ticket, listener, was, lang }) {
  const who = await whoIsAsking(request); const phoneId = String(request.headers.get('x-luka-device') || '').trim().slice(0, 100);
  const code = sixDigits(); const key = await hashOf(ticket);
  const room = await db.rpc('app_phone_code_take', { p_ticket: key, p_code: await codeHash(ticket, code), p_phone: await markOf(env, phone), p_device: phoneId ? (await hashOf('luka-device:' + phoneId)).slice(0, 32) : null, p_ip: who.ip || null, p_listener: listener ? Number(listener) : null, p_was: was ? await hashOf(String(was).slice(0, 80)) : null, p_most: mostOf(env) });
  if (room !== 'ok') return NOT_SENT[room] ? room : 'lost';
  const { id, no: why, said, state } = env.NOTIFY ? await ours(env, phone, 'code', lang, { code }) : await sendFrom(env, val(env, 'WHATSAPP_PHONE_ID'), phone, CODE, code, code);
  if (!id && !env.NOTIFY) await keepLast(db, 'failed', { from: val(env, 'WHATSAPP_PHONE_ID'), no: why, said });
  const at = 'ticket_hash=eq.' + key;
  if (!id) { await db.update('app_phone_codes', at, { used: true, counted: false, state: 'failed' }, { returning: false }).catch(() => {}); return 'lost'; }
  await db.update('app_phone_codes', at, { message_hash: await hashOf(id), ...(state === 'delivered' ? { state } : {}) }, { returning: false }).catch(() => {});
  return 'ok';
}

/** The number on an account, when codes can go to it now; or ''. */
export async function stepPhone({ db, env, account }) {
  if (!phoneReady(env)) return '';
  const phone = ((await db.select('app_sign_ins', 'select=sub&listener_id=eq.' + Number(account) + '&way=eq.phone&limit=1').catch(() => [])) || [])[0]?.sub;
  return phone && gulf('+' + phone) === phone && allowed(env, phone) ? phone : '';
}
/** 2-step verification: the second step's code, to the account's own number. Each one asked for has its own ticket, so the one before stops with it. */
export async function sendStepCode({ db, env, request, phone, ticket, account, was, lang }) {
  const room = await sendCode({ db, env, request, phone, ticket, listener: account, was, lang });
  return room === 'ok' ? { sentTo: shownPhone(phone), digits: 6, wait: 60 } : { no: NOT_SENT[room] };
}
/** Whether that was the code sent for this ticket, to this account's number. */
export async function rightStepCode({ db, ticket, code, account }) {
  const r = await db.rpc('app_phone_code_try', { p_ticket: await hashOf(ticket), p_code: await codeHash(ticket, code) }).catch(() => null);
  return r?.said === 'ok' && Number(r.listener) === Number(account);
}

/** Something happened on a ticket: its person is told on WhatsApp too, when their number is on their account. `kind`: a reply from
 *  LuKa Studio, or (our own sender only) that it was opened (ticket_new) or moved to a state (ticket_in_progress, ticket_closed,
 *  ticket_open). Once in ten minutes for a ticket and kind, however many there were, and no more in a day than the codes. */
export async function tellTicket({ db, env, ticket, account, kind = TICKET }) {
  if (!phoneReady(env) || (kind !== TICKET && !env.NOTIFY)) return false;
  const who = 'ticket' + Number(ticket) + (kind === TICKET ? '' : ':' + kind);
  const phone = ((await db.select('app_sign_ins', 'select=sub&listener_id=eq.' + Number(account) + '&way=eq.phone&limit=1').catch(() => [])) || [])[0]?.sub;
  if (!phone || gulf('+' + phone) !== phone || !allowed(env, phone)) return false;
  const since = (minutes) => '&created_at=gt.' + encodeURIComponent(new Date(Date.now() - minutes * 60e3).toISOString());
  const had = async (more, most) => ((await db.select('app_action_marks', 'select=id&kind=eq.ticket-told' + more + '&limit=' + most).catch(() => null)) || { length: most }).length >= most;
  if (await had('&who=eq.' + encodeURIComponent(who) + since(10), 1) || await had(since(1440), Math.max(1, mostOf(env))) || !mostOf(env)) return false;
  await db.insert('app_action_marks', { who, kind: 'ticket-told' }, { returning: false });
  if (env.NOTIFY) {
    // In the language the ticket was written in.
    const wrote = ((await db.select('tickets', 'select=message&id=eq.' + Number(ticket) + '&limit=1').catch(() => [])) || [])[0]?.message || '';
    return Boolean((await ours(env, phone, kind, /[a-z]/i.test(wrote) && !/[\u0600-\u06ff]/.test(wrote) ? 'en' : 'ar', { number: Number(ticket) })).id);
  }
  return Boolean(await send(env, phone, TICKET, String(ticket), String(ticket)));
}

/** Answers null when it isn't one of these. `goOn`: the rest of coming in, once the number is theirs. */
export async function handlePhone({ path, method, db, env, request, body, reply, fail, tooMany, goOn }) {
  // For the phones this isn't shown to everyone on yet.
  if (path === '/api/app/phone/ready' && method === 'GET') return reply({ on: phoneReady(env), key: keyOfPlace(request.cf?.country) });
  if (!/^\/api\/app\/phone\/(code|check|state)$/.test(path) || method !== 'POST') return null;
  const step = path.slice(15);
  if (await tooMany(step === 'state' ? 200 : 40)) return fail('Too many tries. Wait 15 minutes and try again.', 429);
  const data = await body();
  if (step === 'code') return askCode({ db, env, request, data, fail, reply });
  const ticket = String(data.ticket || '').slice(0, 80); const key = await hashOf(ticket);
  if (step === 'state') return reply({ state: ((await db.select('app_phone_codes', 'select=state&ticket_hash=eq.' + key + '&limit=1')) || [])[0]?.state || 'sent' });
  const code = String(data.code || '').replace(/\D/g, '');
  if (code.length !== 6) return fail('That code is wrong.', 401);
  const r = await db.rpc('app_phone_code_try', { p_ticket: key, p_code: await codeHash(ticket, code) });
  if (r?.said === 'wrong') return fail('That code is wrong.', 401);
  if (r?.said === 'spent') return fail('Too many wrong tries. Ask for a new code.', 429);
  if (r?.said !== 'ok') return fail('That code has expired. Ask for a new one.', 410);
  // Only its hash is kept: the phone says the number again, and it has to be that one.
  const phone = gulf(data.phone, data.key);
  if (!phone || await markOf(env, phone) !== r.phone) return fail('That code has expired. Ask for a new one.', 410);
  return goOn(await beginPhone({ db, env, phone, listener: r.listener || null, lang: data.lang }));
}

const same = async (a, b) => (await hashOf('t:' + a)) === (await hashOf('t:' + b));
/** WhatsApp tells how a message went. Only that is read: what people write to the number is never looked at or kept. */
export async function whatsappHook({ request, url, db, env }) {
  const plain = (said, status = 200) => new Response(said, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  if (!KEYS.every((k) => Boolean(val(env, k)))) return plain('', 404);
  if (request.method === 'GET') {
    const word = url.searchParams.get('hub.challenge') || '';
    const right = url.searchParams.get('hub.mode') === 'subscribe' && await same(url.searchParams.get('hub.verify_token') || '', val(env, 'WHATSAPP_VERIFY_TOKEN'));
    return right && /^[\w-]{1,200}$/.test(word) ? plain(word) : plain('', 403);
  }
  if (request.method !== 'POST') return plain('', 405);
  if (Number(request.headers.get('content-length')) > 4e6) return plain('', 413);
  const raw = await request.arrayBuffer();
  const sign = /^sha256=([0-9a-f]{64})$/i.exec(request.headers.get('x-hub-signature-256') || '')?.[1];
  const key = await crypto.subtle.importKey('raw', enc.encode(val(env, 'WHATSAPP_APP_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  if (!sign || !(await crypto.subtle.verify('HMAC', key, Uint8Array.from(sign.match(/../g), (x) => parseInt(x, 16)), raw))) return plain('', 401);
  let told = null; try { told = JSON.parse(new TextDecoder().decode(raw)); } catch { /* nothing to read */ }
  const all = [].concat(told?.entry || []).flatMap((e) => [].concat(e?.changes || [])).filter((c) => c?.field === 'messages' && String(c.value?.metadata?.phone_number_id) === val(env, 'WHATSAPP_PHONE_ID')).flatMap((c) => [].concat(c.value.statuses || []));
  for (const s of all.slice(0, 100)) {
    const state = { delivered: 'delivered', read: 'delivered', failed: 'failed' }[s?.status];
    if (!state || !s.id) continue;
    if (state === 'failed') console.error('whatsapp code not delivered', Number(s.errors?.[0]?.code) || 0);
    // One that arrived stays arrived, whatever order these come in.
    const mark = async () => db.update('app_phone_codes', 'message_hash=eq.' + await hashOf(String(s.id)) + (state === 'failed' ? '&state=eq.sent' : ''), { state });
    if (!(await mark())?.length && state === 'failed') { await new Promise((r) => setTimeout(r, 1200)); await mark(); }
  }
  return plain('ok');
}
