// Everything published in LuKa Studio: songs, frequencies, videos and the artist's details.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { absolute, api } from './api';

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
};

export type Artist = {
  name: string;
  bio: string;
  avatar: string;
  cover: string;
  tagline: string;
  links: { label: string; url: string }[];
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

function toTrack(row: any): Track {
  const audioUrl = absolute(row.media_url);
  const externalUrl = row.external_url || '';
  const yt = youtubeId(externalUrl);
  return {
    id: Number(row.id),
    kind: row.category === 'video' ? 'video' : row.category === 'frequency' ? 'frequency' : 'audio',
    title: String(row.title || 'LuKa'),
    description: String(row.description || ''),
    audioUrl,
    externalUrl,
    cover: absolute(row.artwork_url) || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : ''),
    source: sourceOf(audioUrl, externalUrl),
    order: Number(row.sort_order || 0),
    createdAt: String(row.created_at || ''),
  };
}

function toArtist(settings: any): Artist {
  let card: any = {};
  try { card = JSON.parse(settings?.profile_config || '{}') || {}; } catch { card = {}; }
  const official = [
    ['Instagram', settings?.instagram], ['X', settings?.x], ['YouTube', settings?.youtube],
    ['Spotify', settings?.spotify], ['Apple Music', settings?.apple_music],
  ].filter(([, url]) => url).map(([label, url]) => ({ label, url }));
  const extra = Array.isArray(card.links) ? card.links.filter((link: any) => link?.url) : [];
  return {
    name: settings?.artist_name || 'LuKa',
    bio: settings?.artist_bio || '',
    avatar: absolute(card.avatarUrl) || absolute('/assets/IMG_4322.png'),
    cover: absolute(card.backgroundUrl),
    tagline: card.tagline || '',
    links: [...official, ...extra],
  };
}

export type SectionId = 'recent' | 'today' | 'frequency' | 'audio' | 'exclusives' | 'artist';
export type AppConfig = {
  greetingAr: string;
  greetingEn: string;
  featuredId: number | null;
  notice: string;
  sections: { id: SectionId; on: boolean }[];
};
export const DEFAULT_SECTIONS: SectionId[] = ['recent', 'today', 'frequency', 'audio', 'exclusives', 'artist'];

function toConfig(settings: any): AppConfig {
  let raw: any = {};
  try { raw = JSON.parse(settings?.app_config || '{}') || {}; } catch { raw = {}; }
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
  artist: Artist;
  config: AppConfig;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  byId: (id: number) => Track | undefined;
};

const CACHE_KEY = 'luka.catalog';
const CatalogContext = createContext<Catalog | null>(null);

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [rows, setRows] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const apply = (data: any) => {
    setRows(Array.isArray(data?.studioLibrary) ? data.studioLibrary : []);
    setSettings(data?.settings || {});
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api('/api/public');
      apply(data);
      setError('');
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify(data)).catch(() => {});
    } catch (problem: any) {
      setError(problem?.message || 'offline');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Show the last copy straight away, then fetch the latest.
    AsyncStorage.getItem(CACHE_KEY).then((saved) => { if (saved) { try { apply(JSON.parse(saved)); } catch { /* ignore */ } } }).finally(refresh);
  }, [refresh]);

  const value = useMemo<Catalog>(() => {
    const all = rows.filter((row) => Number(row.published ?? 1)).map(toTrack).sort((a, b) => a.order - b.order);
    const tracks = all.filter((item) => item.kind !== 'video' && item.source !== 'none');
    const videos = all.filter((item) => item.kind === 'video' && item.audioUrl);
    return {
      tracks, videos, all, artist: toArtist(settings), config: toConfig(settings), loading, error, refresh,
      byId: (id) => all.find((item) => item.id === id),
    };
  }, [rows, settings, loading, error, refresh]);

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog() {
  const value = useContext(CatalogContext);
  if (!value) throw new Error('useCatalog outside CatalogProvider');
  return value;
}

/** Songs that play inside the app are uploaded files; links open in their own app. */
export const playsInApp = (track: Track) => track.source === 'file';

export const sourceName: Record<Source, string> = {
  file: '', youtube: 'YouTube', spotify: 'Spotify', apple: 'Apple Music', soundcloud: 'SoundCloud', link: 'Safari', none: '',
};
