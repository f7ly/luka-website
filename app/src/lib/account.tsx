// Listener account: sign in, liked songs and playlists. Signed-out listeners keep likes on the phone.
import type { Asks } from './ways';
import { readFirst, setFirst, setWho, tellWho } from './who';
import AsyncStorage from './storage';
import { AppState } from 'react-native';
import * as SecureStore from './secure';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onChange } from './fresh';
import { Image as ExpoImage } from 'expo-image';
import { API_BASE, ApiError, absolute, api, forgetAnswers } from './api';
import { noNet } from './serverWords';
import { forgetFollows, followMoved } from './people';
import { preloadProfileCounts } from './profileCounts';
import { syncLists } from './extras';
import { syncUnread } from './social';
import { useSettings } from './settings';
import type { MyTheme } from './themes';

export type ArtistIdentity = { id: number; name: string; username: string; avatar: string; verified: boolean; owner: boolean; /** Its Waves profile, its own since: LuKa Studio doesn't change it. */ waves?: { name: string; username: string; avatar: string } };
/** The artist as Waves shows it (its own name, @username and picture there). */
export const inWaves = <A extends ArtistIdentity>(a: A): A => (a.waves ? { ...a, ...a.waves } : a);
export type Listener = { id: number; /** Nothing chosen yet: null. */ theme?: MyTheme | null; email: string; name: string; username?: string; avatar?: string; verified?: boolean; artistId?: number; artist?: ArtistIdentity | null; /** Messages waiting (in the switch-account list). */ unread?: number; /** The page holding this listener's own uploads (0 = none). */ uploadsPage?: number; /** False until the birthday is given (asked once). */ born?: boolean };
export type Playlist = { id: number; name: string; items: number[]; on_profile?: number; collab?: number; invite?: string; mine?: boolean; owner?: { id: number; name: string; username: string }; people?: number };
export type Saved = { token: string; listener: Listener };

/** 2-step verification: the ticket for its code, where the code went ('phone' or 'email'), and where it can go. */
export type Step2 = { ticket: string; sentTo: string; digits: number; by: string; can: string[]; /** Nothing sent yet: they pick one of these. */ to?: { phone: string; email: string } };
const step2 = (r: any): Step2 => ({ ticket: String(r.ticket), sentTo: String(r.sentTo || ''), digits: Number(r.digits) || 8, by: String(r.by || 'email'), can: Array.isArray(r.can) ? r.can : ['email'], ...(r.choose && r.to ? { to: r.to } : {}) });

