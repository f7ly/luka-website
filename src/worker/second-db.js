// A second place for the database, tried before anything moves: rows are copied to it a few pages at a time, and the trip to
// each is timed from where a phone's call comes in. The app keeps using the first one. Nothing here runs without the second
// one's key (SUPABASE_PARIS_KEY) and a plan in settings (`second_db`): { pages: [[table, columns, order, offset, size]], at, failed, measure }.
import { firstHome, isMoving, isSecond, secondHome } from './db-home.js';
import { createSupabase } from './supabase-db.js';

export const PAGE = 1000; const EACH = 12;
// Left out of a trial copy: keys, sign-ins and codes. (The move itself takes everything, so nobody is signed out.)
const KEPT = new Set(['app_private', 'app_sessions', 'admin_sessions', 'app_phone_codes', 'app_login_tickets', 'app_signups', 'app_backup_codes', 'app_sign_in_tries', 'app_email_changes', 'app_push_tokens', 'youtube_oauth', 'youtube_oauth_states', 'settings']);
const door = ({ base, key }) => ({ base: base + '/rest/v1/', headers: { apikey: key, ...(String(key).startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}) } });
const first = (env) => door(firstHome(env)); const second = (env) => door(secondHome(env));
// The plan is kept in the first one, also while nothing else may be written there.
const atFirst = (env) => createSupabase({ ...env, DB_HOME: 'first', MEMORY: undefined, TRIP: undefined });
const planOf = async (db) => { try { return JSON.parse((await db.select('settings', 'select=value&key=eq.second_db&limit=1'))?.[0]?.value || 'null'); } catch { return null; } };

/** The next few pages of the plan, each handed over as it comes. */
export async function copyOn(env, db = atFirst(env)) {
  // Never over rows that are in use.
  if (!env.SUPABASE_PARIS_KEY || isSecond(env)) return 0;
  const plan = await planOf(db); if (!Array.isArray(plan?.pages)) return 0;
  const from = Number(plan.at) || 0; const now = plan.pages.slice(from, from + EACH); if (!now.length) return 0;
  const a = first(env), b = second(env); const failed = [...(plan.failed || [])];
  // Side by side: no row waits for another here (the ties between tables are put back once all are in).
  await Promise.all(now.map(async (page) => {
    const [table, columns, order, offset, size = PAGE] = page;
    if (!/^[a-z_]+$/.test(table) || (KEPT.has(table) && !isMoving(env))) return;
    try {
      const got = await fetch(a.base + table + '?select=' + (columns || '*') + (order ? '&order=' + order : '') + '&limit=' + (Number(size) || PAGE) + '&offset=' + (Number(offset) || 0), { headers: a.headers });
      if (!got.ok) throw new Error('read ' + got.status);
      const put = await fetch(b.base + table, { method: 'POST', headers: { ...b.headers, 'content-type': 'application/json', prefer: 'return=minimal,resolution=ignore-duplicates' }, body: await got.arrayBuffer() });
      // (Only the kind of problem is kept: its details may hold what's in the row.)
      if (!put.ok) throw new Error('write ' + put.status + ' ' + String((await put.json().catch(() => null))?.code || ''));
    } catch (e) { failed.push([table, Number(offset) || 0, String(e?.message || e).slice(0, 40)]); }
  }));
  await db.upsert('settings', [{ key: 'second_db', value: JSON.stringify({ ...plan, at: from + now.length, failed: failed.slice(-50) }) }], { onConflict: 'key', returning: false });
  return now.length;
}

// About what a page of the app asks for: three rounds, each waiting for the one before.
const ASKS = [['app_listeners?select=id,name,username,avatar_url&limit=20', 'app_wave_settings?select=*&limit=20'], ['app_messages?select=*&order=created_at.desc&limit=50', 'app_people_follows?select=*&limit=50', 'app_waves?select=*&order=created_at.desc&limit=30'], ['app_wave_likes?select=*&limit=50', 'app_alerts?select=*&order=id.desc&limit=20', 'app_stories?select=*&limit=20']];
/** Asked beside one of the two databases; what it says is thrown away. */
export async function askThere(env, which) {
  const d = which === 'second' ? second(env) : first(env); let ok = true;
  for (const round of ASKS) await Promise.all(round.map(async (q) => { const r = await fetch(d.base + q, { headers: d.headers }); if (!r.ok) ok = false; await r.arrayBuffer(); }));
  return ok;
}
/** Timed from here (where the phone's call came in): there and back, to each of the two. */
export async function timeBoth(env, colo, db = atFirst(env)) {
  if (!env.SUPABASE_PARIS_KEY || !env.NEAR_DB || isSecond(env) || isMoving(env) || (await planOf(db))?.measure !== true) return null;
  const out = {};
  for (const [which, hint] of Math.random() < 0.5 ? [['first', 'oc'], ['second', 'weur']] : [['second', 'weur'], ['first', 'oc']]) {
    const room = env.NEAR_DB.get(env.NEAR_DB.idFromName('time-' + which), { locationHint: hint }); const go = async () => { const r = await room.fetch('https://near/time?which=' + which, { method: 'POST' }); await r.text(); return r.ok; };
    // Once to wake it, then the one that counts.
    if (!(await go().catch(() => false))) continue;
    const began = Date.now(); if (await go().catch(() => false)) out[which] = Date.now() - began;
  }
  await Promise.all(Object.entries(out).map(([which, ms]) => db.rpc('app_metric_add', { p_kind: 'place', p_name: which, p_version: String(colo || ''), p_count: 1, p_total: ms, p_slow: 0, p_errors: 0 }).catch(() => {})));
  return out;
}

let kicked = 0;
/** While it moves, any call of the app keeps the copying going. */
export function keepCopying(env) {
  if (!isMoving(env) || !env.NEAR_DB || Date.now() - kicked < 5000) return null; kicked = Date.now();
  return env.NEAR_DB.get(env.NEAR_DB.idFromName('copier'), { locationHint: 'weur' }).fetch('https://near/copy', { method: 'POST' }).then(() => {}, () => {});
}
