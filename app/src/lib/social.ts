// Like SoundCloud: a song's numbers, comments, reposts, messages and the unread count.
import { setHere } from './here';
import { bringAhead } from './momentAhead';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { orGone } from './gone';
import { shownLang } from './i18n';
import { api, peek, waitingFor, warm } from './api';
import { dropMissing, keepLines, searchLines } from './messagesDb';
import { liveOn, onLive, setLiveToken } from './live';

export type Person = { id: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; artistId?: number; /** Can't be found (see gone.ts). */ gone?: boolean };
export type TrackStats = { plays: number; likes: number; comments: number; reposts: number; reposted: boolean };

export function useTrackStats(id: number | undefined, token: string | null) {
  const [stats, setStats] = useState<TrackStats | null>(id ? peek<TrackStats>(`/api/app/s/track/${id}`, token) || null : null);
  // (An answer about the song before this one isn't this one's.)
  const now = useRef(id); now.current = id;
  const load = () => { if (id) api<TrackStats>(`/api/app/s/track/${id}`, { token }).then((r) => { if (now.current === id) setStats(r); }).catch(() => {}); };
  useEffect(() => { setStats(id ? peek<TrackStats>(`/api/app/s/track/${id}`, token) || null : null); load(); }, [id, token]); // eslint-disable-line react-hooks/exhaustive-deps
  return { stats, setStats, reload: load };
}

/** Fetch someone's profile as a finger touches their name, so it opens ready. */
export function warmPerson(id: number, token: string | null) { warm(`/api/app/people/${id}`, token); warm(`/api/app/s/person/${id}`, token); }

export const toggleRepost = (id: number, on: boolean, token: string | null) => api(`/api/app/s/reposts/${id}`, { method: on ? 'POST' : 'DELETE', token });

// Unread messages: asked when the app opens and comes back, at once when a message arrives (live),
// and every 20 seconds while open when the live connection is down.
let unread = 0;
let token: string | null = null;
const listeners = new Set<() => void>();
const check = () => {
  if (!token) { unread = 0; listeners.forEach((l) => l()); return; }
  const asked = token;
  api<{ unread: number }>('/api/app/s/unread', { token }).then((r) => {
    if (asked !== token) return;
    // Something new came in: fetch the conversations now, so Messages opens with them already there.
    if (r.unread !== unread) { unread = r.unread; listeners.forEach((l) => l()); loadInbox(); }
  }).catch(() => {});
};
setInterval(() => { if (AppState.currentState === 'active' && !liveOn()) check(); }, 20000);
onLive((note) => { if (note.t === 'message' || note.t === 'read' || note.t === 'group') { check(); loadInbox(); } });
export const syncUnread = (next: string | null) => { if (next !== token) { inbox = null; asking = 0; chats.clear(); setHere([]); unread = (next && peek<{ unread: number }>('/api/app/s/unread', next)?.unread) || 0; setTimeout(() => listeners.forEach((l) => l()), 0); } token = next; setLiveToken(next); check(); loadInbox(); here(); };
export const refreshUnread = check;
export const useUnread = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => unread, () => unread);

// Who is writing to you right now, for the Inbox: 'p7' a person, 'g3' a group (with the name of who writes).
// Told every 3 seconds while they write; it goes by itself after 4.5, or when what they wrote arrives.
let writing = new Map<string, string>();
const writingOff = new Map<string, ReturnType<typeof setTimeout>>();
const writingHeard = new Set<() => void>();
const setWriting = (key: string, name: string | null) => {
  const off = writingOff.get(key); if (off) clearTimeout(off);
  writingOff.delete(key);
  if (name !== null) writingOff.set(key, setTimeout(() => setWriting(key, null), 4500));
  if (name === null ? !writing.has(key) : writing.get(key) === name) return;
  writing = new Map(writing); if (name === null) writing.delete(key); else writing.set(key, name);
  writingHeard.forEach((f) => f());
};
onLive((n) => {
  if (n.t === 'typing' && n.from) setWriting('p' + n.from, '');
  else if (n.t === 'group-typing' && n.id) setWriting('g' + n.id, n.name || '');
  else if (n.t === 'message' && n.from) setWriting('p' + n.from, null);
  else if (n.t === 'group' && n.id) setWriting('g' + n.id, null);
});
export const useWriting = () => useSyncExternalStore((f) => { writingHeard.add(f); return () => { writingHeard.delete(f); }; }, () => writing, () => writing);

