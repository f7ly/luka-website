// LuKa Studio › WhatsApp, for the owner: how the alerts number is doing, what it sent, the words it sends, and the people who
// came in with a number. The sending itself is the luka-notify Worker's (NOTIFY). No whole number and no code is ever answered.
import { gulf, phoneOpen, shownPhone, sixDigits } from './phone.js';

async function people(db) {
  const rows = (await db.select('app_sign_ins', 'select=sub,listener_id,created_at&way=eq.phone&order=created_at.desc&limit=100').catch(() => [])) || [];
  const ids = [...new Set(rows.map((r) => Number(r.listener_id)).filter(Boolean))];
  const who = ids.length ? (await db.select('app_listeners', 'select=id,name,username&id=in.(' + ids.join(',') + ')').catch(() => [])) || [] : [];
  return rows.map((r) => { const p = who.find((x) => Number(x.id) === Number(r.listener_id)); return { name: String(p?.name || ''), username: String(p?.username || ''), phone: shownPhone(r.sub), at: r.created_at }; });
}
/** The codes of the last day, and how each ended. */
async function codes(db) {
  const rows = (await db.select('app_phone_codes', 'select=state,used,tries&created_at=gt.' + encodeURIComponent(new Date(Date.now() - 864e5).toISOString()) + '&limit=1000').catch(() => [])) || [];
  const failed = rows.filter((r) => r.state === 'failed').length; const right = rows.filter((r) => r.state !== 'failed' && r.used && r.tries > 0).length;
  return { asked: rows.length, right, failed };
}

export async function handleWhatsApp({ request, env, json, db }) {
  if (!env.NOTIFY) return json({ error: 'The sender isn’t connected.' }, 503);
  try {
    if (request.method === 'GET') { const [d, who, day] = await Promise.all([env.NOTIFY.look(), people(db), codes(db)]); return json({ ...d, everyone: phoneOpen(env), people: who, codes: day }); }
    if (request.method !== 'POST') return json({ error: 'Not found' }, 404);
    const data = await request.json().catch(() => ({})); const done = (r) => json(r?.no ? { ok: false, why: String(r.no) } : { ok: true, ...(r?.code ? { code: String(r.code) } : {}) });
    if (data.do === 'words') return done(await env.NOTIFY.setWords(String(data.kind || ''), String(data.lang || ''), String(data.text ?? '')));
    if (data.do === 'link') return done(await env.NOTIFY.relink());
    if (data.do === 'try') {
      const phone = gulf(data.phone); if (!phone) return done({ no: 'phone' });
      const r = await env.NOTIFY.send({ to: phone, kind: 'code', lang: data.lang === 'en' ? 'en' : 'ar', values: { code: sixDigits() } }); return done(r?.id ? {} : { no: r?.no || 'line' });
    }
    return json({ error: 'Not found' }, 404);
  } catch (e) { console.error('whatsapp page', String(e?.name || 'failed')); return json({ error: 'The sender didn’t answer. Try again in a little while.' }, 502); }
}
