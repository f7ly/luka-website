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

/** The database, but every new alert also rings the person's Live room (their phones check at once). */
export function ringingAlerts(db, env, ctx) {
  if (!env?.LIVE) return db;
  const insert = db.insert;
  return {
    ...db,
    async insert(table, rows, options) {
      const out = await insert(table, rows, options);
      if (table === 'app_alerts') {
        const to = new Set((Array.isArray(rows) ? rows : [rows]).map((r) => Number(r?.listener_id)).filter(Boolean));
        if (to.size <= 50) for (const id of to) tellLive(env, ctx, id, { t: 'alert' });
      }
      return out;
    },
  };
}
