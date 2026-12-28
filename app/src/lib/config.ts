// App switches and tests from LuKa Studio (System health › App switches): asked on launch, when the
// app comes back, and every 10 minutes; the last answer is kept so the app starts with it.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { api, deviceId } from './api';
import { setLiveAllowed } from './live';
import storage from './storage';
import { WAYS, type Way } from './ways';

type Config = { flags: Record<string, boolean>; tests: Record<string, number>; ways: Way[] };
const KEY = 'luka.config';
let config: Config = { flags: {}, tests: {}, ways: [] };
let device = '';
const watchers = new Set<() => void>();
let version = 0;

const same = (ways?: Way[]) => (ways || []).join() === config.ways.join();
function apply(next: Config) {
  config = { flags: next?.flags || {}, tests: next?.tests || {}, ways: same(next?.ways) ? config.ways : WAYS.filter((w) => next?.ways?.includes(w)) };
  version++;
  setLiveAllowed(flag('live'));
  watchers.forEach((w) => w());
}

/** A switch: on unless LuKa Studio turned it off. */
export const flag = (name: string) => config.flags[name] !== false;
export const useFlag = (name: string) => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => flag(name), () => flag(name));

/** Which of the number, Google, Telegram and Discord are open right now. */
export const useWays = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => config.ways, () => config.ways);

/** A test: 'b' for its share of phones (the same phone always gets the same answer), else 'a'. */
export function variant(test: string): 'a' | 'b' {
  const share = Number(config.tests[test]) || 0;
  if (!share || !device) return 'a';
  let h = 2166136261;
  for (const c of device + ':' + test) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100) < share ? 'b' : 'a';
}
export const configVersion = () => version;

async function refresh() {
  try {
    const next = await api<Config>('/api/app/config');
    apply(next);
    storage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  } catch { /* keep the last one */ }
}

let started = false;
export function startConfig() {
  if (started) return;
  started = true;
  deviceId().then((id) => { device = id || ''; }).catch(() => {});
  storage.getItem(KEY).then((saved) => { if (saved) { try { apply(JSON.parse(saved)); } catch { /* broken */ } } }).catch(() => {}).finally(refresh);
  setInterval(() => { if (AppState.currentState === 'active') refresh(); }, 10 * 60e3);
  AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
}
