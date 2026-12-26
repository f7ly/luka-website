// Signing in with Telegram: the browser opens, and the way back brings a pass that works only with the ticket kept here.
import { Linking, Platform } from 'react-native';
import { api } from './api';
import * as SecureStore from './secure';

const KEY = 'luka.telegram';
export async function askTelegram(lang: string) {
  const { url, ticket } = await api<{ url: string; ticket: string }>('/api/app/telegram/start', { method: 'POST', body: { web: Platform.OS === 'web', lang } });
  await SecureStore.setItemAsync(KEY, ticket);
  if (Platform.OS === 'web') window.location.assign(url); else await Linking.openURL(url);
}
/** The ticket, once: whatever comes of it, it isn't used again. */
export async function takeTicket() {
  const ticket = await SecureStore.getItemAsync(KEY).catch(() => null);
  await SecureStore.deleteItemAsync(KEY).catch(() => {});
  return ticket || '';
}
