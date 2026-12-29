// App switches (LuKa Studio › System health): parts of the app that can be paused for everyone at
// once, without an update — for an incident or a wave of spam — and small tests (part of the phones
// see one version of something). Kept in settings.app_config.
export const SWITCHES = ['live', 'wavesPosting', 'messages', 'signups'];
const KEY = 'app_config';
let memo = { at: 0, value: null };

/** The saved words as switches and tests. */
function read(value) {
  let saved = {}; try { saved = JSON.parse(value || '{}') || {}; } catch { /* as if nothing was set */ }
  const flags = Object.fromEntries(SWITCHES.map((k) => [k, saved.flags?.[k] !== false]));
  const tests = Object.fromEntries(Object.entries(saved.tests || {}).filter(([k, v]) => /^[a-zA-Z0-9_-]{1,40}$/.test(k) && Number.isFinite(Number(v))).map(([k, v]) => [k, Math.max(0, Math.min(100, Number(v)))]));
  return { flags, tests };
}
export async function readConfig(db) {
  if (memo.value && Date.now() - memo.at < 60e3) return memo.value;
  memo = { at: Date.now(), value: read(((await db.select('settings', 'select=value&key=eq.' + KEY + '&limit=1').catch(() => [])) || [])[0]?.value) };
  return memo.value;
}

export async function saveConfig(db, next) {
  // From what's saved now, not what was read a minute ago: another machine may have changed the other switch since. Unread, nothing is saved.
  const row = ((await db.select('settings', 'select=value&key=eq.' + KEY + '&limit=1')) || [])[0];
  const now = read(row?.value);
  const flags = { ...now.flags };
  for (const k of SWITCHES) if (typeof next.flags?.[k] === 'boolean') flags[k] = next.flags[k];
  const tests = { ...now.tests };
  for (const [k, v] of Object.entries(next.tests || {})) {
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(k)) continue;
    if (v === null) delete tests[k]; else if (Number.isFinite(Number(v))) tests[k] = Math.max(0, Math.min(100, Number(v)));
  }
  await db.upsert('settings', [{ key: KEY, value: JSON.stringify({ flags, tests }) }], { onConflict: 'key', returning: false });
  memo = { at: Date.now(), value: { flags, tests } };
  return memo.value;
}

/** Tests start each case from nothing. */
export const forgetConfig = () => { memo = { at: 0, value: null }; };
/** Whether a switch is on (on unless turned off). */
export const switchOn = async (db, name) => (await readConfig(db)).flags[name] !== false;
