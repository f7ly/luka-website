// Notifications made by the app itself: it reads LuKa's list of alerts (new frequencies, messages
// from LuKa Studio) and shows the new ones on the phone. No push service or Apple key needed.
// It checks when the app opens, every minute while it is open or playing, and in the background
// when iPhone lets it (BackgroundTask, usually a few times a day).
import AsyncStorage from './storage';
import * as BackgroundTask from 'expo-background-task';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { alertKind, type AlertKind } from './alertKind';
import { api } from './api';
import { shownLang, translate } from './i18n';
import { saidOutside } from './systemNotes';
import { sayMessage } from './messageBanner';
import { liveOn, onLive } from './live';
import * as SecureStore from './secure';

const LAST = 'luka.alerts.last';
const TASK = 'luka-check-alerts';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export type Alert = { id: number; title: string; body: string; item_id: number | null; ticket_id?: number | null; link?: string | null; /** From LuKaWaves itself: its kind and details, said in the app's language. */ note?: { kind: string; data: Record<string, any> } | null };
export { alertKind, type AlertKind };
const FLAG_OF: Partial<Record<AlertKind, string>> = { messages: 'alertMessages', likes: 'alertLikes', comments: 'alertComments', mentions: 'alertMentions', followers: 'alertFollowers', releases: 'releaseAlerts', stories: 'alertStories', groups: 'alertGroups' };
// "Pause all", like Instagram: nothing shows on the phone until then (Activity still fills).
const PAUSE = 'luka.alertsPausedUntil';
export async function pausedUntil() { return Number(await AsyncStorage.getItem(PAUSE).catch(() => null)) || 0; }
export async function pauseAlerts(hours: number) { await AsyncStorage.setItem(PAUSE, String(hours > 0 ? Date.now() + hours * 36e5 : 0)).catch(() => {}); }
// Quiet hours: every day between these two hours nothing shows on the phone (it's all in Activity after).
const QUIET = 'luka.quietHours';
export type Quiet = { from: number; to: number };
export async function quietHours(): Promise<Quiet | null> { try { const q = JSON.parse((await AsyncStorage.getItem(QUIET)) || 'null'); return q && Number.isInteger(q.from) && Number.isInteger(q.to) && q.from !== q.to ? q : null; } catch { return null; } }
export async function setQuietHours(q: Quiet | null) { await (q ? AsyncStorage.setItem(QUIET, JSON.stringify(q)) : AsyncStorage.removeItem(QUIET)).catch(() => {}); hears.forEach((f) => f()); }
const hears = new Set<() => void>();
/** Told when the quiet hours change. */
export const onQuiet = (f: () => void) => { hears.add(f); return () => { hears.delete(f); }; };
export const isQuiet = (q: Quiet | null, hour = new Date().getHours()) => Boolean(q && (q.from < q.to ? hour >= q.from && hour < q.to : hour >= q.from || hour < q.to));
async function shownKinds() {
  let flags: Record<string, boolean> = {};
  try { flags = JSON.parse((await AsyncStorage.getItem('luka.flags')) || '{}'); } catch { flags = {}; }
  const paused = (await pausedUntil()) > Date.now() || isQuiet(await quietHours());
  return (kind: AlertKind) => {
    // Sign-ins on another phone and replies from support always come, even paused.
    if (kind === 'security' || kind === 'support') return true;
    if (paused) return false;
    const key = FLAG_OF[kind];
    return key ? (key in flags ? flags[key] !== false : key !== 'alertGroups' || flags.alertMessages !== false) : true;
  };
}

// The ticket conversation open on screen right now: its replies already show there, no banner needed.
let openTicket = 0;
export const setOpenTicket = (id: number) => { openTicket = id; };
// Same for a chat: its new messages show in it, no banner on top.
let openLink = '';
export const setOpenLink = (link: string) => { openLink = link; };

// Said already (it came with the live note): the list doesn't say it again.
const told = new Set<number>();
const claim = (a: Alert) => { if (told.has(Number(a.id))) return false; told.add(Number(a.id)); return true; };
let checking: Promise<number> | null = null;
/** Shows alerts newer than the last one seen. The first check only remembers where the list is. */
export function checkAlerts(): Promise<number> {
  checking ||= (async () => {
    try {
      const saved = await AsyncStorage.getItem(LAST);
      if (saved === null) {
        const { last } = await api<{ last: number }>('/api/app/alerts');
        await AsyncStorage.setItem(LAST, String(last || 0));
        return 0;
      }
      // Signed in: the listener's own alerts come too (LuKa replied to their support ticket).
      const token = await SecureStore.getItemAsync('luka.session', AppState.currentState === 'active');
      const { last, alerts: all } = await api<{ last: number; alerts: Alert[] }>(`/api/app/alerts?after=${Number(saved) || 0}`, { token });
      await AsyncStorage.setItem(LAST, String(last || saved));
      return await say(all.filter(claim), token);
    } catch {
      return 0;
    } finally {
      checking = null;
    }
  })();
  return checking;
}

