// Saved sign-ins: the phone's Keychain on iPhone, the browser's storage in the web preview.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const web = Platform.OS === 'web';
// In the browser the server only knows that someone is signed in here (not who): links to a profile then open the app.
const mark = (key: string, on: boolean) => { if (key !== 'luka.session') return; try { document.cookie = `luka_in=${on ? 1 : 0}; path=/; max-age=${on ? 31536000 : 0}; samesite=lax; secure`; } catch { /* no cookies */ } };

export async function getItemAsync(key: string): Promise<string | null> {
  if (web) { try { const v = localStorage.getItem(key); mark(key, Boolean(v)); return v; } catch { return null; } }
  return SecureStore.getItemAsync(key);
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  if (web) { try { localStorage.setItem(key, value); mark(key, true); } catch { /* private mode */ } return; }
  await SecureStore.setItemAsync(key, value);
}

export async function deleteItemAsync(key: string): Promise<void> {
  if (web) { try { localStorage.removeItem(key); mark(key, false); } catch { /* ignore */ } return; }
  await SecureStore.deleteItemAsync(key);
}
