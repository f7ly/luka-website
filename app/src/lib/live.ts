// Live: while the app is on screen it keeps one WebSocket open to the account's room on the server.
// Messages, "Seen", typing and new alerts arrive the moment they happen, instead of the app asking
// every few seconds. When the connection drops it comes back by itself (waiting a little longer each
// time); in the background it is closed, and the app's own checks carry on as before.
import { AppState, Platform } from 'react-native';
import { API_BASE } from './api';
import type { Alert } from './notifications';

export type LiveNote = { t: 'message' | 'seen' | 'read' | 'typing' | 'alert' | 'ticket' | 'group' | 'group-typing' | 'story' | /** New code for the app is out. */ 'update' | /** The songs changed. */ 'catalog' | /** Something of yours changed: look again. */ 'fresh'; what?: 'stories' | 'waves'; id?: number; name?: string; group?: number; from?: number; to?: number; by?: number; with?: number; at?: number; v?: string; /** The alert itself: said without asking for it. */ alert?: Alert; /** A message of plain words, shown in its open chat at once. */ said?: { id: number; body: string; at: string } };

const listeners = new Set<(note: LiveNote) => void>();
const watchers = new Set<() => void>();
let socket: WebSocket | null = null;
let token: string | null = null;
let connected = false;
let silent: ReturnType<typeof setTimeout> | null = null;
let tries = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let foreground = AppState.currentState === 'active';
// LuKa Studio can pause live connections for everyone (App switches); the app then checks as before.
let allowed = true;

/** Called with each note from the server; returns a function that stops listening. */
export function onLive(listener: (note: LiveNote) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
/** Whether the live connection is open right now (screens check less often while it is). */
export const liveOn = () => connected;
export const subscribeLive = (watcher: () => void) => { watchers.add(watcher); return () => { watchers.delete(watcher); }; };

function setConnected(next: boolean) {
  if (connected === next) return;
  connected = next;
  watchers.forEach((w) => w());
}

function stop() {
  if (silent) clearTimeout(silent);
  silent = null;
  if (retryTimer) clearTimeout(retryTimer);
  if (pingTimer) clearInterval(pingTimer);
  retryTimer = null;
  pingTimer = null;
  const old = socket;
  socket = null;
  setConnected(false);
  try { old?.close(); } catch { /* closed */ }
}

function later() {
  if (retryTimer) clearTimeout(retryTimer);
  if (!token || !foreground) return;
  const wait = Math.min(30000, 1000 * 2 ** tries) + Math.random() * 500;
  tries = Math.min(tries + 1, 6);
  retryTimer = setTimeout(open, wait);
}

function open() {
  if (Platform.OS === 'web' || !token || !foreground || !allowed || socket) return;
  const url = API_BASE.replace(/^http/, 'ws') + '/api/app/live';
  let ws: WebSocket;
  try {
    ws = new (WebSocket as any)(url, null, { headers: { authorization: 'Bearer ' + token } });
  } catch {
    later();
    return;
  }
  socket = ws;
  ws.onopen = () => {
    if (socket !== ws) return;
    tries = 0;
    setConnected(true);
    // A small ping now and then keeps phone networks from dropping a quiet connection.
    if (pingTimer) clearInterval(pingTimer);
    // Nothing back within 8 seconds: the line is dead (the phone moved between Wi‑Fi and mobile data), so a new one is opened.
    pingTimer = setInterval(() => {
      try { ws.send('ping'); } catch { /* closing */ }
      if (silent) clearTimeout(silent);
      silent = setTimeout(() => { if (socket !== ws) return; stop(); tries = 0; open(); }, 8000);
    }, 25000);
  };
  ws.onmessage = (event) => {
    if (socket === ws && silent) { clearTimeout(silent); silent = null; }
    const data = String(event.data || '');
    if (!data || data === 'pong') return;
    let note: LiveNote;
    try { note = JSON.parse(data); } catch { return; }
    if (!note?.t) return;
    listeners.forEach((listener) => { try { listener(note); } catch { /* one screen's problem stays there */ } });
  };
  ws.onclose = (event) => {
    if (socket !== ws) return;
    socket = null;
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = null;
    setConnected(false);
    // 4000: a newer phone of the account took this place; it stays closed.
    if (event?.code !== 4000) later();
  };
  ws.onerror = () => { /* onclose follows */ };
}

/** Whether live connections are allowed (App switches). */
export function setLiveAllowed(on: boolean) {
  if (on === allowed) return;
  allowed = on;
  if (on) { tries = 0; open(); } else stop();
}

/** The signed-in account (null when signed out): opens, swaps or closes the connection. */
export function setLiveToken(next: string | null) {
  if (next === token) return;
  token = next;
  stop();
  tries = 0;
  open();
}

if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    const now = state === 'active';
    if (now === foreground) return;
    foreground = now;
    if (now) { tries = 0; open(); } else stop();
  });
}
