// LuKa Studio › WhatsApp, for the owner: which numbers the key can send from, how each one is doing at Meta, and the steps Meta
// has no button for (registering a number, asking for its delivery reports, trying a code). The key never leaves here, and a
// PIN is passed on and forgotten.
import { ownersOf } from './labels.js';
import { systemNote } from './system-notes.js';
import { CODE, GRAPH, TICKET, gulf, keepLast, phoneOpen, sendFrom, sixDigits, val } from './phone.js';

const isId = (v) => /^\d{5,25}$/.test(String(v || ''));
const NUMBER = 'display_phone_number,verified_name,code_verification_status,quality_rating,status,name_status,platform_type';

/** What went wrong, in a word the page has a sentence for. */
const WHY = {
  key: [190, 102, 463, 467, 401], allowed: [3, 10, 200, 294, 299, 131005, 403], id: [100, 33, 803, 404], list: [131030], pay: [131042, 131044],
  template: [132001, 132000, 132005, 132007, 132012, 132015, 132016, 132018], register: [133010, 131045], pin: [133005], pinWait: [133008, 133009],
  verify: [133006], many: [133016, 4, 80007, 130429, 131048, 131056, 429], gone: [133015], reach: [131026, 131049, 130472], stopped: [368, 131031, 130497], same: [131021], busy: [1, 2, 131000, 131016, 133000, 133004, 0, 500, 502, 503],
};
export const whyOf = (no) => Object.keys(WHY).find((k) => WHY[k].includes(Number(no))) || 'other';

