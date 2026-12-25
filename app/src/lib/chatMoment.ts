// What's made in the chat's camera goes up here after its screen has closed: the chat shows it at once,
// faded, until it's there. A dropped connection waits for the network and carries on.
import { useSyncExternalStore } from 'react';
import type { StoryLayout } from '../components/StoryLayers';
import { api } from './api';
import { isDrop, whenBack } from './net';
import type { Msg } from './social';
import { frontOf } from './videoFront';
import { put } from './waveUpload';
import { whoNow } from './who';

export type ChatTo = { id: number; group: boolean; name: string; face: string };
/** Looked at once, played one more time, or kept in the chat. */
export type Stay = 'replay' | 'once' | 'keep';
export type Moment = { kind: 'photo' | 'video'; uri: string; poster?: string; /** What's written and drawn over a video. */ over?: string; w: number; h: number; seconds: number; filter?: string; layout?: StoryLayout | null; track?: number | null; muted?: boolean };

const NONE: Msg[] = []; const going = new Map<string, Msg[]>(); const watchers = new Set<() => void>(); const landed = new Map<string, Set<() => void>>();
const keyOf = (to: { id: number; group: boolean }) => whoNow() + (to.group ? ':g' : ':p') + to.id;
const set = (key: string, change: (l: Msg[]) => Msg[]) => { going.set(key, change(going.get(key) || NONE)); watchers.forEach((f) => f()); };
/** What is still going up in this chat. */
export const useGoing = (id: number, group: boolean) => { const key = keyOf({ id, group }); return useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => going.get(key) || NONE, () => NONE); };
/** Told each time one is there. */
export function onLanded(id: number, group: boolean, f: () => unknown) { const key = keyOf({ id, group }); const all = landed.get(key) || new Set(); landed.set(key, all); const mine = () => { f(); }; all.add(mine); return () => { all.delete(mine); }; }

const steady = async <R,>(run: () => Promise<R>, tried = 0): Promise<R> => { try { return await run(); } catch (e) { if (tried > 4 || !isDrop(e)) throw e; await new Promise<void>((ok) => { whenBack(ok, tried); }); return steady(run, tried + 1); } };
async function up(uri: string, ext: 'jpg' | 'png' | 'mp4' | 'mov', token: string | null) {
  const type = { jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', mov: 'video/quicktime' }[ext];
  const film = ext === 'mp4' || ext === 'mov' ? await frontOf(uri) : null;
  try { return await steady(async () => { const slot = await api<{ url: string; path: string }>('/api/app/s/message-upload', { method: 'POST', body: { ext }, token }); await put(slot.url, { uri: film?.uri || uri, type }, () => {}); return slot.path; }); } finally { film?.done(); }
}
/** The message a moment becomes. */
export const mediaOf = (m: Moment, files: { path: string; poster?: string; over?: string }, stay: Stay) => ({
  kind: m.kind, ...files, w: m.w, h: m.h, seconds: m.seconds, ...(m.filter ? { filter: m.filter } : {}), ...(m.layout ? { layout: m.layout } : {}), ...(m.track ? { track: m.track } : {}), ...(m.muted ? { muted: true } : {}),
  ...(stay === 'keep' ? {} : { once: true, ...(stay === 'replay' ? { again: true } : {}) }),
});
export async function sendMoments(to: ChatTo, list: Moment[], stay: Stay, token: string | null, onFail: (words: string) => void) {
  const key = keyOf(to); const now = Date.now();
  const shown = list.map((m, i): Msg & { note: string; by: any } => ({ id: -now - i - Math.random(), mine: true, body: '', trackId: null, at: new Date().toISOString(), note: '', by: { id: 0, name: '', avatar: '' }, media: { ...mediaOf(m, { path: '' }, stay), url: m.uri, poster: m.poster, over: m.over } as any }));
  set(key, (l) => [...l, ...shown]);
  for (let i = 0; i < list.length; i += 1) {
    const m = list[i];
    try {
      const [path, poster, over] = await Promise.all([up(m.uri, m.kind === 'photo' ? 'jpg' : /\.mov($|\?|#)/i.test(m.uri) ? 'mov' : 'mp4', token), m.poster ? up(m.poster, 'jpg', token) : undefined, m.over ? up(m.over, 'png', token) : undefined]);
      await steady(() => api(to.group ? `/api/app/s/groups/${to.id}` : `/api/app/s/messages/${to.id}`, { method: 'POST', body: { body: '', media: mediaOf(m, { path, ...(poster ? { poster } : {}), ...(over ? { over } : {}) }, stay) }, token }));
      await Promise.all([...(landed.get(key) || [])].map((f) => f()));
    } catch (e: any) { onFail(e?.message || ''); }
    set(key, (l) => l.filter((x) => x.id !== shown[i].id));
  }
}
