// What was made in a chat's camera, brought onto the phone before it's opened: it plays the moment it's touched, like a
// story. Bringing it isn't opening it: the one who sent it is told only when it's really looked at.
import { Image } from 'expo-image';
import { api } from './api';
import { forgetFile, keepAhead } from './mediaCache';
import { isDrop, whenBack } from './net';
import type { Msg } from './social';
import { whoNow } from './who';

type Media = NonNullable<Msg['media']>;
export type Ahead = Pick<Media, 'kind' | 'url' | 'poster' | 'w' | 'h' | 'seconds' | 'over' | 'filter' | 'layout' | 'track' | 'muted'> & { /** Looked at one time already. */ first?: boolean };
const DAY = 24 * 36e5;
const had = new Map<string, Ahead>(); const asked = new Set<string>(); const over = new Set<string>(); const closed = new Set<string>();
const keyOf = (id: number) => whoNow() + ':' + id;
const door = (person: number, id: number) => `/api/app/s/more/chat/${person}/open/${id}`;

/** What's known of one already, its files on the phone or on their way. */
export const aheadOf = (id: number): Ahead | undefined => had.get(keyOf(id));

/** Brings these, the first one first. One that can be looked at once has no address in its message: it's asked for. */
export async function bringAhead(person: number, shots: { id: number; media?: Msg['media'] | Ahead }[], token: string | null) {
  const films: { url: string; until: number }[] = []; const pictures: string[] = [];
  const got = await Promise.all(shots.map(async (s) => {
    const k = keyOf(s.id); if (had.has(k) || asked.has(k)) return null; asked.add(k);
    if (s.media?.url) return { k, m: s.media as Ahead };
    // Turned down: not asked for again. The network dropped: next time.
    try { const m = await api<Ahead>(door(person, s.id), { token }); return m?.url ? { k, m } : null; } catch (e) { if (isDrop(e)) asked.delete(k); return null; }
  }));
  for (const x of got) {
    if (!x) continue; had.set(x.k, { ...x.m, kind: x.m.kind || 'photo' });
    if (x.m.kind === 'video') films.push({ url: x.m.url, until: Date.now() + DAY }); else pictures.push(x.m.url);
    for (const p of [x.m.poster, x.m.over]) if (p) pictures.push(p);
  }
  if (pictures.length) Image.prefetch(pictures, 'memory-disk').catch(() => {});
  if (films.length) await keepAhead(films);
}

const drop = (k: string) => { const m = had.get(k); had.delete(k); over.delete(k); closed.delete(k); if (m?.kind === 'video') forgetFile(m.url); };
/** It's being looked at: the one who sent it is told. When it's on the screen already, a network that dropped is waited for. */
export async function openShot(person: number, id: number, token: string | null): Promise<Ahead | null> {
  const k = keyOf(id); const known = had.get(k); closed.delete(k);
  for (let n = 0; ; n++) {
    try {
      const r = await api<Ahead & { last?: boolean }>(door(person, id), { method: 'POST', body: known && !known.first ? { first: true } : {}, token });
      if (r.last) { over.add(k); if (closed.has(k)) drop(k); } else if (known) had.set(k, { ...known, first: true });
      return { ...r, kind: r.kind || 'photo' };
    } catch (e: any) {
      if (n && Number(e?.status) === 410) { over.add(k); if (closed.has(k)) drop(k); return null; } // Told the time before, whose answer was lost.
      if (!known || !isDrop(e) || n > 20) throw e;
      await new Promise<void>((ok) => { whenBack(ok, n); });
    }
  }
}
/** The viewer closed: one that can't be looked at again leaves the phone. */
export function shotClosed(id: number) { const k = keyOf(id); closed.add(k); if (over.has(k)) drop(k); }