// Here: told once a minute while the app is on screen, so friends see "Active now".
const here = () => { if (token && AppState.currentState === 'active') { const mine = token; api<{ here?: number[] }>('/api/app/s/here', { method: 'POST', token }).then((r) => { if (mine === token) setHere(r?.here); }).catch(() => {}); } };
/** Asked again now (after Activity status is changed). */
export const askHere = () => here();
setInterval(here, 60000);
AppState.addEventListener('change', (state) => { if (state === 'active') here(); });
/** "Active now", "Active 19m ago"; nothing past `within` hours. */
export function activeLine(a: Active | null | undefined, t: (k: any, v?: any) => string, within = 24) {
  if (!a) return '';
  if (a.now) return t('activeNow');
  return Date.now() - Date.parse(a.at) < within * 36e5 ? t('activeAgo', { ago: ago(a.at) }) : '';
}

/** "2m", "3h", "5d", "2mo", "1y" (like SoundCloud). */
export function ago(at: string) {
  const s = Math.max(0, (Date.now() - new Date(at).getTime()) / 1000);
  const ar = shownLang() === 'ar';
  if (s < 60) return ar ? 'الحين' : 'now';
  if (s < 3600) return Math.floor(s / 60) + (ar ? 'د' : 'm');
  if (s < 86400) return Math.floor(s / 3600) + (ar ? 'س' : 'h');
  if (s < 30 * 86400) return Math.floor(s / 86400) + (ar ? 'ي' : 'd');
  if (s < 365 * 86400) return Math.floor(s / (30 * 86400)) + (ar ? ' شهر' : 'mo');
  return Math.floor(s / (365 * 86400)) + (ar ? ' سنة' : 'y');
}
export const compact = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n));

// Messages kept in memory: the list and each conversation show at once, then refresh behind.
/** Days in a row you both wrote; whether today counts already, and whether you wrote today. */
export type StreakNow = { days: number; today: boolean; mineToday: boolean };
/** Someone here now, or when they were last here (only when both of you show it). */
export type Active = { now: boolean; at: string };
export type Thread = { streak?: StreakNow | null; active?: Active; /** Your last message was read. */ seen?: boolean; /** Marked as unread by you. */ flagged?: boolean; person: Person; body: string; trackId: number | null; at: string; mine: boolean; unread: number; pinned?: boolean; muted?: boolean; media?: 'photo' | 'voice' | 'sticker' | 'video' | 'poll' | null; /** About a story: reply, react or answer. */ story?: string | null; /** Made in the camera for you, not looked at yet: the first sent first. */ moments?: { id: number; at: string; media: Msg['media'] }[] };
/** A story a message is about (id and poster only while the story is still there). */
export type StoryRef = { kind: string; id: number | null; poster: string; video?: boolean; owner: { kind: 'person' | 'artist'; id: number } | null; prompt: string };
export type Msg = { /** Not there yet: going up (`part` of it), waiting for the network, or not taken. `done`: its number, once it has one. */ out?: 'up' | 'waiting' | 'failed'; part?: number; done?: number; /** Kept in your starred ones. */ starred?: boolean; /** Its words were changed after it was sent. */ edited?: boolean; id: number; mine: boolean; body: string; trackId: number | null; at: string; story?: StoryRef | null;
  media?: { kind: 'photo' | 'voice' | 'sticker' | 'video' | 'poll'; /** A poll: what's asked, the answers, how many each has, and yours. */ question?: string; options?: string[]; results?: number[]; total?: number; voted?: number | null; /** Can be looked at once (again: played one more time; first: already looked at). */ once?: boolean; opened?: boolean; again?: boolean; first?: boolean; /** Made in the chat's camera: what's over it, its look, where it sits, its song, and no sound of its own. */ over?: string; filter?: string; layout?: import('../components/StoryLayers').StoryLayout; track?: number; muted?: boolean; url: string; /** A video's first picture. */ poster?: string; w: number; h: number; seconds: number; /** A sticker's own file, to keep it. */ path?: string } | null;
  /** The message it answers (gone: taken back). */ replyTo?: { id: number; mine: boolean; gone: boolean; body: string; trackId: number | null; media: string; /** Whose it is (a group's). */ by?: string } | null;
  reactions?: { emoji: string; mine: boolean }[] };
