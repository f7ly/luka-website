// Saved sign-ins: the phone's Keychain on iPhone, the browser's storage in the web preview.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const web = Platform.OS === 'web';

export async function getItemAsync(key: string): Promise<string | null> {
  if (web) { try { return localStorage.getItem(key); } catch { return null; } }
  return SecureStore.getItemAsync(key);
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  if (web) { try { localStorage.setItem(key, value); } catch { /* private mode */ } return; }
  await SecureStore.setItemAsync(key, value);
}

export async function deleteItemAsync(key: string): Promise<void> {
  if (web) { try { localStorage.removeItem(key); } catch { /* ignore */ } return; }
  await SecureStore.deleteItemAsync(key);
}
