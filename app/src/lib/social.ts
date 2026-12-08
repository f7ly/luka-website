// Like SoundCloud: a song's numbers, comments, reposts, messages and the unread count.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { api } from './api';

export type Person = { id: number; name: string; username: string; avatar: string; verified: boolean };
export type TrackStats = { plays: number; likes: number; comments: number; reposts: number; reposted: boolean };

export function useTrackStats(id: number | undefined, token: string | null) {
  const [stats, setStats] = useState<TrackStats | null>(null);
  const load = () => { if (id) api<TrackStats>(`/api/app/s/track/${id}`, { token }).then(setStats).catch(() => {}); };
  useEffect(() => { setStats(null); load(); }, [id, token]); // eslint-disable-line react-hooks/exhaustive-deps
  return { stats, setStats, reload: load };
}

export const toggleRepost = (id: number, on: boolean, token: string | null) => api(`/api/app/s/reposts/${id}`, { method: on ? 'POST' : 'DELETE', token });

// Unread messages: asked when the app opens, comes back, and every 20 seconds while open.
let unread = 0;
let token: string | null = null;
const listeners = new Set<() => void>();
const check = () => { if (!token) { unread = 0; listeners.forEach((l) => l()); return; } api<{ unread: number }>('/api/app/s/unread', { token }).then((r) => { if (r.unread !== unread) { unread = r.unread; listeners.forEach((l) => l()); } }).catch(() => {}); };
setInterval(() => { if (AppState.currentState === 'active') check(); }, 20000);
export const syncUnread = (next: string | null) => { token = next; check(); };
export const refreshUnread = check;
export const useUnread = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => unread, () => unread);

/** "2m", "3h", "5d", "2mo", "1y" (like SoundCloud). */
export function ago(at: string) {
  const s = Math.max(0, (Date.now() - new Date(at).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  if (s < 30 * 86400) return Math.floor(s / 86400) + 'd';
  if (s < 365 * 86400) return Math.floor(s / (30 * 86400)) + 'mo';
  return Math.floor(s / (365 * 86400)) + 'y';
}
export const compact = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n));
