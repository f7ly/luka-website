// The app's own server: app.lukahere.com (part of the LuKa project, separate from the website).
// The app never holds database keys.
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from './secure';

const extra = (Constants.expoConfig?.extra as any) || {};
const configured: string = extra.apiBase || 'https://app.lukahere.com';
// Used only if the app's address can't be reached (so the app never stops working).
const FALLBACK = 'https://lukahere.com';
// Song files and pictures come straight from storage, not through any website.
const MEDIA_BASE: string = extra.mediaBase || 'https://zqahlelnmxknwunixknl.supabase.co/storage/v1/object/public/luka-media/';
const preview = Platform.OS === 'web' && typeof window !== 'undefined' && /lukahere\.com$/.test(window.location.hostname);
// In the Studio preview the app runs on the website itself, so it asks the same address.
export let API_BASE: string = preview ? window.location.origin : configured;

// Checked once at launch: the app's own address answers, or the fallback is used.
const reachable = preview || configured === FALLBACK ? Promise.resolve() : (async () => {
  try {
    const answer = await Promise.race([
      fetch(configured + '/api/app/ping', { headers: { accept: 'application/json' } }),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), 3500)),
    ]);
    if (!(answer as Response).ok) throw new Error('down');
  } catch {
    API_BASE = FALLBACK;
  }
})();
/** Resolves once the app knows which address to use. */
export const apiReady = () => reachable;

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

// What each GET last answered (per account), so a page opened again shows at once while it
// refreshes behind. Two screens asking the same thing at the same moment share one request.
const answers = new Map<string, unknown>();
const flying = new Map<string, Promise<unknown>>();
const keyOf = (path: string, token?: string | null) => (token ? token.slice(-12) : '-') + ' ' + path;
/** The last answer for this GET, or undefined (nothing is fetched). */
export function peek<T = any>(path: string, token?: string | null): T | undefined { return answers.get(keyOf(path, token)) as T | undefined; }

// Kept on the phone too, so after a restart profiles, messages, settings and Waves show at once
// (then refresh). Only screens' own data; at most the 80 latest answers.
const KEEP = /^\/api\/app\/(w\/(profile|settings|activity|sounds|feed|manage|close-friends)|s\/(inbox|messages)|me\b|people\/)/;
const STORE = 'luka.answers.v1';
let order: string[] = [];
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const remember = (key: string, path: string, data: unknown) => {
  if (!KEEP.test(path)) return;
  order = [key, ...order.filter((k) => k !== key)].slice(0, 80);
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const out: Record<string, unknown> = {};
    for (const k of order) if (answers.has(k)) out[k] = answers.get(k);
    AsyncStorage.setItem(STORE, JSON.stringify({ order, out })).catch(() => {});
  }, 1500);
};
/** Reads the kept answers back at launch (before the first screen asks). */
export const answersReady: Promise<void> = AsyncStorage.getItem(STORE).then((raw) => {
  if (!raw) return;
  const saved = JSON.parse(raw) as { order: string[]; out: Record<string, unknown> };
  for (const k of saved.order || []) if (!answers.has(k) && saved.out?.[k] !== undefined) answers.set(k, saved.out[k]);
  order = (saved.order || []).slice(0, 80);
}).catch(() => {});

async function send<T>(base: string, path: string, method: string, body: unknown, token?: string | null): Promise<T> {
  const response = await fetch(base + path, {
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

export async function api<T = any>(path: string, { method = 'GET', body, token }: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const key = keyOf(path, token);
  if (method === 'GET' && flying.has(key)) return flying.get(key) as Promise<T>;
  const run = (async () => {
    // No waiting for the launch check: ask the app's address straight away, and only if it can't be
    // reached at all, wait for the check and ask the fallback.
    try {
      return await send<T>(API_BASE, path, method, body, token);
    } catch (problem) {
      if (problem instanceof ApiError || preview) throw problem;
      await reachable;
      if (API_BASE === configured) throw problem;
      return send<T>(API_BASE, path, method, body, token);
    }
  })();
  if (method !== 'GET') return run;
  flying.set(key, run);
  try {
    const data = await run;
    answers.set(key, data);
    remember(key, path, data);
    return data;
  } finally {
    flying.delete(key);
  }
}

/** Start fetching a page's data as a finger touches its link, so it is ready when it opens. */
export function warm(path: string, token?: string | null) { if (!peek(path, token)) api(path, { token }).catch(() => {}); }

/** Links saved on the server can be site-relative (/media/...). */
export function absolute(url?: string | null) {
  if (!url) return '';
  // Songs come through LuKa's own address: Cloudflare keeps each one at the edge near the listener
  // (the storage server itself is in Sydney, far from the Gulf), so a song starts at once.
  if (url.startsWith('/media/audio/') && !preview) return API_BASE + url;
  if (url.startsWith('/media/') && !preview) return MEDIA_BASE + url.slice('/media/'.length);
  try { return new URL(url, API_BASE).href; } catch { return ''; }
}
