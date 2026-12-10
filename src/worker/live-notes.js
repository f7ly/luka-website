// Notes for the Live rooms (see live.js). Without the LIVE binding (tests, local runs) nothing is sent
// and the app keeps checking on its own as before.
export function tellLive(env, ctx, accountId, note) {
  const id = Number(accountId);
  if (!env?.LIVE || !id) return Promise.resolve();
  const job = env.LIVE.get(env.LIVE.idFromName('a' + id))
    .fetch('https://live/push', { method: 'POST', body: JSON.stringify({ ...note, at: Date.now() }) })
    .catch(() => {});
  if (ctx?.waitUntil) ctx.waitUntil(job);
  return job;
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