type Account = {
  ready: boolean;
  saved: Saved[];
  /** Opens a saved account; false when its session ended (log in again). */
  switchTo: (token: string, asArtist?: boolean, /** Nothing on screen says so (the page slides in instead). */ quiet?: boolean) => Promise<boolean>;
  /** True while moving to another account (the dimmed screen with three dots, like Spotify). */
  switching: boolean;
  /** Using the app as the linked artist (like a separate account) instead of as a listener. */
  asArtist: boolean;
  setAsArtist: (on: boolean) => void;
  /** Takes an account off "Who's listening?" and ends its session. */
  forget: (listenerId: number) => Promise<void>;
  /** Brings the saved accounts' names, photos and blue badges up to date. */
  refreshSaved: () => Promise<void>;
  listener: Listener | null;
  token: string | null;
  likes: number[];
  playlists: Playlist[];
  isLiked: (id: number) => boolean;
  /** Artists followed (by id). */
  follows: number[];
  isFollowing: (artistId: number) => boolean;
  /** True when the artist's account is private and was asked instead. */
  /** Whether it was sent as a request; null when it couldn't be done. */ toggleFollow: (artistId: number) => Promise<boolean | null>;
  toggleLike: (id: number) => Promise<void>;
  /** Returns where the 2-step code went (and the ticket for it) when the account has 2-step on. */
  signIn: (email: string, password: string, lang?: string) => Promise<Step2 | void>;
  /** The second step's code again, or by the other way. */
  stepCode: (ticket: string, by: string, lang?: string) => Promise<Step2>;
  /** Gives the ticket that goes with the code sent to the email: the account is made once it comes back. */
  signUp: (name: string, email: string, password: string, username?: string) => Promise<{ ticket: string; sentTo: string; digits: number }>;
  signInWithApple: (identityToken: string, name: string) => Promise<void>;
  /** Google, Telegram or Discord, step by step (lib/ways.ts): what's still asked, or nothing once they're in. */
  withWay: (step: 'finish' | 'email' | 'confirm' | 'complete' | 'phone', body: Record<string, unknown>, photo?: { uri: string; gif: boolean }) => Promise<Asks | void>;
  sendCode: (email: string) => Promise<{ sentTo: string; digits: number }>;
  /** Gives a ticket when the password is needed too and one of the backup codes can stand in for it. */
  verifyCode: (email: string, code: string, ticket?: string) => Promise<{ ticket: string } | void>;
  rename: (name: string) => Promise<void>;
  /** Changes the @username; throws with the reason when it is taken or not allowed. */
  setUsername: (username: string) => Promise<void>;
  /** Sends a photo from the phone (a local file address) as the profile picture; '' removes it. */
  setPhoto: (uri: string, gif?: boolean) => Promise<void>;
  /** An artist's Waves profile only: name, @username, picture (a path already sent up; `shown` from the phone meanwhile), bio. */
  setInWaves: (change: { name?: string; username?: string; avatar?: string; bio?: string }, shown?: string) => Promise<void>;
  changePassword: (current: string, next: string, /** With no password yet: that it's really them. */ proof?: { password?: string; code?: string }) => Promise<void>;
  signOut: () => Promise<void>;
  /** Needs the password, or a code from the email. */
  deleteAccount: (proof: { password?: string; code?: string }) => Promise<void>;
  emailChanged: (email: string) => void;
  createPlaylist: (name: string) => Promise<Playlist>;
  /** Collaborative on/off: friends with the invite link add songs. Gives the invite code. */
  setCollab: (id: number, on: boolean) => Promise<string>;
  /** Joins a friend's collaborative playlist from its invite code; gives the playlist id. */
  joinPlaylist: (code: string) => Promise<number>;
  renamePlaylist: (id: number, name: string) => Promise<void>;
  showOnProfile: (ids: number[], on: boolean) => Promise<void>;
  deletePlaylist: (id: number) => Promise<void>;
  addToPlaylist: (id: number, itemId: number) => Promise<void>;
  removeFromPlaylist: (id: number, itemId: number) => Promise<void>;
  reload: () => Promise<void>;
  /** The theme this account wears now (it's on its way to the server). */
  wears: (theme: MyTheme) => void;
};

const TOKEN_KEY = 'luka.session';
const LOCAL_LIKES = 'luka.likes';
const SAVED_KEY = 'luka.accounts';
const ARTIST_MODE_KEY = 'luka.asArtist';
/** Each account's likes, playlists and follows kept on the phone (luka.cache.<id>). */
const CACHE_KEY = 'luka.cache.';
const AccountContext = createContext<Account | null>(null);

/** A picture goes up; back once the server's copy is loaded, so the old one never flashes back. */
async function sendPhoto(uri: string, gif: boolean, token: string): Promise<Listener> {
  const blob = await (await fetch(uri)).blob();
  // GIFs are sent as they are, so they keep moving.
  const type = gif || /\.gif($|\?)/i.test(uri) || blob.type === 'image/gif' ? 'image/gif' : 'image/jpeg';
  const response = await fetch(API_BASE + '/api/app/me/avatar', { method: 'POST', headers: { 'content-type': type, authorization: `Bearer ${token}` }, body: blob }).catch((problem) => { throw noNet(problem); });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data?.error || 'Upload failed', response.status);
  const remote = absolute(data.listener?.avatar || '');
  if (remote) await ExpoImage.prefetch(remote).catch(() => false);
  return data.listener;
}

