// Everything published in LuKa Studio: songs, frequencies, videos and the artist's details.
import { knownOriginal } from './originals';
import AsyncStorage from './storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { absolute, api } from './api';
import { useLists } from './extras';
import { useHiddenMusic } from './hiddenMusic';
import { missed, setOnline } from './online';
import { liveOn, onLive, subscribeLive } from './live';
import { ownersOf, withCompanies } from './singers';

export type Kind = 'audio' | 'frequency' | 'video';
export type Source = 'file' | 'youtube' | 'spotify' | 'apple' | 'soundcloud' | 'link' | 'none';

export type Track = {
  id: number;
  kind: Kind;
  title: string;
  description: string;
  audioUrl: string;
  externalUrl: string;
  cover: string;
  source: Source;
  order: number;
  createdAt: string;
  artistId: number | null;
  /** The artists who made it with them: it's on their pages too. */
  withIds?: number[];
  /** Its page in Instagram's own music, when it's there. */
  instagram?: string;
  youtubeId: string;
  /** The picture's real width / height (from the video), when known. */
  coverRatio: number | null;
  /** Came from a release list (YouTube Music / Topic): albums, singles, music videos. */
  fromRelease: boolean;
  /** The cover's main colour (#rrggbb), for the player's background. Empty until worked out. */
  color: string;
  /** A GIF or short looping video shown behind the player (the artist's Canvas). */
  canvas: string;
  /** The mood the artist picked (calm, happy, sad…), or empty. */
  mood: string;
  /** Hidden from everyone but the app's own account: the song itself, or with its page. */
  hidden?: 'song' | 'page';
};

export type Artist = {
  id: number;
  name: string;
  /** @username, found by search. */
  username: string;
  bio: string;
  avatar: string;
  cover: string;
  tagline: string;
  /** 'music': a company's page. */
  verified: boolean | 'music';
  owner: boolean;
  /** Singers and companies: ahead of the other pages, followed or not. */
  first: boolean;
  links: { label: string; url: string }[];
  /** YouTube subscribers of the artist's channel (0 for YouTube Music / Topic artists). */
  subscribers: number;
  /** Phones that played the artist in the app in the last 28 days. */
  listeners: number;
  /** A listener's own uploads (like SoundCloud), shown as that listener, not as an artist. */
  listenerPage: boolean;
  /** The listener who uploads to this page (listener pages only). */
  personId: number;
  /** A song of more than one artist's: each of them (the name here is all their names). */
  each?: Artist[];
};

const YOUTUBE = /(^|\.)youtube\.com$|^youtu\.be$/;

function youtubeId(link: string) {
  try {
    const url = new URL(link);
    if (!YOUTUBE.test(url.hostname)) return '';
    if (url.hostname === 'youtu.be') return url.pathname.split('/').filter(Boolean)[0] || '';
    return url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/)?.[1] || '';
  } catch { return ''; }
}

function sourceOf(media: string, link: string): Source {
  if (media) return 'file';
  if (!link) return 'none';
  try {
    const host = new URL(link).hostname;
    if (YOUTUBE.test(host)) return 'youtube';
    if (host.includes('spotify')) return 'spotify';
    if (host.includes('apple')) return 'apple';
    if (host.includes('soundcloud')) return 'soundcloud';
  } catch { /* fall through */ }
  return 'link';
}

export function toTrack(row: any): Track {
  const audioUrl = absolute(row.media_url);
  const externalUrl = row.external_url || (row.youtube_id ? `https://www.youtube.com/watch?v=${row.youtube_id}` : '');
  const yt = row.youtube_id || youtubeId(externalUrl);
  return {
    id: Number(row.id),
    kind: (row.kind || row.category) === 'video' ? 'video' : (row.kind || row.category) === 'frequency' ? 'frequency' : 'audio',
    title: String(row.title || 'LuKa'),
    description: String(row.description || ''),
    audioUrl,
    externalUrl,
    cover: absolute(row.artwork_url) || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : ''),
    source: sourceOf(audioUrl, externalUrl),
    order: Number(row.sort_order || 0),
    createdAt: String(row.released_at || row.created_at || ''),
    artistId: row.artist_id != null ? Number(row.artist_id) : null,
    ...(Array.isArray(row.with_ids) && row.with_ids.length ? { withIds: row.with_ids.map(Number) } : {}),
    ...(/^\d+$/.test(row.instagram_audio || '') ? { instagram: String(row.instagram_audio) } : {}),
    youtubeId: yt,
    coverRatio: Number(row.artwork_ratio) > 0 ? Number(row.artwork_ratio) : null,
    fromRelease: Boolean(Number(row.from_release)),
    color: /^#[0-9a-f]{6}$/i.test(row.color || '') ? String(row.color) : '',
    canvas: absolute(row.canvas_url) || '',
    mood: String(row.mood || ''),
    ...(row.hidden ? { hidden: row.hidden } : {}),
  };
}