export type Conversation = { /** Still a request: read without them knowing, until it's accepted. */ request?: boolean; /** Hours until messages here go by themselves (0: they stay). */ timer?: number; streak?: StreakNow | null; active?: Active | null; person: Person | null; messages: Msg[]; blocked: boolean; blockedBy: boolean; seenAt?: string | null; /** The last of yours they've read. */ seen?: { id: number; at: string } | null; safeMode?: boolean; trusted?: boolean; pinned?: boolean; muted?: boolean };
let inbox: Thread[] | null = null; let asking = 0;
const inboxWatchers = new Set<() => void>();
const chats = new Map<number, Conversation>();
// The phone's own copy (its database keeps the server's last answer): Messages and each chat open at
// once, also after a restart and with no connection; the server's answer replaces it a moment later.
export const inboxNow = () => {
  if (!inbox && token) { const kept = peek<{ threads: Thread[]; requests?: number }>('/api/app/s/inbox', token); if (kept?.threads) asking = kept.requests || 0; if (kept?.threads) inbox = kept.threads.map((x) => ({ ...x, person: orGone(x.person) })); }
  return inbox;
};
export const setInbox = (next: Thread[]) => { inbox = next.map((x) => (x.person?.gone ? { ...x, person: orGone(x.person) } : x)); inboxWatchers.forEach((f) => f()); };
// Whether the list couldn't be read at all (nothing kept on the phone either).
let inboxLost = false;
export const useInboxLost = () => useSyncExternalStore((l) => { inboxWatchers.add(l); return () => { inboxWatchers.delete(l); }; }, () => inboxLost, () => inboxLost);
/** The camera's photos and videos waiting to be looked at come onto the phone now, not when they're opened. */
const shotsAhead = (list: Thread[]) => { (async () => { for (const x of (list || []).filter((y) => y.moments?.length && y.person).slice(0, 8)) await bringAhead(x.person.id, x.moments!.slice(0, 3), token); })().catch(() => {}); };
export function loadInbox() {
  if (!token) return Promise.resolve();
  // (Answered after the account was changed: not the one in use now.)
  const mine = token;
  return api<{ threads: Thread[]; requests?: number }>('/api/app/s/inbox', { token }).then((r) => { if (mine !== token) return; inboxLost = false; asking = r.requests || 0; setInbox(r.threads); shotsAhead(r.threads); }).catch(() => { if (mine === token && !inboxNow()) { inboxLost = true; inboxWatchers.forEach((l) => l()); } });
}
export const useInbox = () => useSyncExternalStore((l) => { inboxWatchers.add(l); return () => { inboxWatchers.delete(l); }; }, inboxNow, inboxNow);
/** How many message requests wait. */
export const useAsking = () => useSyncExternalStore((l) => { inboxWatchers.add(l); return () => { inboxWatchers.delete(l); }; }, () => asking, () => asking);
export const chatNow = (id: number) => {
  const had = chats.get(id);
  if (had) return had;
  const kept = token ? peek<Conversation>(`/api/app/s/messages/${id}`, token) : undefined;
  if (kept?.messages) { const c = withWaiting(id, kept); chats.set(id, c); return c; }
  return undefined;
};
/** Messages written with no connection (still on the phone) stay in the chat, marked as on their way. */
export function withWaiting(id: number, c: Conversation): Conversation {
  if (c.person?.gone) c = { ...c, person: orGone(c.person) };
  const waiting = waitingFor(`/api/app/s/messages/${id}`, token);
  if (!waiting.length) return c;
  return { ...c, messages: [...c.messages, ...waiting.map((w) => ({ id: -w.id, mine: true, body: String(w.body?.body || ''), trackId: Number(w.body?.track_id) || null, out: 'waiting' as const, at: new Date(w.at).toISOString() }))] };
}
export const setChat = (id: number, c: Conversation) => { chats.set(id, c.person?.gone ? { ...c, person: orGone(c.person) } : c); keepLines(token, id, c.messages); dropMissing(token, id, c.messages); };
/** What was said, in any chat the phone has. */
export const searchChats = (term: string) => searchLines(token, term);
/** Start loading a conversation before it opens (a finger on the row is enough). */
export function warmChat(id: number) {
  if (!token || chats.has(id)) return; const mine = token;
  api<Conversation>(`/api/app/s/messages/${id}`, { token }).then((c) => { if (mine === token) setChat(id, c); }).catch(() => {});
}
