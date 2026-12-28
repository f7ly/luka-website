// Notes for the Live rooms (see live.js). Without the LIVE binding (tests, local runs) nothing is sent
// and the app keeps checking on its own as before.
import { forgetNear } from './memory.js';
export function tellLive(env, ctx, accountId, note) {
  const id = Number(accountId);
  if (!env?.LIVE || !id) return Promise.resolve();
  // Told from somewhere else (a clock, LuKa Studio): the phones will look, so what's kept beside the database goes first.
  const job = forgetNear(env).then(() => env.LIVE.get(env.LIVE.idFromName('a' + id))
    .fetch('https://live/push', { method: 'POST', body: JSON.stringify({ ...note, at: Date.now() }) }))
    .catch(() => {});
  if (ctx?.waitUntil) ctx.waitUntil(job);
  return job;
}

/** Every open phone of this account is let go. */
export const shutLive = (env, id) => (env?.LIVE ? env.LIVE.get(env.LIVE.idFromName('a' + Number(id))).fetch('https://live/shut', { method: 'POST' }).then(() => {}, () => {}) : Promise.resolve());

/** New code for the app is out: every account's open phones fetch it now. */
export async function ringUpdate(db, env, tell = tellLive) {
  if (!env?.LIVE && tell === tellLive) return;
  const people = (await db.select('app_listeners', 'select=id&order=id.desc&limit=500').catch(() => [])) || [];
  await Promise.all(people.map((p) => tell(env, null, p.id, { t: 'update' })));
}

/** The songs changed: the phones that have the app open now are told at once (the rest look when they open it). */
export async function ringCatalog(db, env, v) {
  if (!env?.LIVE) return;
  const here = (await db.select('app_presence', 'select=account_id&seen_at=gt.' + encodeURIComponent(new Date(Date.now() - 6 * 60e3).toISOString()) + '&order=seen_at.desc&limit=300').catch(() => [])) || [];
  await Promise.all(here.map((p) => env.LIVE.get(env.LIVE.idFromName('a' + Number(p.account_id))).fetch('https://live/push', { method: 'POST', body: JSON.stringify({ t: 'catalog', v: String(v), at: Date.now() }) }).catch(() => {})));
}

/** The database, but every new alert also rings the person's Live room and carries the alert itself, so the phone says it
 *  without asking first. Every database made here does it (the clocks and LuKa Studio too); with `ctx` the caller doesn't wait. */
export function ringingAlerts(db, env, ctx) {
  if (!env?.LIVE) return db;
  const insert = db.plainInsert || db.insert;
  return {
    ...db,
    plainInsert: insert,
    async insert(table, rows, options) {
      if (table !== 'app_alerts') return insert(table, rows, options);
      const saved = await insert(table, rows, { ...options, returning: true });
      const list = Array.isArray(saved) ? saved : saved ? [saved] : [];
      const asked = (Array.isArray(rows) ? rows : [rows]).filter((r) => Number(r?.listener_id));
      const to = new Set(asked.map((r) => Number(r.listener_id)));
      if (to.size <= 50) {
        const rung = [...to].map((id) => {
          const a = list.filter((r) => Number(r?.listener_id) === id).pop();
          return tellLive(env, ctx, id, { t: 'alert', ...(a?.id ? { alert: { id: Number(a.id), title: a.title, body: a.body, item_id: a.item_id ?? null, ticket_id: a.ticket_id ?? null, link: a.link ?? null, note: a.note ?? null } } : {}) });
        });
        if (!ctx?.waitUntil) await Promise.all(rung);
      }
      return options?.returning === false ? undefined : saved;
    },
  };
}