async function meta(env, at, { method = 'GET', body } = {}) {
  try {
    const answer = await fetch(GRAPH + at, { method, signal: AbortSignal.timeout(10000), headers: { authorization: 'Bearer ' + val(env, 'WHATSAPP_TOKEN'), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const told = await answer.json().catch(() => null);
    if (answer.ok && !told?.error) return { data: told || {} };
    const no = Number(told?.error?.code) || answer.status;
    console.error('whatsapp page', method, no);
    // Meta's own words for people, when it has some.
    return { no, why: whyOf(no), said: String(told?.error?.error_user_msg || '').split(val(env, 'WHATSAPP_TOKEN')).join('').slice(0, 240) };
  } catch { return { no: 0, why: 'busy' }; }
}

/** The accounts written down in WHATSAPP_ACCOUNTS: Meta doesn't always tell which ones a key was given. */
const written = (env) => val(env, 'WHATSAPP_ACCOUNTS').split(/[\s,;]+/).filter(isId);

/** The key as Meta sees it: whether it still works, until when, and the WhatsApp accounts it was given. */
async function keyState(env) {
  if (!val(env, 'WHATSAPP_TOKEN')) return { set: false, ok: false, accounts: [] };
  const r = await meta(env, 'debug_token?' + new URLSearchParams({ input_token: val(env, 'WHATSAPP_TOKEN') }));
  if (r.why) return { set: true, ok: false, no: r.no, why: r.why, accounts: [] };
  const d = r.data.data || {}; const scopes = d.scopes || [];
  return {
    set: true, ok: d.is_valid === true, ...(d.is_valid === true ? {} : { no: Number(d.error?.code) || 190, why: 'key' }),
    until: Number(d.expires_at) > 0 ? new Date(Number(d.expires_at) * 1000).toISOString() : '',
    missing: ['whatsapp_business_messaging', 'whatsapp_business_management'].filter((x) => !scopes.includes(x)),
    accounts: [...new Set((d.granular_scopes || []).filter((x) => /^whatsapp_business/.test(x.scope)).flatMap((x) => x.target_ids || []).map(String))].filter(isId).slice(0, 6),
  };
}

async function accountOf(env, id) {
  const [about, numbers, templates, apps] = await Promise.all([meta(env, id + '?fields=name'), meta(env, id + '/phone_numbers?limit=20&fields=' + NUMBER), meta(env, id + '/message_templates?limit=100&fields=name,status,language'), meta(env, id + '/subscribed_apps')]);
  const state = (name) => (templates.data?.data || []).find((t) => t.name === name && t.language === 'ar')?.status || '';
  return {
    id, name: String(about.data?.name || ''), ...(numbers.why ? { no: numbers.no, why: numbers.why } : {}),
    // null: it couldn't be read.
    reports: apps.why ? null : (apps.data?.data || []).length > 0, templates: templates.why ? null : { [CODE]: state(CODE), [TICKET]: state(TICKET) },
    numbers: (numbers.data?.data || []).filter((n) => isId(n.id)).map((n) => ({ id: String(n.id), phone: String(n.display_phone_number || ''), name: String(n.verified_name || ''), status: String(n.status || ''), nameStatus: String(n.name_status || ''), quality: String(n.quality_rating || ''), verified: n.code_verification_status === 'VERIFIED', cloud: n.platform_type === 'CLOUD_API', using: String(n.id) === val(env, 'WHATSAPP_PHONE_ID') })),
  };
}

/** The code's message, as Meta writes it. The ticket's one is copied from another account of ours that has it. */
const CODE_MESSAGE = { category: 'AUTHENTICATION', components: [{ type: 'BODY', add_security_recommendation: true }, { type: 'FOOTER', code_expiration_minutes: 5 }, { type: 'BUTTONS', buttons: [{ type: 'OTP', otp_type: 'COPY_CODE' }] }] };
async function addMessage(env, id, name) {
  let made = name === CODE ? CODE_MESSAGE : null;
  if (!made) for (const from of written(env).filter((x) => x !== id)) {
    const r = await meta(env, from + '/message_templates?' + new URLSearchParams({ name, fields: 'name,language,category,components' }));
    const t = (r.data?.data || []).find((x) => x.name === name && x.language === 'ar');
    if (t) { made = { category: t.category, components: t.components }; break; }
  }
  if (!made) return { no: 0, why: 'noCopy' };
  return meta(env, id + '/message_templates', { method: 'POST', body: { name, language: 'ar', ...made } });
}

export async function handleWhatsApp({ request, env, json, db }) {
  if (request.method === 'GET') {
    const typed = new URL(request.url).searchParams.get('account'); const key = await keyState(env);
    const ids = [...new Set([...(isId(typed) ? [typed] : []), ...written(env), ...key.accounts])].slice(0, 6);
    const { accounts: _, ...shown } = key;
    const accounts = key.ok ? await Promise.all(ids.map((id) => accountOf(env, id))) : [];
    if (db) await keepLast(db, 'state', { key: shown, accounts: accounts.map((a) => ({ ...a, numbers: a.numbers.map(({ phone: _p, ...n }) => n) })) });
    return json({ key: shown, open: phoneOpen(env), accounts });
  }
  if (request.method !== 'POST') return json({ error: 'Not found' }, 404);
  const data = await request.json().catch(() => ({})); const id = String(data.id || '');
  if (!isId(id)) return json({ ok: false, no: 100, why: 'id' });
  const done = (r) => json(r.why ? { ok: false, no: r.no, why: r.why, ...(r.said ? { said: r.said } : {}) } : { ok: true });
  if (data.do === 'register') {
    if (!/^\d{6}$/.test(String(data.pin || ''))) return json({ ok: false, no: 0, why: 'sixDigits' });
    return done(await meta(env, id + '/register', { method: 'POST', body: { messaging_product: 'whatsapp', pin: String(data.pin) } }));
  }
  if (data.do === 'reports') return done(await meta(env, id + '/subscribed_apps', { method: 'POST' }));
  if (data.do === 'template' && [CODE, TICKET].includes(data.name)) return done(await addMessage(env, id, data.name));
  if (data.do === 'try') {
    const phone = gulf(data.phone); if (!phone) return json({ ok: false, no: 0, why: 'phone' });
    const code = sixDigits(); const r = await sendFrom(env, id, phone, CODE, code, code);
    if (db) await keepLast(db, 'tried', { from: id, ok: Boolean(r.id), no: r.no, said: r.said });
    return done(r.id ? {} : { no: r.no, why: whyOf(r.no) });
  }
  return json({ error: 'Not found' }, 404);
}

/** Looks whether the code's message is ready on the number that sends, and tells the owner once: ready, or refused. */
export async function watchReady(env, db) {
  if (!written(env).length || !val(env, 'WHATSAPP_TOKEN') || phoneOpen(env)) return null;
  const kept = await db.select('settings', 'select=value&key=eq.app_whatsapp_told&limit=1'); let was = ''; try { was = JSON.parse(kept?.[0]?.value || '{}').said || ''; } catch { /* nothing told yet */ }
  if (was === 'APPROVED') return null;
  const ours = (await Promise.all(written(env).map((id) => accountOf(env, id)))).find((a) => a.numbers.some((n) => n.using));
  const now = ours?.templates?.[CODE] || '';
  if (!['APPROVED', 'REJECTED'].includes(now) || now === was) return now || null;
  await db.upsert('settings', [{ key: 'app_whatsapp_told', value: JSON.stringify({ at: new Date().toISOString(), said: now }) }], { onConflict: 'key', returning: false });
  for (const owner of await ownersOf(db)) await systemNote(db, owner, 'text', { title: 'LuKaWaves', body: now === 'APPROVED' ? 'الدخول برقم الجوال جاهز ✅ جرّب رقمك الحين.' : 'رسالة كود الدخول انرفضت. افتح صفحة واتساب في لوحة التحكم.' });
  return now;
}
