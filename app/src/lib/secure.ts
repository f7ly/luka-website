// Saved sign-ins: the phone's Keychain on iPhone, the browser's storage in the web preview.
import AsyncStorage from './storage';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

const web = Platform.OS === 'web';
// In the browser the server only knows that someone is signed in here (not who): links to a profile then open the app.
const mark = (key: string, on: boolean) => { if (key !== 'luka.session') return; try { document.cookie = `luka_in=${on ? 1 : 0}; path=/; max-age=${on ? 31536000 : 0}; samesite=lax; secure`; } catch { /* no cookies */ } };

// Readable with the screen off too, from the first unlock after the phone starts.
const KEEP = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const MOVED = 'luka.keychain2.';
const moved = new Set<string>();
/** Saved before that was so: saved again, once, while the app is open. */
async function openWhenLocked(key: string, value: string) {
  if (moved.has(key) || AppState.currentState !== 'active') return;
  moved.add(key);
  try {
    if (await AsyncStorage.getItem(MOVED + key)) return;
    await write(key, async () => {
      if (await SecureStore.getItemAsync(key) !== value) return;
      await SecureStore.setItemAsync(key, value, KEEP);
      await AsyncStorage.setItem(MOVED + key, '1');
    });
  } catch { moved.delete(key); }
}
// One write at a time for each key.
const line = new Map<string, Promise<unknown>>();
function write<T>(key: string, job: () => Promise<T>): Promise<T> { const next = (line.get(key) || Promise.resolve()).then(job, job); line.set(key, next.catch(() => {})); return next; }
/** Half a second, or until the app is in front when it isn't. */
const againSoon = () => new Promise<void>((ok) => {
  if (AppState.currentState === 'active') { setTimeout(ok, 500); return; }
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { sub.remove(); setTimeout(ok, 150); } });
});

export async function getItemAsync(key: string, /** False in the background, where there's no waiting for the app to open. */ wait = true): Promise<string | null> {
  if (web) { try { const v = localStorage.getItem(key); mark(key, Boolean(v)); return v; } catch { return null; } }
  // While the phone is locked its Keychain can refuse to answer (an update switching in with the screen off): that isn't
  // "nobody is signed in", so it's asked again once the app is open.
  for (let tries = 0; ; tries += 1) {
    try { const v = await SecureStore.getItemAsync(key); if (v) openWhenLocked(key, v); return v; }
    catch (problem) { if (!wait || tries >= 40) throw problem; await againSoon(); }
  }
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  if (web) { try { localStorage.setItem(key, value); mark(key, true); } catch { /* private mode */ } return; }
  await write(key, () => SecureStore.setItemAsync(key, value, KEEP));
}

export async function deleteItemAsync(key: string): Promise<void> {
  if (web) { try { localStorage.removeItem(key); mark(key, false); } catch { /* ignore */ } return; }
  await write(key, () => SecureStore.deleteItemAsync(key));
}