export function AccountProvider({ children }: { children: ReactNode }) {
  // Settings › Privacy: whether new playlists start on the profile.
  const { flags } = useSettings();
  const newOnProfile = flags.newOnProfile;
  const [token, setToken] = useState<string | null>(null);
  // Listen later and hidden songs follow the account in use.
  useEffect(() => { syncLists(token); syncUnread(token); }, [token]);
  const [listener, setListener] = useState<Listener | null>(null);
  const listenerRef = useRef<Listener | null>(null);
  listenerRef.current = listener;
  // What's kept on the phone for each account by itself (drafts, posts on their way, searches) follows the one in use.
  setWho(listener?.id || 0, true);
  useEffect(tellWho, [listener?.id]);
  const [likes, setLikes] = useState<number[]>([]);
  const [follows, setFollows] = useState<number[]>([]);
  // The latest lists, so quick taps in a row each start from the previous tap, not a stale copy.
  const likesRef = useRef<number[]>([]); likesRef.current = likes;
  const followsRef = useRef<number[]>([]); followsRef.current = follows;
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [switching, setSwitching] = useState(false);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [ready, setReady] = useState(false);
  const [asArtist, setAsArtistState] = useState(false);
  const setAsArtist = useCallback((on: boolean) => {
    setAsArtistState(on);
    AsyncStorage.setItem(ARTIST_MODE_KEY, on ? '1' : '0').catch(() => {});
  }, []);
  useEffect(() => { AsyncStorage.getItem(ARTIST_MODE_KEY).then((v) => setAsArtistState(v === '1')).catch(() => {}); }, []);
  // An account without an artist page is always a listener.
  useEffect(() => { if (listener && !listener.artist && asArtist) setAsArtist(false); }, [listener, asArtist, setAsArtist]);

  const storeSaved = useCallback(async (list: Saved[]) => {
    setSaved(list);
    await SecureStore.setItemAsync(SAVED_KEY, JSON.stringify(list)).catch(() => {});
  }, []);

  const themed = useRef<{ id: number; at: number; theme: MyTheme | null }>({ id: 0, at: 0, theme: null });
  const reload = useCallback(async (current = token) => {
    if (!current) return;
    const asked = Date.now();
    try {
      const [me, liked, lists] = await Promise.all([
        api('/api/app/me', { token: current }),
        api('/api/app/likes', { token: current }),
        api('/api/app/playlists', { token: current }),
      ]);
      // A theme picked since this was asked for stays.
      if (me.listener && themed.current.at > asked && themed.current.id === me.listener.id) me.listener.theme = themed.current.theme;
      setListener((old) => (old && JSON.stringify(old) === JSON.stringify(me.listener) ? old : me.listener));
      // Follower numbers ready before the profile is opened.
      if (me.listener?.id) preloadProfileCounts(me.listener.id);
      // Keep the copy on "Who's listening?" fresh (name, photo, blue badge).
      setSaved((list) => {
        // Its key was lost from the list once: it's put back.
        if (me.listener?.id && list.some((entry) => !entry.token && entry.listener.id === me.listener.id) && !list.some((entry) => entry.token === current)) {
          const next = list.map((entry) => (entry.listener.id === me.listener.id ? { token: current, listener: me.listener } : entry));
          SecureStore.setItemAsync(SAVED_KEY, JSON.stringify(next)).catch(() => {}); return next;
        }
        if (list.every((entry) => entry.token !== current || JSON.stringify(entry.listener) === JSON.stringify(me.listener))) return list;
        const next = list.map((entry) => (entry.token === current ? { ...entry, listener: me.listener } : entry));
        SecureStore.setItemAsync(SAVED_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
      // Only when something changed: a fresh copy of the same lists redrew every screen on return.
      const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
      setLikes((old) => (same(old, liked.likes || []) ? old : liked.likes || []));
      setPlaylists((old) => (same(old, lists.playlists || []) ? old : lists.playlists || []));
      const f = await api('/api/app/follows', { token: current }).catch(() => null);
      if (f) setFollows((old) => (same(old, f.follows || []) ? old : f.follows || []));
      // A copy on the phone, so switching back to this account shows everything at once.
      if (me.listener?.id) AsyncStorage.setItem(CACHE_KEY + me.listener.id, JSON.stringify({ likes: liked.likes || [], playlists: lists.playlists || [], follows: f?.follows || [] })).catch(() => {});
    } catch (error: any) {
      if (error?.status === 401) {
        // Asked once more before letting go of it: one wrong answer never signs anybody out.
        await new Promise((ok) => setTimeout(ok, 1500));
        if (await api('/api/app/me', { token: current }).then(() => true, (again: any) => again?.status !== 401)) return;
        // This account's session ended: forget its key and go to sign in.
        await SecureStore.deleteItemAsync(TOKEN_KEY); setToken(null); setListener(null);
        setSaved((list) => { const next = list.map((x) => (x.token === current ? { ...x, token: '' } : x)); SecureStore.setItemAsync(SAVED_KEY, JSON.stringify(next)).catch(() => {}); return next; });
      }
      // Offline: keep the saved name so the app still opens.
    }
  }, [token]);

  // The phone's copy follows every change (a like, a follow, a playlist), so the next opening shows it.
  useEffect(() => {
    const id = listener?.id;
    if (!id || !ready) return;
    const t = setTimeout(() => { AsyncStorage.setItem(CACHE_KEY + id, JSON.stringify({ likes, playlists, follows })).catch(() => {}); }, 600);
    return () => clearTimeout(t);
  }, [likes, playlists, follows, listener?.id, ready]);

  // Coming back to the app brings likes, playlists and the name up to date (another phone may have changed them).
  useEffect(() => {
    // Changed from another phone of yours, or by someone else: likes, playlists and follows as they are now.
    let soon: ReturnType<typeof setTimeout> | null = null;
    const off = onChange((c) => { if (c.mine) return; if (soon) clearTimeout(soon); soon = setTimeout(() => { soon = null; reload(); }, 600); });
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') reload(); });
    return () => { sub.remove(); off(); if (soon) clearTimeout(soon); };
  }, [reload]);

  useEffect(() => {
    (async () => {
      // Opening never waits for the network: the account, its name and picture, its likes, playlists
      // and follows come from the phone at once; the server is asked behind, and the screens update.
      let local: Saved[] = [];
      let readable = true;
      try { local = JSON.parse((await SecureStore.getItemAsync(SAVED_KEY).catch(() => { readable = false; return null; })) || '[]'); } catch { /* ignore */ }
      setSaved(local); readFirst();
      const current = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
      const entry = current ? local.find((x) => x.token === current) : undefined;
      if (current) {
        setToken(current);
        if (entry) {
          setListener(entry.listener);
          try {
            const cached = JSON.parse((await AsyncStorage.getItem(CACHE_KEY + entry.listener.id)) || '{}');
            setLikes(cached.likes || []); setPlaylists(cached.playlists || []); setFollows(cached.follows || []);
          } catch { /* none yet */ }
        }
      }
      // Without a saved copy of the account (rare), its details are waited for, but never long.
      if (current && !entry) await Promise.race([reload(current), new Promise((r) => setTimeout(r, 2500))]);
      setReady(true);
      if (current && entry) reload(current);
      // The server also knows which accounts were used on this phone (kept even if the app's own list is lost).
      try {
        const remote = await api<{ accounts: Listener[]; first?: { id: number; since: string } | null }>('/api/app/device/accounts');
        if (remote.first) setFirst(remote.first.id, remote.first.since);
        const merged = remote.accounts.map((person) => {
          const mine = local.find((x) => x.listener.id === person.id);
          return { token: mine?.token || '', listener: mine ? { ...mine.listener, ...person, artist: person.artist !== undefined ? person.artist : mine.listener.artist } : person };
        });
        // Kept from the phone's own list only when it can still sign in (a signed-out account the server
        // no longer lists for this phone is dropped).
        for (const e of local) if (e.token && !merged.some((x) => x.listener.id === e.listener.id)) merged.push(e);
        // A list that couldn't be read is never written over.
        if (readable) await storeSaved(merged); else setSaved(merged);
      } catch { /* offline: the phone's own list */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const begin = useCallback(async (session: { token: string; listener: Listener; asArtist?: boolean }) => {
    forgetFollows();
    setAsArtist(Boolean(session.asArtist));
    await SecureStore.setItemAsync(TOKEN_KEY, session.token);
    setToken(session.token);
    setListener(session.listener);
    // Remember the account on this phone for "Who's listening?".
    const others = saved.filter((entry) => entry.listener.id !== session.listener.id);
    await storeSaved([{ token: session.token, listener: session.listener }, ...others]);
    // Likes made before signing in move into the account.
    const local = JSON.parse((await AsyncStorage.getItem(LOCAL_LIKES)) || '[]');
    await Promise.all(local.map((id: number) => api(`/api/app/likes/${id}`, { method: 'PUT', token: session.token }).catch(() => {})));
    await AsyncStorage.removeItem(LOCAL_LIKES);
    await reload(session.token);
  }, [reload, saved, storeSaved, setAsArtist]);

  const value = useMemo<Account>(() => {
    const call = (path: string, options: { method?: string; body?: unknown } = {}) => api(path, { ...options, token });
    return {
      ready, saved,
      // An account that runs an artist page is always that artist.
      asArtist: Boolean(listener?.artist), setAsArtist,
      switchTo: async (next, artistMode = false, quiet = false) => {
        if (!next) return false;
        // Straight away, like Instagram: the saved name and photo, and this account's likes and
        // playlists from the copy on the phone. The server is asked afterwards, in the background.
        const entry = saved.find((x) => x.token === next);
        // First the dots over the account being left (its picture and song stay until the screen
        // goes dark), then everything changes underneath.
        if (!quiet) setSwitching(true);
        forgetFollows();
        const started = Date.now();
        let cached: { likes?: number[]; playlists?: Playlist[]; follows?: number[] } = {};
        if (entry) { try { cached = JSON.parse((await AsyncStorage.getItem(CACHE_KEY + entry.listener.id)) || '{}'); } catch { /* none */ } }
        if (!quiet) await new Promise((r) => setTimeout(r, Math.max(0, 550 - (Date.now() - started))));
        setAsArtist(artistMode);
        setToken(next);
        if (entry) setListener(entry.listener);
        setLikes(cached.likes || []); setPlaylists(cached.playlists || []); setFollows(cached.follows || []);
        SecureStore.setItemAsync(TOKEN_KEY, next).catch(() => {});
        if (quiet) { reload(next).catch(() => {}); return true; }
        // The dots stay while the account's own data arrives (never more than 2.5 s).
        await Promise.race([reload(next), new Promise((r) => setTimeout(r, 2500))]);
        const left = 1300 - (Date.now() - started);
        if (left > 0) await new Promise((r) => setTimeout(r, left));
        setTimeout(() => setSwitching(false), 250);
        return true;
      },
      forget: async (id) => {
        const entry = saved.find((x) => x.listener.id === id);
        await api(`/api/app/device/accounts/${id}`, { method: 'DELETE' }).catch(() => {});
        if (entry?.token) await api('/api/app/logout', { method: 'POST', token: entry.token }).catch(() => {});
        forgetAnswers(entry?.token);
        await storeSaved(saved.filter((x) => x.listener.id !== id));
      },
      refreshSaved: async () => {
        // Names, photos and blue badges come from the server's list for this phone.
        try {
          const { accounts } = await api('/api/app/device/accounts');
          const fresh = saved
            .filter((entry) => entry.token || (accounts as Listener[]).some((x) => x.id === entry.listener.id))
            .map((entry) => { const p = (accounts as Listener[]).find((x) => x.id === entry.listener.id); return { ...entry, listener: p ? { ...entry.listener, ...p, artist: p.artist !== undefined ? p.artist : entry.listener.artist } : entry.listener }; });
          await storeSaved(fresh);
        } catch { /* offline */ }
      },
      listener, token, likes, playlists, switching, reload: () => reload(),
      wears: (theme) => {
        const id = listenerRef.current?.id; if (!id) return;
        themed.current = { id, at: Date.now(), theme };
        setListener((old) => (old?.id === id ? { ...old, theme } : old));
        storeSaved(saved.map((x) => (x.listener.id === id ? { ...x, listener: { ...x.listener, theme } } : x)));
      },
      isLiked: (id) => likes.includes(id),
      follows,
      isFollowing: (artistId) => follows.includes(artistId),
      toggleFollow: async (artistId) => {
        const cur = followsRef.current;
        const on = !cur.includes(artistId);
        const next = on ? [artistId, ...cur] : cur.filter((x) => x !== artistId);
        followsRef.current = next; setFollows(next);
        if (!token) return false;
        followMoved(on ? 1 : -1);
        const undo = () => { followMoved(on ? -1 : 1); const back = on ? followsRef.current.filter((x) => x !== artistId) : [artistId, ...followsRef.current]; followsRef.current = back; setFollows(back); };
        try { const r = await call(`/api/app/follows/${artistId}`, { method: on ? 'PUT' : 'DELETE' }); if ((r as any)?.requested) { undo(); return true; } return false; }
        catch { undo(); return null; }
      },
      toggleLike: async (id) => {
        const cur = likesRef.current;
        const on = !cur.includes(id);
        const next = on ? [id, ...cur] : cur.filter((x) => x !== id);
        likesRef.current = next; setLikes(next);
        if (!token) { await AsyncStorage.setItem(LOCAL_LIKES, JSON.stringify(next)); return; }
        try { await call(`/api/app/likes/${id}`, { method: on ? 'PUT' : 'DELETE' }); }
        catch { const back = on ? likesRef.current.filter((x) => x !== id) : [id, ...likesRef.current]; likesRef.current = back; setLikes(back); }
      },
      signIn: async (email, password, lang) => {
        const r = await api<any>('/api/app/login', { method: 'POST', body: { email, password, lang, choose: true } });
        if (r?.needCode) return step2(r);
        await begin(r);
      },
      stepCode: async (ticket, by, lang) => step2(await api<any>('/api/app/two-step/send', { method: 'POST', body: { ticket, by, lang } })),
      signUp: async (name, email, password, username) => { const r = await api<any>('/api/app/signup', { method: 'POST', body: { name, email, password, username } }); return { ticket: String(r.ticket || ''), sentTo: String(r.sentTo || ''), digits: Number(r.digits) || 8 }; },
      sendCode: async (email) => { const r = await api<any>('/api/app/code', { method: 'POST', body: { email } }); return { sentTo: String(r?.sentTo || ''), digits: Number(r?.digits) || 8 }; },
      verifyCode: async (email, code, ticket) => { const r = await api<any>('/api/app/code/verify', { method: 'POST', body: { email, code, ticket, backup: true } }); if (r?.needBackup) return { ticket: String(r.ticket) }; await begin(r); },
      emailChanged: (email) => { const next = listenerRef.current && { ...listenerRef.current, email }; if (!next) return; setListener(next); if (token) storeSaved(saved.map((x) => (x.token === token ? { ...x, listener: next } : x))); },
      signInWithApple: async (identityToken, name) => begin(await api('/api/app/apple', { method: 'POST', body: { identityToken, name } })),
      withWay: async (step, body, photo) => {
        const r = await api<any>(step === 'phone' ? '/api/app/phone/check' : '/api/app/ways/' + step, { method: 'POST', token: token || undefined, body: { ...body, choose: true } });
        if (!r?.token) return r;
        await begin(r);
        // The picture picked on the phone goes up behind, and shows meanwhile.
        if (photo) { setListener({ ...r.listener, avatar: photo.uri }); sendPhoto(photo.uri, photo.gif, r.token).then(setListener).catch(() => setListener((old) => (old?.id === r.listener.id ? { ...old, avatar: '' } : old))); }
      },
      rename: async (name) => {
        const before = listenerRef.current;
        setListener((old) => (old ? { ...old, name } : old));
        const { listener: updated } = await call('/api/app/me', { method: 'PATCH', body: { name } }).catch((e) => { setListener((old) => (old && before ? { ...old, name: before.name } : old)); throw e; });
        // Keep a picture still going up (a phone file) instead of the server's older one.
        setListener((old) => ({ ...updated, avatar: old?.avatar?.startsWith('file:') ? old.avatar : updated.avatar }));
      },
      setUsername: async (username) => {
        const before = listenerRef.current;
        setListener((old) => (old ? { ...old, username } : old));
        const { listener: updated } = await call('/api/app/me', { method: 'PATCH', body: { username } }).catch((e) => { setListener((old) => (old && before ? { ...old, username: before.username } : old)); throw e; });
        setListener((old) => ({ ...updated, avatar: old?.avatar?.startsWith('file:') ? old.avatar : updated.avatar }));
      },
      setInWaves: async (change, shown) => {
        const before = listenerRef.current?.artist?.waves;
        const put = (waves?: ArtistIdentity['waves']) => setListener((old) => (old?.artist ? { ...old, artist: { ...old.artist, waves } } : old));
        const now = listenerRef.current?.artist ? inWaves(listenerRef.current.artist) : null;
        if (now) put({ name: change.name ?? now.name, username: change.username ?? now.username, avatar: shown ?? now.avatar });
        try {
          const { waves } = await call('/api/app/w/identity', { method: 'PATCH', body: change });
          if (shown && waves.avatar) await ExpoImage.prefetch(absolute(waves.avatar)).catch(() => false);
          put(waves);
        } catch (problem) { put(before); throw problem; }
      },
      setPhoto: async (uri, gif) => {
        if (!uri) {
          const { listener: updated } = await call('/api/app/me', { method: 'PATCH', body: { avatar: '' } });
          setListener(updated);
          return;
        }
        // The new picture shows at once from the phone; it goes up to the server behind.
        const before = listener;
        setListener((old) => (old ? { ...old, avatar: uri } : old));
        try {
          setListener(await sendPhoto(uri, Boolean(gif), token || ''));
        } catch (problem) {
          setListener(before);
          throw problem;
        }
      },
      changePassword: async (current, next, proof) => {
        await call('/api/app/me/password', { method: 'POST', body: { current, ...(proof?.code ? { code: proof.code } : {}), password: next } });
      },
      signOut: async () => {
        forgetFollows();
        // Like Spotify: the account stays on "Who's listening?" so one tap opens it again
        // (long-press it there to remove it and end its session).
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        if (listener && token && !saved.some((entry) => entry.token === token)) await storeSaved([{ token, listener }, ...saved]);
        setToken(null); setListener(null); setLikes([]); setFollows([]); setPlaylists([]);
      },
      deleteAccount: async (proof) => {
        await call('/api/app/account', { method: 'DELETE', body: proof });
        forgetAnswers(token);
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        await storeSaved(saved.filter((entry) => entry.token !== token));
        setToken(null); setListener(null); setLikes([]); setFollows([]); setPlaylists([]);
      },
      createPlaylist: async (name) => {
        const { playlist } = await call('/api/app/playlists', { method: 'POST', body: { name, on_profile: newOnProfile } });
        setPlaylists((lists) => [playlist, ...lists]);
        return playlist;
      },
      showOnProfile: async (ids, on) => {
        setPlaylists((lists) => lists.map((list) => (ids.includes(list.id) ? { ...list, on_profile: on ? 1 : 0 } : list)));
        await Promise.all(ids.map((id) => call(`/api/app/playlists/${id}`, { method: 'PATCH', body: { on_profile: on } }).catch(() => {})));
      },
      renamePlaylist: async (id, name) => {
        await call(`/api/app/playlists/${id}`, { method: 'PATCH', body: { name } });
        setPlaylists((lists) => lists.map((list) => (list.id === id ? { ...list, name } : list)));
      },
      deletePlaylist: async (id) => {
        await call(`/api/app/playlists/${id}`, { method: 'DELETE' });
        setPlaylists((lists) => lists.filter((list) => list.id !== id));
      },
      addToPlaylist: async (id, itemId) => {
        await call(`/api/app/playlists/${id}/items`, { method: 'POST', body: { item_id: itemId } });
        setPlaylists((lists) => lists.map((list) => (list.id === id && !list.items.includes(itemId) ? { ...list, items: [...list.items, itemId] } : list)));
      },
      setCollab: async (id, on) => {
        const res = await call(`/api/app/playlists/${id}`, { method: 'PATCH', body: { collab: on } });
        const invite = on ? String(res.invite || '') : '';
        setPlaylists((lists) => lists.map((list) => (list.id === id ? { ...list, collab: on ? 1 : 0, invite } : list)));
        return invite;
      },
      joinPlaylist: async (code) => {
        const res = await call('/api/app/playlists/join', { method: 'POST', body: { code } });
        await reload();
        return Number(res.id);
      },
      removeFromPlaylist: async (id, itemId) => {
        await call(`/api/app/playlists/${id}/items/${itemId}`, { method: 'DELETE' });
        setPlaylists((lists) => lists.map((list) => (list.id === id ? { ...list, items: list.items.filter((x) => x !== itemId) } : list)));
      },
    };
  }, [listener, token, likes, follows, playlists, switching, reload, begin, ready, saved, storeSaved, newOnProfile, asArtist, setAsArtist]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

/** What's inside sees another of your accounts (its page, coming in before the app itself has changed). */
export function AsAccount({ token, listener, children }: { token: string; listener: Listener; children: ReactNode }) {
  const real = useContext(AccountContext)!;
  const value = useMemo(() => ({ ...real, token, listener, asArtist: Boolean(listener.artist) }), [real, token, listener]);
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
export function useAccount() {
  const value = useContext(AccountContext);
  if (!value) throw new Error('useAccount outside AccountProvider');
  return value;
}
