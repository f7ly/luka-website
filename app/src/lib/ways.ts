// Google, Telegram and Discord: Safari opens (they don't allow it inside an app), and the way back brings a pass that works
// only with the ticket kept here.
import { Linking, Platform } from 'react-native';
import { api } from './api';
import * as SecureStore from './secure';

export type Way = 'google' | 'telegram' | 'discord';
/** In the order they're shown. */
export const WAYS: Way[] = ['google', 'telegram', 'discord'];
export const WAY: Record<Way, { name: string; logo: number }> = {
  google: { name: 'Google', logo: require('../../assets/way-google.png') },
  telegram: { name: 'Telegram', logo: require('../../assets/way-telegram.png') },
  discord: { name: 'Discord', logo: require('../../assets/way-discord.png') },
};
export type Try = { way: Way; ticket: string; /** Connecting it from Settings, not coming in with it. */ link?: boolean };

const KEY = 'luka.way';
/** Coming in with it, or (`link`) connecting it to the open account. */
export async function askWay(way: Way, lang: string, link?: { token: string; proof: { password?: string; code?: string } }) {
  const { url, ticket } = await api<{ url: string; ticket: string }>(link ? '/api/app/me/ways/' + way : '/api/app/ways/' + way, { method: 'POST', token: link?.token, body: { ...link?.proof, web: Platform.OS === 'web', lang } });
  await SecureStore.setItemAsync(KEY, JSON.stringify({ way, ticket, ...(link ? { link: true } : {}) }));
  if (Platform.OS === 'web') window.location.assign(url); else await Linking.openURL(url);
}
/** The try on its way, once: whatever comes of it, it isn't used again. */
export async function takeTry(): Promise<Try | null> {
  const kept = await SecureStore.getItemAsync(KEY).catch(() => null);
  await SecureStore.deleteItemAsync(KEY).catch(() => {});
  try { return kept ? JSON.parse(kept) : null; } catch { return null; }
}

/** What's still asked before they're in: a code for the email, the 2-step code, or the rest of a new account. */
export type Asks = { needCode?: boolean; needEmail?: boolean; needMore?: boolean; connected?: Way; locked?: boolean; ticket?: string; login?: string; sentTo?: string; digits?: number; name?: string; picture?: string; username?: string };
let joining: { ticket: string; asks: Asks } | null = null;
/** Handed from the way back to the pages that ask for the rest. */
export const setJoining = (x: typeof joining) => { joining = x; };
export const joiningNow = () => joining;
