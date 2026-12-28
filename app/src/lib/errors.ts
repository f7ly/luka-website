// Errors on the phone reach LuKa by themselves: a crash, a screen that failed to draw, or a promise
// that failed with nobody catching it. They wait on the phone (so a crash isn't lost) and go to the
// server a few seconds later, with the screen they happened on and the app version. LuKa Studio
// lists them under System health. Each kind is sent once per launch.
import AsyncStorage from './storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { api } from './api';

type Caught = { message: string; stack?: string; place?: string; fatal?: boolean; /** A page that didn't draw. */ screen?: boolean; version?: string; platform?: string };
const QUEUE = 'luka.errors.queue';
let place = '';
let queue: Caught[] = [];
const seen = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let installed = false;

/** The screen on show (set from the app's layout), so each error says where it happened. */
export const setPlace = (p: string) => { place = p; };

function version() {
  let v = String(Constants.expoConfig?.version || '');
  try { const U = require('expo-updates'); if (U.updateId) v += ' · ' + String(U.updateId).slice(0, 8); } catch { /* none */ }
  return v;
}

async function persist() { try { await AsyncStorage.setItem(QUEUE, JSON.stringify(queue.slice(-20))); } catch { /* full */ } }

async function flush() {
  timer = null;
  if (!queue.length) return;
  const sending = queue.slice(0, 10);
  try {
    await api('/api/app/errors', { method: 'POST', body: { errors: sending } });
    queue = queue.slice(sending.length);
    await persist();
    if (queue.length) schedule(1000);
  } catch { schedule(60000); }
}
function schedule(ms: number) { if (!timer) timer = setTimeout(flush, ms); }

/** The keys inside addresses (upload links and the like) never leave the phone. */
export const clean = (s: string) => s.replace(/([?&](?:token|apikey|api_key|key|signature|sig|x-amz-[a-z-]+)=)[^\s&"',;)}\]]+/gi, '$1…').replace(/eyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]*)?/g, '…');

/** Keeps an error to send. Returns once it is safely on the phone. */
export function reportError(error: any, extra: { place?: string; fatal?: boolean; screen?: boolean } = {}) {
  const message = clean(String(error?.message || error || 'Unknown error')).slice(0, 500);
  const key = message + '|' + (extra.place || place);
  if (seen.has(key)) return Promise.resolve();
  seen.add(key);
  queue.push({ message, stack: error?.stack ? clean(String(error.stack)).slice(0, 4000) : undefined, place: extra.place || place, fatal: extra.fatal, screen: extra.screen, version: version(), platform: Platform.OS });
  if (queue.length > 20) queue = queue.slice(-20);
  schedule(4000);
  return persist();
}

/** Starts catching: errors nobody caught, and promises that failed unhandled. */
export function installErrorReporting() {
  if (installed || Platform.OS === 'web') return;
  installed = true;
  // What a crash left behind last time goes now.
  AsyncStorage.getItem(QUEUE).then((v) => { const old = JSON.parse(v || '[]'); if (Array.isArray(old) && old.length) { queue = [...old, ...queue].slice(-20); schedule(3000); } }).catch(() => {});
  const g: any = globalThis as any;
  const handler = g.ErrorUtils?.getGlobalHandler?.();
  g.ErrorUtils?.setGlobalHandler?.((error: any, isFatal?: boolean) => {
    // Kept on the phone first, then the app's own handling (a fatal one closes the app).
    reportError(error, { fatal: Boolean(isFatal) }).finally(() => { try { handler?.(error, isFatal); } catch { /* nothing more to do */ } });
  });
  try {
    g.HermesInternal?.enablePromiseRejectionTracker?.({
      allRejections: true,
      onUnhandled: (_id: number, rejection: any) => {
        // Not bugs: the server saying no (4xx) or the phone being offline.
        const status = Number(rejection?.status) || 0;
        if ((status >= 400 && status < 500) || /network request failed|no internet|ما فيه نت|aborted|timed? ?out/i.test(String(rejection?.message || rejection))) return;
        reportError(rejection, { place: (place || '') + ' (promise)' });
      },
    });
  } catch { /* not on Hermes */ }
}