function toArtist(row: any): Artist {
  let links: { label: string; url: string }[] = [];
  const first = String(row.channel_url || '').split(/\s+/).find((l: string) => /\/(channel|@|c\/|user)/.test(l));
  if (first) links = [{ label: 'YouTube', url: first }];
  return {
    id: Number(row.id),
    name: String(row.name || 'LuKa'),
    username: String(row.username || ''),
    bio: String(row.bio || ''),
    avatar: absolute(row.avatar_url),
    cover: absolute(row.cover_url),
    tagline: '',
    verified: Number(row.verified) === 5 ? 'music' : Boolean(Number(row.verified)),
    owner: Boolean(Number(row.owner)),
    first: Number(row.verified) === 5 || Number(row.sort_order) < 0,
    links,
    subscribers: Number(row.subscribers) || 0,
    listeners: Number(row.listeners) || 0,
    listenerPage: Boolean(Number(row.listener_page)),
    personId: Number(row.account_id) || 0,
  };
}

const FALLBACK_ARTIST: Artist = { id: 0, name: 'LuKa', username: '', bio: '', avatar: '', cover: '', tagline: '', verified: false, owner: false, first: false, links: [], subscribers: 0, listeners: 0, listenerPage: false, personId: 0 };

const NOBODY: Artist = { ...FALLBACK_ARTIST, name: '' };
/** Every artist seen since the app opened. */
const met = new Map<number, Artist>();

export type SectionId = 'recent' | 'today' | 'frequency' | 'audio' | 'exclusives' | 'artist';
export type AppConfig = {
  greetingAr: string;
  greetingEn: string;
  featuredId: number | null;
  notice: string;
  sections: { id: SectionId; on: boolean }[];
};
export const DEFAULT_SECTIONS: SectionId[] = ['recent', 'artist', 'today', 'frequency', 'audio', 'exclusives'];

function toConfig(text: string): AppConfig {
  let raw: any = {};
  try { raw = JSON.parse(text || '{}') || {}; } catch { raw = {}; }
  const saved = Array.isArray(raw.sections) ? raw.sections.filter((s: any) => DEFAULT_SECTIONS.includes(s?.id)) : [];
  const missing = DEFAULT_SECTIONS.filter((id) => !saved.some((s: any) => s.id === id)).map((id) => ({ id, on: true }));
  return {
    greetingAr: String(raw.greeting_ar || ''),
    greetingEn: String(raw.greeting_en || ''),
    featuredId: Number(raw.featured_id) || null,
    notice: String(raw.notice || ''),
    sections: [...saved.map((s: any) => ({ id: s.id, on: s.on !== false })), ...missing],
  };
}

type Catalog = {
  tracks: Track[];
  videos: Track[];
  all: Track[];
  artists: Artist[];
  artist: Artist;
  artistOf: (track?: Track | null) => Artist;
  config: AppConfig;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  byId: (id: number) => Track | undefined;
  /** An artist's songs, in the catalog's order (looked up, not searched for). */
  songsOf: (artistId: number) => Track[];
  /** Moods with songs in them, and how many. */
  moods: Map<string, number>;
};

