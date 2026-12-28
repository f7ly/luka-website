// Google, Telegram and Discord: Safari opens (they don't allow it inside an app), and the way back brings a pass that works
// only with the ticket kept here.
import { Linking, Platform } from 'react-native';
import { api } from './api';
import * as SecureStore from './secure';
import storage from './storage';

export type Way = 'google' | 'telegram' | 'discord' | 'phone';
/** In the order they're shown. */
export const WAYS: Way[] = ['phone', 'google', 'telegram', 'discord'];
/** The ones that open in the browser; a phone number has its own page (app/phone.tsx). */
export type Outside = Exclude<Way, 'phone'>;
export const isOutside = (w: Way): w is Outside => w !== 'phone';
export const WAY: Record<Outside, { name: string; logo: number }> = {
  google: { name: 'Google', logo: require('../../assets/way-google.png') },
  telegram: { name: 'Telegram', logo: require('../../assets/way-telegram.png') },
  discord: { name: 'Discord', logo: require('../../assets/way-discord.png') },
};
export type Try = { way: Outside; ticket: string; /** Connecting it from Settings, not coming in with it. */ link?: boolean; /** Saying it's really them, for a change that asks. */ prove?: boolean };

const KEY = 'luka.way';
/** Coming in with it, or (`link`) connecting it to the open account. */
export async function askWay(way: Outside, lang: string, link?: { token: string; proof: { password?: string; code?: string } }) {
  const { url, ticket } = await api<{ url: string; ticket: string }>(link ? '/api/app/me/ways/' + way : '/api/app/ways/' + way, { method: 'POST', token: link?.token, body: { ...link?.proof, web: Platform.OS === 'web', lang } });
  await SecureStore.setItemAsync(KEY, JSON.stringify({ way, ticket, ...(link ? { link: true } : {}) }));
  if (Platform.OS === 'web') window.location.assign(url); else await Linking.openURL(url);
}
/** Going there and back only to say it's really them: nothing is connected and nobody is signed out. */
export async function proveWay(way: Outside, lang: string, token: string) {
  const { url, ticket } = await api<{ url: string; ticket: string }>('/api/app/me/ways/' + way + '/prove', { method: 'POST', token, body: { web: Platform.OS === 'web', lang } });
  await SecureStore.setItemAsync(KEY, JSON.stringify({ way, ticket, link: true, prove: true }));
  if (Platform.OS === 'web') window.location.assign(url); else await Linking.openURL(url);
}
/** The sheet that asked hears how it went ('' = it's them); false when none is waiting any more. */
let waiting: ((said: string) => void) | null = null;
export const awaitProof = (fn: (said: string) => void) => { waiting = fn; return () => { if (waiting === fn) waiting = null; }; };
export const tellProof = (said: string) => { waiting?.(said); return Boolean(waiting); };
/** The try on its way, once: whatever comes of it, it isn't used again. */
export async function takeTry(): Promise<Try | null> {
  const kept = await SecureStore.getItemAsync(KEY).catch(() => null);
  await SecureStore.deleteItemAsync(KEY).catch(() => {});
  try { return kept ? JSON.parse(kept) : null; } catch { return null; }
}

/** What's still asked before they're in: a code for the email, the 2-step code, or the rest of a new account. */
export type Asks = { way?: Way; needCode?: boolean; needEmail?: boolean; needMore?: boolean; connected?: Way; proved?: Way; locked?: boolean; ticket?: string; login?: string; sentTo?: string; digits?: number; /** The 2-step code: where it went, and where else it can go. */ by?: string; can?: string[]; /** Nothing sent yet: they pick where. */ choose?: boolean; to?: { phone: string; email: string }; name?: string; picture?: string; username?: string };
/** The number's option before it's shown to everyone: kept on this phone once luka://welcome?phone=1 was opened. */
const EARLY = 'luka.phoneWay';
export async function phoneEarly(set?: string): Promise<boolean> {
  if (set) await (set === '1' ? storage.setItem(EARLY, '1') : storage.removeItem(EARLY)).catch(() => {});
  if ((await storage.getItem(EARLY).catch(() => null)) !== '1') return false;
  return phoneReady().then((r) => r.on).catch(() => false);
}
/** Whether codes can be sent, and the key of the country they're in: asked before the number's page, so it opens on theirs. */
let place = '';
export const placeKey = () => place;
export const phoneReady = () => api<{ on: boolean; key: string }>('/api/app/phone/ready').then((r) => { place = r.key || place; return { on: r.on === true, key: place }; });
let joining: { ticket: string; asks: Asks } | null = null;
/** Handed from the way back to the pages that ask for the rest. */
export const setJoining = (x: typeof joining) => { joining = x; };
export const joiningNow = () => joining;
