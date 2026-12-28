// Over-the-air updates, applied by themselves: no closing and opening the app. New code is looked
// for when the app opens, when you come back to it, and every minute while it's open. Once it's
// downloaded it waits: the app never changes its code while it's on screen (that stops everything for seconds). It switches
// a moment after you've left the app, unless a song is playing, something is going up or half made, and comes back exactly
// where you were. If you never leave it, the new code is simply there the next time the app is opened.
// The server also says so over the live connection the moment there is new code. In the browser the
// page reads itself again when it's out of sight or nothing is playing.
import * as Updates from 'expo-updates';
import { AppState, Keyboard, Platform } from 'react-native';
import { onLive } from './live';
import { baseOf, HOME, TABS, type Before } from './start';
import Storage, { readNow } from './storage';

let checking = false;
let waiting = false;
let opened = false;
let switching = false;
let keyboard = false;
let retry: ReturnType<typeof setTimeout> | null = null;
const SKIP_OPENING = 'luka.skipOpeningOnce';
const BACK_TO = 'luka.update.backTo';
const COVER = 'luka.update.cover';
const before = new Set<() => Promise<unknown> | unknown>();
let route: { path: string; params: Record<string, string> } = { path: HOME, params: {} };
/** The tab last on screen: what's under the page you're on. */
let base = HOME;
// Screens where you're in the middle of making something: the switch waits until you leave them.
const MAKING = /^\/(story|wave-create|wave-post|wave-camera|wave-gallery|wave-more|wave-edit-profile|edit-profile|studio|chat|ticket|new-message|support|account)/;
// Pages that only show what was handed to them: there's nothing on them after the switch.
const FLEETING = /^\/story(-create)?$/;
// Chats keep what you were writing, so away from the app they don't hold it.
const KEPT = /^\/chat/;

/** Something to do just before switching (the player keeps its song and second). */
export function onBeforeRestart(f: () => Promise<unknown> | unknown) { before.add(f); return () => { before.delete(f); }; }
/** The screen you're on, so the app comes back to it after switching. */
export function noteRoute(path: string, params: Record<string, string | string[] | undefined>) {
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(params || {})) if (typeof v === 'string' && k !== 'screen' && k !== 'params') flat[k] = v;
  route = { path, params: flat };
  if (TABS.includes(path)) base = path;
}
/** The page on screen. */
export const routeNow = () => route.path;

const holds = new Set<() => boolean>();
/** While this says so, the switch waits (music playing with the app in the background). */
export function holdUpdatesWhile(f: () => boolean) { holds.add(f); return () => { holds.delete(f); }; }

function busyNow() {
  const here = AppState.currentState === 'active';
  if ((keyboard && here) || (MAKING.test(route.path) && (here || !KEPT.test(route.path)))) return true;
  for (const f of holds) { try { if (f()) return true; } catch { /* ignore */ } }
  try { if (require('./stories').anyStoryUp()) return true; } catch { /* not loaded */ }
  try { if (require('./waveUpload').anyUploading()) return true; } catch { /* not loaded */ }
  return false;
}

let behind = '#000000';
/** The app's own background, for the moment before the picture is up. */
export const setUpdateBack = (color: string) => { behind = color; };
/** What's there while the code changes: the app's own background (the phone's own way is a white flash). */
const covered = () => ({ reloadScreenOptions: { backgroundColor: behind, fade: true, spinner: { enabled: false } } });
/** Where you were in Waves: which page of its bar, which tab, and the wave on screen. */
function wavesNow() {
  try {
    const nav = require('./wavesNav'); const { feedAt, feedKept } = require('./waves'); const tab = nav.wavesTabNow();
    return { place: nav.placeNow(), tab, wave: feedKept[tab]?.[feedAt[tab] || 0]?.id || 0 };
  } catch { return undefined; }
}

