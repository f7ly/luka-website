// The app's own switches go with the account, also when they were changed with no connection and another account was used since.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

// Just enough of React to run a part that draws nothing.
function hooks() {
  let slots = []; let at = 0; let after = [];
  const slot = (first) => { const i = at++; if (!(i in slots)) slots[i] = first(); return slots[i]; };
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  return {
    useRef: (v) => slot(() => ({ current: v })),
    useState: (v) => { const s = slot(() => ({ v })); return [s.v, (n) => { s.v = n; }]; },
    useCallback: (f, d) => { const s = slot(() => ({})); if (!same(s.d, d)) { s.d = d; s.f = f; } return s.f; },
    useEffect: (f, d) => { const s = slot(() => ({})); if (!same(s.d, d)) { s.d = d; after.push(() => { s.off?.(); s.off = f(); }); } },
    draw(C) { at = 0; after = []; C(); after.forEach((f) => f()); },
  };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('switches changed with no connection are still that account’s after another was in', async () => {
  const kv = new Map(); const server = { 1: { flags: { autoplay: true } }, 2: { flags: { autoplay: true } } }; let offline = false; const h = hooks();
  const on = { flags: { autoplay: true }, bigger: 1, lang: 'ar', fade: 0, quiet: null, id: 1 };
  globalThis.__prefs = {
    react: h, AppState: { addEventListener: () => ({ remove() {} }) },
    useAccount: () => ({ ready: true, listener: { id: on.id }, token: 't' + on.id }), usePlayer: () => ({ crossfade: on.fade, setCrossfade: (n) => { on.fade = n; } }),
    useSettings: () => ({ flags: on.flags, bigger: on.bigger, lang: on.lang, ready: true, putFlags: (f) => { on.flags = { ...on.flags, ...f }; }, setBigger: (n) => { on.bigger = n; }, setLang: () => {} }),
    onQuiet: () => () => {}, quietHours: async () => on.quiet, setQuietHours: async (q) => { on.quiet = q; },
    Storage: { setItem: async (k, v) => { kv.set(k, v); }, removeItem: async (k) => { kv.delete(k); } }, readNow: (k) => kv.get(k) ?? null,
    api: async (_p, o) => { if (offline) throw new Error('offline'); const who = o.token.slice(1); if (o.method === 'PATCH') { server[who] = structuredClone(o.body.app_prefs); return {}; } return { settings: { app_prefs: structuredClone(server[who]) } }; },
  };
  const src = stripTypeScriptTypes(readFileSync(new URL('../app/src/lib/prefsSync.tsx', import.meta.url), 'utf8')).replace(/^import .*$/gm, '');
  const { PrefsSync } = await import('data:text/javascript,' + encodeURIComponent('const { react: { useCallback, useEffect, useRef, useState }, AppState, useAccount, api, onQuiet, quietHours, setQuietHours, usePlayer, useSettings, Storage, readNow } = globalThis.__prefs;\n' + src));
  const run = async (ms = 60) => { for (let i = 0; i < ms / 20; i++) { h.draw(PrefsSync); await wait(20); } };
  await run();
  offline = true; on.flags = { autoplay: false }; await run(700); assert.equal(server[1].flags.autoplay, true);
  offline = false; on.id = 2; await run(); assert.equal(on.flags.autoplay, true, 'the second account has its own');
  on.id = 1; await run(700);
  assert.equal(on.flags.autoplay, false, 'the first one’s change is on again'); assert.equal(server[1].flags.autoplay, false, 'and the server has it'); assert.equal(server[2].flags.autoplay, true);
  assert.equal([...kv.keys()].some((k) => k.includes('unsent')), false);
});

test('what was heard is written down for the account that heard it', () => {
  const p = readFileSync(new URL('../app/src/lib/player.tsx', import.meta.url), 'utf8');
  assert.match(p, /onAir\.current = \{ acc: owner\.current \|\| 0,/); assert.equal((p.match(/noteListen\(was\.acc,/g) || []).length, 2); assert.doesNotMatch(p, /noteListen\(owner\.current/);
});
