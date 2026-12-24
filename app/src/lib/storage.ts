// Where the app keeps its small things (settings, lists, drafts, the catalog copy): MMKV, the fast
// key-value store WeChat made, which reads at once without waiting. Without it (builds made before it
// was added) it's the phone's database (SQLite), and without that the old storage. Same calls as
// AsyncStorage, so every screen uses it unchanged. The first time it runs, what the old storage held
// is copied over, so nothing is lost.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { database, quietly } from './db';

type Backend = { get(k: string): string | null; set(k: string, v: string): void; remove(k: string): void; keys(): string[]; name: string };

function mmkvBackend(): Backend | null {
  if (Platform.OS === 'web') return null;
  try {
    const { createMMKV } = require('react-native-mmkv');
    const m = createMMKV({ id: 'luka' });
    m.getString('luka.probe');
    return { name: 'mmkv', get: (k) => m.getString(k) ?? null, set: (k, v) => m.set(k, v), remove: (k) => { m.remove(k); }, keys: () => m.getAllKeys() };
  } catch { return null; }
}
function sqliteBackend(): Backend | null {
  const d = database();
  if (!d) return null;
  return {
    name: 'sqlite',
    get: (k) => { try { return d.getFirstSync<{ value: string }>('SELECT value FROM kv WHERE key = ?', k)?.value ?? null; } catch { return null; } },
    set: (k, v) => { quietly((x) => x.runSync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', k, v)); },
    remove: (k) => { quietly((x) => x.runSync('DELETE FROM kv WHERE key = ?', k)); },
    keys: () => { try { return d.getAllSync<{ key: string }>('SELECT key FROM kv').map((r) => r.key); } catch { return []; } },
  };
}

let chosen: Backend | null | undefined;
const backend = () => (chosen === undefined ? (chosen = mmkvBackend() || sqliteBackend()) : chosen);
/** Which store is in use (for the errors list and checks). */
export const storageKind = () => backend()?.name || 'asyncstorage';

const MOVED = 'luka.storage.moved';
const ready: Promise<void> = (async () => {
  const b = backend();
  if (!b || b.get(MOVED) === '1') return;
  try {
    const keys = await AsyncStorage.getAllKeys();
    const pairs = await AsyncStorage.multiGet(keys);
    for (const [k, v] of pairs) if (v != null && b.get(k) == null) b.set(k, v);
    b.set(MOVED, '1');
  } catch { /* tried again next launch */ }
})();

/** Read at once, without waiting (null if not there, or on the old storage). */
export function readNow(key: string): string | null {
  // (In a browser the old storage is the page's own, which reads at once too.)
  if (Platform.OS === 'web') { try { return typeof localStorage === 'undefined' ? null : localStorage.getItem(key); } catch { return null; } }
  const b = backend(); return b && b.get(MOVED) === '1' ? b.get(key) : null;
}

const Storage = {
  async getItem(key: string): Promise<string | null> { await ready; const b = backend(); return b ? b.get(key) : AsyncStorage.getItem(key); },
  async setItem(key: string, value: string): Promise<void> { const b = backend(); if (b) b.set(key, String(value)); else await AsyncStorage.setItem(key, value); },
  async removeItem(key: string): Promise<void> { const b = backend(); if (b) b.remove(key); else await AsyncStorage.removeItem(key); },
  async multiGet(keys: readonly string[]): Promise<[string, string | null][]> { await ready; const b = backend(); return b ? keys.map((k) => [k, b.get(k)]) : (AsyncStorage.multiGet(keys) as any); },
  async multiSet(pairs: [string, string][]): Promise<void> { const b = backend(); if (b) { for (const [k, v] of pairs) b.set(k, v); } else await AsyncStorage.multiSet(pairs); },
  async multiRemove(keys: readonly string[]): Promise<void> { const b = backend(); if (b) { for (const k of keys) b.remove(k); } else await AsyncStorage.multiRemove(keys); },
  async getAllKeys(): Promise<readonly string[]> { await ready; const b = backend(); return b ? b.keys() : AsyncStorage.getAllKeys(); },
};
export default Storage;
