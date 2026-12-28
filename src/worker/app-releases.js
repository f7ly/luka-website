// Which update a phone gets. A new one reaches the owners' phones first, and everybody an hour later by itself; it stays with
// the owners when they stop it or when it breaks on one of their phones. One taken back is skipped for good: what comes before
// it is handed out as a new one, so the phones that already have it move to that.
import { ownersOf } from './labels.js';
import { systemNote } from './system-notes.js';

export const HOLD = 3600e3;
const get = async (env, url, path) => { const r = await env.ASSETS?.fetch(new Request(new URL('/app-updates/' + path + '.json', url.origin).toString())).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };

/** The updates kept on the site, the newest first: { id, createdAt, load }. */
export async function keptUpdates(env, url, runtime) {
  const [current, previous, more] = await Promise.all([get(env, url, runtime + '/manifest'), get(env, url, runtime + '/previous'), get(env, url, runtime + '/history')]);
  const list = []; const put = (id, createdAt, load) => { if (id && !list.some((x) => x.id === id)) list.push({ id, createdAt, load }); };
  if (current) put(current.id, current.createdAt, async () => current);
  if (previous) put(previous.id, previous.createdAt, async () => previous);
  for (const x of Array.isArray(more) ? more : []) put(x.id, x.createdAt, () => get(env, url, runtime + '/' + String(x.id).replace(/[^\w-]/g, '')));
  return list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
const takenBack = (rollout, runtime) => [rollout.rollback?.[runtime], ...(rollout.bad?.[runtime] || [])].filter(Boolean);
const gateOf = (rollout, runtime) => rollout.gates?.[runtime] || {};
/** 'first' (the owners' phones only, for now), 'stopped' (theirs until it's let out) or 'all'. */
export function stageOf(rollout, runtime, update, now = Date.now()) {
  const gate = gateOf(rollout, runtime);
  if (gate.open === update.id) return 'all';
  if ((gate.stopped || []).includes(update.id)) return 'stopped';
  return now - Date.parse(update.createdAt) < HOLD ? 'first' : 'all';
}
/** The one for this phone. `share`: whether it's among the share of phones the newest one goes to. */
export async function updateFor(list, rollout, runtime, { early, share = () => true, now = Date.now() }) {
  const back = takenBack(rollout, runtime); let instead = null; let last = null;
  const as = async (u) => { const m = await u.load(); return m && (instead ? { ...m, id: instead.id, createdAt: instead.at } : m); };
  for (const u of list) {
    const gone = back.find((b) => b.of === u.id); if (gone) { instead ||= gone; continue; }
    last = u;
    if (!early && (stageOf(rollout, runtime, u, now) !== 'all' || (u === list[0] && list.length > 1 && !share()))) continue;
    const m = await as(u); if (m) return m;
  }
  return last ? as(last) : null;
}
/** Let out to everyone now, stopped at the owners' phones, taken back, or that undone. */
export function release(rollout, runtime, current, what) {
  const gate = gateOf(rollout, runtime); const stopped = (gate.stopped || []).filter((x) => x !== current.id);
  const next = what === 'open' ? { open: current.id, stopped } : what === 'stop' ? { open: gate.open === current.id ? null : gate.open, stopped: [current.id, ...stopped].slice(0, 20) } : gate;
  const out = { ...rollout, gates: { ...(rollout.gates || {}), [runtime]: next } };
  if (what === 'back') {
    const was = rollout.rollback?.[runtime];
    if (was && was.of !== current.id) out.bad = { ...(rollout.bad || {}), [runtime]: [was, ...(rollout.bad?.[runtime] || [])].slice(0, 20) };
    out.rollback = { ...(rollout.rollback || {}), [runtime]: { of: current.id, id: crypto.randomUUID(), at: new Date().toISOString() } };
  }
  if (what === 'undo' && rollout.rollback) { out.rollback = { ...rollout.rollback }; delete out.rollback[runtime]; }
  return out;
}
/** Something broke on a phone: when it's an owner's and on the newest update while it's only with them, it goes no further, and they're told. */
export async function stopIfBroken({ db, env, url, account, errors, read, save }) {
  const mark = errors.filter((e) => e && (e.fatal || e.screen)).map((e) => String(e.version || '').split(' · ')[1]).find((x) => /^[0-9a-f]{8}$/.test(x || ''));
  if (!mark || !account) return false;
  const owners = await ownersOf(db); if (!owners.includes(Number(account))) return false;
  const runtime = '6'; const [current] = await keptUpdates(env, url, runtime); if (!current || !current.id.startsWith(mark)) return false;
  const rollout = await read(db); if (stageOf(rollout, runtime, current) !== 'first') return false;
  await save(db, release(rollout, runtime, current, 'stop'));
  for (const owner of owners) await systemNote(db, owner, 'text', { title: 'LuKa Studio', body: 'The new update broke on your phone, so it stays with you and goes to nobody else — LuKa Studio › System health' });
  return true;
}