const CACHE_KEY = 'luka.app-catalog';
// The mark of the copy on the phone: sent along, so the server answers "same" (a few letters) instead of
// the whole catalog when nothing changed.
const MARK_KEY = 'luka.app-catalog.mark';
const NONE: Track[] = [];
const CatalogContext = createContext<Catalog | null>(null);

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<any>({});
  // Kept on the phone and read on the spot, so the first screen already has every song.
  const mark = useRef(''); const held = useRef<any>(data); held.current = data;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // `quiet` checks for changes in the background: no spinner, and the screen only updates when something changed.
  const load = useCallback(async (quiet: boolean): Promise<void> => {
    if (!quiet) setLoading(true);
    try {
      const fresh = await api(`/api/app/catalog?lean=1${mark.current ? '&part=1&have=' + mark.current : ''}`);
      if (fresh.same) {
        const heard = fresh.listeners || {};
        setData((d: any) => ((d.artists || []).some((a: any) => heard[a.id] !== undefined && Number(heard[a.id]) !== Number(a.listeners)) ? { ...d, artists: d.artists.map((a: any) => ({ ...a, listeners: heard[a.id] ?? a.listeners })) } : d));
      } else if (fresh.delta) {
        // Only what changed since the copy here: put into it, in the same order the whole one comes in.
        const mine = held.current; if (fresh.from !== mark.current || !Array.isArray(mine?.tracks)) { mark.current = ''; return load(true); }
        const byId = new Map<number, any>(mine.tracks.map((x: any) => [x.id, x])); for (const id of fresh.gone || []) byId.delete(id); for (const x of fresh.set || []) byId.set(x.id, x);
        const next = { artists: fresh.artists, app_config: fresh.app_config, mark: fresh.mark, tracks: [...byId.values()] };
        mark.current = fresh.mark; setData(next);
        setTimeout(() => { AsyncStorage.setItem(CACHE_KEY, JSON.stringify(next)).then(() => AsyncStorage.setItem(MARK_KEY, next.mark)).catch(() => {}); }, 1200);
      } else {
        // A broken answer never replaces the songs already here.
        if (!Array.isArray(fresh.tracks)) throw new Error('empty');
        const next = String(fresh.mark || '');
        if (!next || next !== mark.current) {
          mark.current = next;
          setData(fresh);
          // Written a little later, so it never holds up the screen that just got the songs.
          setTimeout(() => { AsyncStorage.setItem(CACHE_KEY, JSON.stringify(fresh)).then(() => AsyncStorage.setItem(MARK_KEY, next)).catch(() => {}); }, 1200);
        }
      }
      setError('');
      setOnline(true);
    } catch (problem: any) {
      missed(() => api('/api/app/version'));
      if (!quiet) setError(problem?.message || 'offline');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);
  const refresh = useCallback(() => load(false), [load]);

  // Whatever changes in the dashboard or LuKa Studio shows up at once: the live connection says so the moment
  // it's saved. Without one the app asks every five seconds (with one, every half minute, just in case) for the catalog's change number (a tiny answer from the edge), and reloads the
  // catalog only when that number moved. A full check (the whole catalog read again) runs every ten minutes and on coming back: more often made
  // scrolling stutter for a moment each time.
  const version = useRef('');
  useEffect(() => {
    const check = () => api<{ v: string }>('/api/app/version').then(({ v }) => {
      if (version.current && v !== version.current) load(true);
      version.current = v;
      setOnline(true);
    }).catch(() => missed(() => api('/api/app/version')));
    const pace = () => (liveOn() ? 30000 : 5000);
    let fast: ReturnType<typeof setInterval> | null = setInterval(check, pace());
    let was = liveOn();
    const quiet = subscribeLive(() => { const now = liveOn(); if (now === was) return; was = now; if (!fast) return; clearInterval(fast); fast = setInterval(check, pace()); check(); });
    const told = onLive((note) => { if (note.t !== 'catalog' || !note.v || note.v === version.current) return; version.current = note.v; load(true); });
    let slow: ReturnType<typeof setInterval> | null = setInterval(() => load(true), 600000);
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        load(true);
        check();
        if (!fast) fast = setInterval(check, pace());
        if (!slow) slow = setInterval(() => load(true), 600000);
      } else {
        if (fast) { clearInterval(fast); fast = null; }
        if (slow) { clearInterval(slow); slow = null; }
      }
    });
    return () => { if (fast) clearInterval(fast); if (slow) clearInterval(slow); sub.remove(); quiet(); told(); };
  }, [load]);

  useEffect(() => {
    // Show the last copy straight away, then fetch the latest.
    AsyncStorage.multiGet([CACHE_KEY, MARK_KEY]).then(([[, saved], [, m]]) => { if (saved) { try { const old = JSON.parse(saved); if (!old || !Array.isArray(old.tracks)) return; setData(old); if (m && old.mark === m) mark.current = m; } catch { /* ignore */ } } }).catch(() => {}).finally(refresh);
  }, [refresh]);

  // Songs this account hid never show in lists (they can still be found from the artist page).
  const { hidden } = useLists();
  // Worked out once per catalog (5,000 songs and more), not again for every small change around it.
  const kept = useHiddenMusic();
  // (One just brought back is in both for a moment.)
  const withKept = (list: any, more: any[]) => { const now = Array.isArray(list) ? list : []; if (!more.length) return now; const here = new Set(now.map((x: any) => Number(x.id))); return [...now, ...more.filter((x) => !here.has(Number(x.id)))]; };
  const songs = useMemo(() => {
    const all = withKept(data.tracks, kept.tracks).map(toTrack).sort((a: Track, b: Track) => a.order - b.order || b.createdAt.localeCompare(a.createdAt));
    return { all, index: new Map<number, Track>(all.map((x: Track) => [x.id, x])) };
  }, [data.tracks, kept.tracks]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = useMemo(() => {
    const everyone: Artist[] = withKept(data.artists, kept.artists).map(toArtist);
    everyone.forEach((x) => met.set(x.id, x));
    return { everyone, index: new Map<number, Artist>(everyone.map((x) => [x.id, x])) };
  }, [data.artists, kept.artists]); // eslint-disable-line react-hooks/exhaustive-deps
  const config = useMemo(() => toConfig(data.app_config), [data.app_config]);
  const lists = useMemo(() => {
    const { all } = songs; const { everyone, index } = people;
    const gone = new Set(hidden);
    // Only frequencies that have their own audio file: they play with the iPhone's player, one at a time,
    // in the background and on the lock screen. The rest show up once their audio is pulled.
    const tracks = all.filter((item: Track) => item.kind !== 'video' && item.audioUrl && !gone.has(item.id));
    const videos = all.filter((item: Track) => item.kind === 'video' && item.audioUrl);
    // Every artist shows; their frequencies appear as their audio files are ready.
    // Listeners' upload pages are not artists: their songs show everywhere, the page itself doesn't.
    const artists = everyone.filter((a: Artist) => !a.listenerPage);
    const main = artists[0] ?? everyone[0] ?? FALLBACK_ARTIST;
    const byArtist = new Map<number, Track[]>(); const moods = new Map<string, number>();
    for (const x of tracks) {
      for (const id of ownersOf(x)) { const l = byArtist.get(id); if (l) l.push(x); else byArtist.set(id, [x]); }
      if (x.mood) moods.set(x.mood, (moods.get(x.mood) || 0) + 1);
    }
    for (const [id, l] of withCompanies(tracks, artists)) byArtist.set(id, l);
    const one = (id: number) => index.get(id) ?? met.get(id); const together = new Map<string, Artist>();
    const named = (track: Track) => {
      const first = one(Number(track.artistId)) ?? NOBODY; if (!track.withIds?.length) return first;
      const key = ownersOf(track).join(); const known = together.get(key); if (known) return known;
      const each = ownersOf(track).map(one).filter((a): a is Artist => Boolean(a)); const all = each.length > 1 ? { ...each[0], name: each.map((a) => a.name).join(' & '), each } : first;
      together.set(key, all); return all;
    };
    return {
      moods, songsOf: (id: number) => byArtist.get(Number(id)) || NONE,
      tracks, videos, all, artists, artist: main,
      // A song whose artist isn't there any more (it can still be the one playing) keeps its own artist's name, or has none: never another's.
      artistOf: (track?: Track | null) => (track ? named(track) : main),
      byId: (id: number) => (Number(id) < 0 ? knownOriginal(Number(id)) : songs.index.get(Number(id))),
    };
  }, [songs, people, hidden]);
  const value = useMemo<Catalog>(() => ({ ...lists, config, loading, error, refresh }), [lists, config, loading, error, refresh]);

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog() {
  const value = useContext(CatalogContext);
  if (!value) throw new Error('useCatalog outside CatalogProvider');
  return value;
}

/** Songs that play inside the app are uploaded files; links open in their own app. */
// Files play everywhere; YouTube tracks play through the hidden YouTube player while the app is open.
export const playsInApp = (track: Track) => track.source === 'file' && Boolean(track.audioUrl);

export const sourceName: Record<Source, string> = {
  file: '', youtube: 'YouTube', spotify: 'Spotify', apple: 'Apple Music', soundcloud: 'SoundCloud', link: 'Safari', none: '',
};