async function switchNow() {
  if (switching) return;
  switching = true;
  try {
    try { require('./waves').keepOrder(false); } catch { /* not loaded */ }
    for (const f of before) { try { await f(); } catch { /* best effort */ } }
    await Storage.setItem(SKIP_OPENING, '1');
    await Storage.setItem(BACK_TO, JSON.stringify({ ...route, base, waves: wavesNow() }));
    // Back in the app meanwhile: another time.
    if (!away()) throw new Error('on screen');
    await Updates.reloadAsync(covered());
  } catch {
    switching = false;
    Storage.removeItem(SKIP_OPENING).catch(() => {});
    Storage.removeItem(BACK_TO).catch(() => {});
    if (away() && !retry) retry = setTimeout(() => { retry = null; applyWhenQuiet(); }, 15000);
  }
}

/** Out of the app altogether (not the phone's own panels pulled over it, or the app switcher). */
const away = () => AppState.currentState === 'background';
/** A look at something else for a second is no time to switch. */
const LEFT = 800;
/** Switch to the downloaded code, only while nobody is looking. */
function applyWhenQuiet(due = 0) {
  if (retry) { clearTimeout(retry); retry = null; }
  if (!waiting || !opened || switching || !away()) return;
  const wait = (ms: number) => { const at = Date.now() + ms; retry = setTimeout(() => { retry = null; applyWhenQuiet(at); }, ms); };
  // The phone stops an app that's away: a clock that goes off late means you're just coming back.
  if (!due || Date.now() - due > 1500) { wait(LEFT); return; }
  if (!busyNow()) { switchNow(); return; }
  wait(4000);
}

async function fetchIfNew() {
  if (checking || waiting || Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
  checking = true;
  try {
    const found = await Updates.checkForUpdateAsync();
    if (found.isAvailable) {
      const got = await Updates.fetchUpdateAsync();
      if (got.isNew) { waiting = true; applyWhenQuiet(); }
    }
  } catch {
    // Offline or the server is busy: try again next time.
  } finally {
    checking = false;
  }
}

// ---- In the browser ----
const entryOf = (html: string) => html.match(/_expo\/static\/js\/web\/entry-[\w-]+\.js/)?.[0] || '';
const TRIED = 'luka.update.tried';
function watchPage() {
  const mine = entryOf(Array.from(document.scripts).map((s) => s.src).join(' '));
  if (!mine) return () => {};
  let fresh = false; let asking = false;
  const typing = () => { const el = document.activeElement as any; return Boolean(el && (/^(INPUT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable)); };
  const playing = () => Array.from(document.querySelectorAll<HTMLMediaElement>('video, audio')).some((m) => !m.paused && (!document.hidden || !m.muted));
  const go = () => {
    if (!fresh || switching || playing() || typing() || busyNow()) return;
    switching = true;
    Promise.all([...before].map(async (f) => { try { await f(); } catch { /* best effort */ } }))
      .then(() => Storage.setItem(SKIP_OPENING, '1')).catch(() => {}).then(() => location.reload());
  };
  const ask = async () => {
    if (fresh) { go(); return; }
    if (asking || document.hidden) return;
    asking = true;
    try {
      const r = await fetch('/', { cache: 'no-store' });
      const now = r.ok ? entryOf(await r.text()) : '';
      // Once for each new code, in case the browser hands back the old page.
      if (now && now !== mine && sessionStorage.getItem(TRIED) !== now) { fresh = true; sessionStorage.setItem(TRIED, now); go(); }
    } catch { /* offline: next time */ } finally { asking = false; }
  };
  const first = setTimeout(ask, 5000);
  const every = setInterval(ask, 60000);
  const quiet = setInterval(go, 4000);
  const seen = () => { if (document.hidden) go(); else ask(); };
  document.addEventListener('visibilitychange', seen);
  return () => { clearTimeout(first); clearInterval(every); clearInterval(quiet); document.removeEventListener('visibilitychange', seen); };
}

/** A piece of the page that's no longer there (a new version came out while this one was open): the page is opened again,
 *  once for each piece in a while, so it can never go round and round. True when it is. */
export function reopenFor(error: any): boolean {
  if (Platform.OS !== 'web') return false;
  const said = String(error?.message || error || '');
  if (error?.name !== 'AsyncRequireError' && !/^Loading module .+ failed|Failed to load split bundle|dynamically imported module|Importing a module script failed|Requiring unknown module/i.test(said)) return false;
  if (navigator.onLine === false) return false;
  try {
    const key = 'luka.reopened'; const last = Number(sessionStorage.getItem(key)) || 0;
    if (Date.now() - last < 60e3) return false;
    sessionStorage.setItem(key, String(Date.now()));
  } catch { return false; }
  location.reload();
  return true;
}

/** The owners' phones get a new update first (one of their accounts is on this phone). */
export function getsFirst(accounts: { id: number }[]) {
  if (Platform.OS === 'web' || !Updates.isEnabled) return;
  Updates.setExtraParamAsync('luka-first', accounts.some((x) => OWNERS.includes(Number(x.id))) ? '1' : null).catch(() => {});
}
const OWNERS = [1, 6];

export function watchForUpdates() {
  if (Platform.OS === 'web') return __DEV__ ? () => {} : watchPage();
  fetchIfNew();
  const every = setInterval(() => { if (AppState.currentState === 'active') fetchIfNew(); }, 60000);
  const told = onLive((note) => { if (note.t === 'update') setTimeout(fetchIfNew, Math.random() * 2000); });
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'active') fetchIfNew();
    applyWhenQuiet(); // (only when it's really left; back in the app, what was about to happen is let go)
  });
  const shown = Keyboard.addListener('keyboardDidShow', () => { keyboard = true; });
  const hidden = Keyboard.addListener('keyboardDidHide', () => { keyboard = false; });
  return () => { clearInterval(every); told(); sub.remove(); shown.remove(); hidden.remove(); if (retry) clearTimeout(retry); };
}