/** Says these on the phone. */
async function say(all: Alert[], token: string | null): Promise<number> {
  if (!all.length) return 0;
  // Each kind follows its switch in Settings › Notifications (and Pause all); the ticket or chat
  // already open on screen gets no banner.
  for (const a of all) if (a.note) { const s = saidOutside(a.note); a.title = s.title; a.body = s.body; }
  const shows = await shownKinds();
  let alerts = all.filter((a) => shows(alertKind(a)) && (a.ticket_id ? Number(a.ticket_id) !== openTicket : !a.link || a.link !== openLink));
  // The app is on screen: a message is said by our own banner (the newest one; the rest are in Inbox).
  if (AppState.currentState === 'active') {
    const messages = alerts.filter((a) => ['messages', 'groups'].includes(alertKind(a)) && !a.title.startsWith('🔥'));
    if (messages.length && (await sayMessage(messages[messages.length - 1], token))) alerts = alerts.filter((a) => !messages.includes(a));
  }
  if (!alerts.length) return 0;
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return 0;
  // Many at once (a batch of new songs): the latest few, then one line for the rest.
  const shown = alerts.slice(-3);
  for (const alert of shown) {
    await Notifications.scheduleNotificationAsync({
      content: { title: alert.title || 'LuKaWaves', body: alert.body, sound: 'default', data: alert.ticket_id ? { ticketId: alert.ticket_id } : alert.link ? { link: alert.link } : alert.item_id ? { itemId: alert.item_id } : {} },
      trigger: null,
    });
  }
  if (alerts.length > shown.length) {
    await Notifications.scheduleNotificationAsync({
      content: { title: 'LuKaWaves', body: translate((await AsyncStorage.getItem('luka.lang')) === 'ar' ? 'ar' : shownLang(), 'moreAlerts', { n: alerts.length - shown.length }), sound: undefined, data: {} },
      trigger: null,
    });
  }
  return alerts.length;
}

/** One that came with the live note: said now, then the list is read (it remembers where it got to). */
async function sayNow(a: Alert) {
  if (claim(a)) { try { await say([a], await SecureStore.getItemAsync('luka.session', AppState.currentState === 'active')); } catch { /* it's in Activity */ } }
  checkAlerts();
}

// The background check iPhone runs from time to time, even with the app closed.
TaskManager.defineTask(TASK, async () => {
  try {
    await checkAlerts();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Asks for permission once, then keeps checking: on open, every 5 seconds, and in the background. */
export function startAlerts() {
  if (Platform.OS === 'web') return () => {};
  (async () => {
    if (Device.isDevice) {
      let { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted' && status !== 'denied') status = (await Notifications.requestPermissionsAsync()).status;
    }
    await checkAlerts();
    try {
      const registered = await TaskManager.isTaskRegisteredAsync(TASK);
      if (!registered) await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 15 });
    } catch { /* background checks unavailable: the app still checks while open */ }
  })().catch(() => {});
  // At once when the server rings (live); otherwise every 5 seconds while the app is open or playing
  // in the background (every 30 while the live connection is up, just in case), and each time it comes back.
  let timer: ReturnType<typeof setTimeout>;
  const tick = () => { checkAlerts(); timer = setTimeout(tick, liveOn() ? 30000 : 5000); };
  timer = setTimeout(tick, 5000);
  const off = onLive((note) => { if (note.t !== 'alert') return; if (note.alert?.id) sayNow(note.alert); else checkAlerts(); });
  const sub = AppState.addEventListener('change', (state) => { if (state === 'active') checkAlerts(); });
  return () => { clearTimeout(timer); off(); sub.remove(); };
}

/** The old push sign-up is no longer needed; kept so older code keeps working. */
export async function registerForAlerts(_token: string | null) { /* alerts come from the app itself now */ }

export function onAlertOpened(handler: (itemId: number) => void, onTicket?: (ticketId: number) => void, onLink?: (link: string) => void) {
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = response.notification.request.content.data as any;
    const ticketId = Number(data?.ticketId);
    if (ticketId && onTicket) { onTicket(ticketId); return; }
    if (typeof data?.link === 'string' && data.link.startsWith('/') && onLink) { onLink(data.link); return; }
    const itemId = Number(data?.itemId);
    if (itemId) handler(itemId);
  });
  return () => subscription.remove();
}

/** Asks to show alerts, when that was never answered. */
export async function askAlerts() { if (Platform.OS !== 'web' && (await Notifications.getPermissionsAsync()).status === 'undetermined') await Notifications.requestPermissionsAsync(); }

/** A song you asked to be reminded of, said by the phone itself at that time. False when alerts aren't allowed. */
export async function remindSong(id: number, title: string, body: string, when: Date) {
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return false;
  await Notifications.scheduleNotificationAsync({ identifier: 'song-' + id, content: { title, body, sound: 'default', data: { link: '/track/' + id } }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when } as any });
  return true;
}
