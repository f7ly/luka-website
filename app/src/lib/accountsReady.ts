// The other accounts on this phone, kept ready: what each one shows first is read into the phone ahead of time, so going to
// one has nothing to wait for. (The database is far away: every trip to it takes most of a second.)
import { router } from 'expo-router';
import Storage from './storage';
import { Alert, AppState } from 'react-native';
import { api, making, warmNow } from './api';
import { translate, type Lang } from './i18n';
import { whoNow } from './who';
import type { Listener, Saved } from './account';

/** How many accounts a phone keeps (the server holds to it too). */
export const MOST_ACCOUNTS = 5;

/** Each account's likes, playlists and follows: here in memory, and written on the phone (luka.cache.<id>). */
const CACHE_KEY = 'luka.cache.';
export type Lists = { likes?: number[]; playlists?: any[]; follows?: number[] };
const lists = new Map<number, Lists>();
export const listsNow = (id: number) => lists.get(id);
export async function listsOf(id: number): Promise<Lists> {
  const here = lists.get(id); if (here) return here;
  try { const kept = JSON.parse((await Storage.getItem(CACHE_KEY + id)) || 'null'); if (kept && !lists.has(id)) lists.set(id, kept); } catch { /* none yet */ }
  return lists.get(id) || {};
}
export function keepLists(id: number, x: Lists) { lists.set(id, x); Storage.setItem(CACHE_KEY + id, JSON.stringify(x)).catch(() => {}); }

const first = (me: Listener) => {
  const who = me.artist ? 'artist/' + Number(me.artist.id) : 'person/' + Number(me.id);
  return [`/api/app/w/profile/${who}`, `/api/app/w/highlights/of/${who}?full=1`, `/api/app/w/stories/of/${who}`, `/api/app/w/playlists/of/${who}`,
    '/api/app/w/badge', '/api/app/s/unread', '/api/app/w/activity', '/api/app/s/inbox', '/api/app/s/groups', '/api/app/w/stories'];
};
const askedAt = new Map<string, number>();
/** Reads what the other accounts show first, all of one account's in one trip. At most once every `every` for each. */
export function readyOthers(saved: Saved[], here: number, every: number) {
  if (AppState.currentState === 'background' || making()) return;
  for (const x of saved.filter((one) => one.token && one.listener.id !== here).slice(0, MOST_ACCOUNTS)) {
    const { token, listener } = x;
    if (Date.now() - (askedAt.get(token) || 0) < every) continue;
    askedAt.set(token, Date.now());
    first(listener).forEach((p) => warmNow(p, token, every));
    Promise.all([api('/api/app/likes', { token }), api('/api/app/playlists', { token }), api('/api/app/follows', { token })])
      // (Opened meanwhile: what's done in it since counts.)
      .then(([l, p, f]) => whoNow() !== listener.id && keepLists(listener.id, { likes: l.likes || [], playlists: p.playlists || [], follows: f.follows || [] }))
      .catch(() => { askedAt.delete(token); });
  }
}

/** Adding an account: goes on, or says the phone has all it can keep. */
export function addAccount(saved: Saved[], lang: Lang, go: () => void, /** On the page they're removed from. */ here = false) {
  if (saved.length < MOST_ACCOUNTS) { go(); return; }
  // Once the menu it was pressed in is gone.
  setTimeout(() => Alert.alert(translate(lang, 'accountsFull'), translate(lang, 'accountsFullHint'), here ? undefined : [{ text: translate(lang, 'cancel'), style: 'cancel' }, { text: translate(lang, 'whoListening'), onPress: () => router.push('/who') }]), 320);
}
