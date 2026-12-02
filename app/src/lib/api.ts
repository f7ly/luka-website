// Talks to the same server as lukahere.com. The app never holds database keys.
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as SecureStore from './secure';

// In the Studio preview the app runs on the website itself, so it asks the same address.
const configured: string = (Constants.expoConfig?.extra as any)?.apiBase || 'https://lukahere.com';
export const API_BASE: string = Platform.OS === 'web' && typeof window !== 'undefined' && /lukahere\.com$/.test(window.location.hostname) ? window.location.origin : configured;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

// This phone's own random id, kept in the Keychain (it stays after reinstalling). The server keeps
// only its hash, to list the accounts used here on "Who's listening?".
let device: Promise<string> | null = null;
export function deviceId(): Promise<string> {
  device ||= (async () => {
    const saved = await SecureStore.getItemAsync('luka.device').catch(() => null);
    if (saved) return saved;
    const bytes = new Uint8Array(24);
    const c = (globalThis as any).crypto;
    if (c?.getRandomValues) c.getRandomValues(bytes); else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    await SecureStore.setItemAsync('luka.device', id).catch(() => {});
    return id;
  })();
  return device;
}

export async function api<T = any>(path: string, { method = 'GET', body, token }: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const response = await fetch(API_BASE + path, {
    method,
    headers: {
      accept: 'application/json',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      'x-luka-device': await deviceId().catch(() => ''),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) throw new ApiError(data?.error || `Request failed (${response.status})`, response.status);
  return data as T;
}

/** Links saved on the server can be site-relative (/media/...). */
export function absolute(url?: string | null) {
  if (!url) return '';
  try { return new URL(url, API_BASE).href; } catch { return ''; }
}
