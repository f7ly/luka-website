// A copy of the rows put aside every six hours, beside the files (away from the database), and left there a week: if the database is
// lost, or something is deleted by mistake, there is one from before. No address opens them. It runs in a room of its own (near-db.js), a file at a time.
import { firstHome, nearOf } from './db-home.js';
import { createSupabase } from './supabase-db.js';

const ROOM = 'luka-private'; const DIR = 'kept/'; const MANY = 2000;
export const EVERY = 6 * 3600e3; const WEEK = 7 * 86400e3;
const through = async (bytes, by) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(by)).arrayBuffer());
export const pack = (value) => through(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('gzip'));
export const unpack = async (bytes) => JSON.parse(new TextDecoder().decode(await through(bytes, new DecompressionStream('gzip'))));

/** The closed room of the files, only under kept/. */
export function shelf(env) {
  const { base, key } = firstHome(env); const headers = { apikey: key, ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}) };
  const go = async (path, o = {}) => { const r = await fetch(base + '/storage/v1/object' + path, { ...o, headers: { ...headers, ...(o.headers || {}) } }); if (!r.ok) { await r.body?.cancel(); throw new Error('kept ' + r.status); } return r; };
  const ours = (name) => { if (!name.startsWith(DIR) || name.includes('..')) throw new Error('not a kept copy'); return name; };
  const json = (body) => ({ body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  return {
    put: async (name, bytes) => { await (await go('/' + ROOM + '/' + ours(name), { method: 'POST', body: bytes, headers: { 'content-type': 'application/octet-stream', 'x-upsert': 'true' } })).arrayBuffer(); },
    get: async (name) => new Uint8Array(await (await go('/' + ROOM + '/' + ours(name))).arrayBuffer()),
    list: async (prefix) => ((await (await go('/list/' + ROOM, { method: 'POST', ...json({ prefix: ours(prefix), limit: 1000, sortBy: { column: 'name', order: 'asc' } }) })).json()) || []).map((f) => f.name),
    drop: async (names) => { if (names.length) await (await go('/' + ROOM, { method: 'DELETE', ...json({ prefixes: names.map(ours) }) })).arrayBuffer(); }
  };
}

/** Which rows go in which file: small tables together, big ones a part at a time. */
export function filesFor(plan) {
  const files = []; let now = [], n = 0;
  for (const t of plan) {
    const rows = Number(t.rows) || 0;
    if (rows > MANY) { for (let from = 0; from < rows; from += MANY) files.push([[t.name, from, MANY]]); continue; }
    if (n + rows > MANY && now.length) { files.push(now); now = []; n = 0; }
    // (A few more than were counted: some may have come since.)
    now.push([t.name, 0, rows + 500]); n += rows;
  }
  if (now.length) files.push(now); return files;
}

/** Whether it's time; true when there's something to do. `box` is the room's own storage. */
export async function keepDue(box, now = Date.now()) {
  const was = await box.get('keep'); if (was?.files && now - was.began < EVERY) return true;
  if (now - ((await box.get('kept')) || 0) < EVERY - 600e3) return false;
  await box.put('keep', { began: now }); return true;
}
/** The next step of it: true while there's more. */
export async function keepOn(env, box, db = createSupabase(env), store = shelf(env)) {
  const job = await box.get('keep'); if (!job) return false;
  if (!job.files) { const files = filesFor((await db.rpc('app_keep_plan')) || []); if (!files.length) throw new Error('nothing to keep'); await box.put('keep', { ...job, dir: DIR + new Date(job.began).toISOString().slice(0, 16).replace(':', '-') + '/', files, at: 0, rows: {} }); return true; }
  if (job.at < job.files.length) {
    const got = await db.rpc('app_keep_rows', { p_pages: job.files[job.at] }); const name = job.dir + String(job.at).padStart(3, '0') + '.gz';
    await store.put(name, await pack(got));
    // Read back: a copy that can't be opened is no copy.
    const back = await unpack(await store.get(name)); if (JSON.stringify(back) !== JSON.stringify(got)) throw new Error('kept copy differs');
    const rows = { ...job.rows }; for (const [t, list] of Object.entries(got)) rows[t] = (rows[t] || 0) + list.length;
    await box.put('keep', { ...job, at: job.at + 1, rows }); return true;
  }
  // Whole: said so last, then what's over a week old goes (never this one).
  await store.put(job.dir + 'whole.gz', await pack({ at: new Date(job.began).toISOString(), files: job.files.length, rows: job.rows }));
  await box.put('kept', job.began); await box.delete('keep');
  for (const day of (await store.list(DIR)).filter((d) => { const t = Date.parse(d.replace(/T(\d\d)-(\d\d)$/, 'T$1:$2:00Z')); return t && t < job.began - WEEK; }).slice(0, 4)) await store.drop((await store.list(DIR + day + '/')).map((f) => DIR + day + '/' + f));
  return false;
}
/** Asked now and then; the room itself knows whether it's time. */
export const keepCopy = (env) => (env.NEAR_DB ? env.NEAR_DB.get(env.NEAR_DB.idFromName('keeper'), { locationHint: nearOf(env).hint }).fetch('https://near/keep', { method: 'POST' }).then(() => {}) : Promise.resolve());
