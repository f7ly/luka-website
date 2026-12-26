// Speed measured on the phone, the way big apps watch theirs: how long the app takes to open, how long
// each kind of request takes (and how often it's slow or fails), and each session (for the crash-free
// rate). Summed up on the phone and sent once a minute; LuKa Studio shows it under System health.
import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';

type Sum = { kind: 'launch' | 'api' | 'session' | 'screen'; name: string; count: number; total: number; slow: number; errors: number };
const sums = new Map<string, Sum>();
const started = Date.now();
let launched = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function add(kind: Sum['kind'], name: string, ms: number, failed = false, slowAt = 1000) {
  const key = kind + ' ' + name;
  const s = sums.get(key) || { kind, name, count: 0, total: 0, slow: 0, errors: 0 };
  s.count += 1; s.total += Math.max(0, Math.round(ms)); if (ms >= slowAt) s.slow += 1; if (failed) s.errors += 1;
  sums.set(key, s);
  if (!timer) timer = setTimeout(send, 60000);
}

// When the app was last left: a request that was on its way then waited for the phone, not for us.
let leftAt = 0;

/** A request finished: its route (ids become :id), how long it took, and whether it failed. */
export function timeRequest(method: string, path: string, ms: number, failed: boolean) {
  if (Platform.OS === 'web' || path.startsWith('/api/app/metrics') || path.startsWith('/api/app/errors')) return;
  if (leftAt >= Date.now() - ms || AppState.currentState === 'background') return;
  add('api', method + ' ' + path.split('?')[0].replace(/\/\d+/g, '/:id'), ms, failed);
}

/** The first screen with content is on show: how long since the app's code started. */
/** The opening is over: what's measured is only the wait after it. */
let openedAt = started;
let over = false; let up = false;
export function openingOver() { if (over) return; over = true; openedAt = Date.now(); if (up) markLaunched(); }
export function markLaunched() {
  // There already, under the opening: no wait at all.
  up = true;
  if (!over || launched || Platform.OS === 'web') return;
  launched = true;
  add('launch', 'first screen', Date.now() - openedAt, false, 700);
  add('session', 'open', 0);
}

async function send() {
  timer = null;
  if (!sums.size) return;
  const items = [...sums.values()];
  sums.clear();
  try {
    const { api } = require('./api');
    await api('/api/app/metrics', { method: 'POST', body: { version: String(Constants.expoConfig?.version || ''), items } });
  } catch {
    // Kept for the next try (without growing forever).
    for (const it of items.slice(0, 60)) { const key = it.kind + ' ' + it.name; const s = sums.get(key); if (s) { s.count += it.count; s.total += it.total; s.slow += it.slow; s.errors += it.errors; } else sums.set(key, it); }
  }
}

// Coming back to the app counts as a new session; leaving it sends what was measured.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'background') leftAt = Date.now();
    if (state === 'background') { if (timer) { clearTimeout(timer); timer = null; } send(); }
    else if (state === 'active' && launched) add('session', 'open', 0);
  });
}