/** The opening is over: from here on, new code may be switched to when the app is left. */
export function openingDone() { opened = true; applyWhenQuiet(); }

/** True once, right after starting on new code: the opening isn't played again. */
export function openingJustPlayed() {
  const skip = readNow(SKIP_OPENING) === '1';
  if (skip) Storage.removeItem(SKIP_OPENING).catch(() => {});
  return skip;
}

/** Right after switching to new code: the screen you were on (once). */
/** The picture of the screen before the switch (once): it stands over the app until that screen is back. */
export function coverBeforeUpdate(): string {
  const picture = readNow(COVER) || '';
  if (picture) Storage.removeItem(COVER).catch(() => {});
  return picture;
}
const arrivedWatchers = new Set<() => void>();
export const onBackInPlace = (f: () => void) => { arrivedWatchers.add(f); return () => { arrivedWatchers.delete(f); }; };
/** The screen you were on is back under the picture. */
export const backInPlace = () => arrivedWatchers.forEach((f) => f());
let landed: Before | null | undefined;
/** Where the app was when new code came in, if that's why it's starting. */
function landing(): Before | null {
  if (landed !== undefined) return landed;
  try {
    const r = JSON.parse(readNow(BACK_TO) || 'null'); landed = r && typeof r.path === 'string' ? r : null;
    // What a story shows isn't kept over the switch: you're back on the tab under it, never on an empty black page.
    if (landed && FLEETING.test(landed.path)) landed = { ...landed, path: baseOf(landed), params: {} };
  } catch { landed = null; }
  return landed as Before | null;
}
/** The tab the app starts on. */
export const startBase = () => baseOf(landing());
/** That page is about to come over the tab: nothing on the tab is heard first. */
export const passingBy = () => { const back = landing(); return Boolean(back && !returned && back.path !== startBase()); };
let returned = false;
export function screenBeforeUpdate(): Before | null {
  const back = landing(); returned = true;
  if (back) Storage.removeItem(BACK_TO).catch(() => {});
  return back;
}
