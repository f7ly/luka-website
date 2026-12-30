// Messages on their way, of two or a group: each shows in its chat at once with how it's doing (how much has gone, waiting for the
// network, not sent) and carries on after the chat is closed. A dropped connection waits and goes on by itself; what the server
// turned down stays, to try again or leave.
import { useSyncExternalStore } from 'react';
import { isDrop, whenBack } from './net';
import type { Msg } from './social';
import { trip, type Trip } from './waveUpload';
import { whoNow } from './who';

export type Place = { id: number; group: boolean };
export type Steps = {
  /** Files going up first: what the message carries. It's asked again only if it didn't finish. */ make?: (tell: (part: number) => void, go: Trip) => Promise<object | null>;
  /** The message itself: its number, or that the phone keeps it until there's a connection. */ post: (extra: object | null) => Promise<any>;
  /** Not taken: why. */ onFail?: (words: string) => void;
};
type Job = { msg: Msg; steps: Steps; go: Trip | null; extra?: object | null; posting: boolean; off: (() => void) | null; cut: boolean };

const NONE: Msg[] = []; const jobs = new Map<string, Job[]>(); const shown = new Map<string, Msg[]>(); const heard = new Set<() => void>(); const landed = new Map<string, Set<() => unknown>>(); const lines = new Map<string, Promise<void>>();
const keyOf = (to: Place) => whoNow() + (to.group ? ':g' : ':p') + to.id;
const draw = (key: string) => { shown.set(key, (jobs.get(key) || []).map((j) => j.msg)); heard.forEach((f) => f()); };
const mark = (key: string, j: Job, x: Partial<Msg>) => { j.msg = { ...j.msg, ...x }; draw(key); };
const drop = (key: string, j: Job) => { jobs.set(key, (jobs.get(key) || []).filter((x) => x !== j)); draw(key); };

/** What's on its way in this chat. */
export const useGoing = (id: number, group: boolean) => { const key = keyOf({ id, group }); return useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => shown.get(key) || NONE, () => NONE); };
/** Told each time one is there (the chat reads itself again). */
export function onLanded(id: number, group: boolean, f: () => unknown) { const key = keyOf({ id, group }); const all = landed.get(key) || new Set(); landed.set(key, all); const mine = () => f(); all.add(mine); return () => { all.delete(mine); }; }
/** One is being handed over this moment: a list read now may or may not have it. */
export const handing = (to: Place) => (jobs.get(keyOf(to)) || []).some((j) => j.posting);

/** What a message was called and looked like here before it had a number, so nothing jumps when it gets one. */
const before = new Map<number, { key: string; url?: string; poster?: string }>();
export const wasHere = (id: number) => before.get(id);

async function carry(key: string, j: Job) {
  for (let tried = 0; ; tried += 1) {
    const go = trip(); j.go = go;
    try {
      if (j.extra === undefined) { mark(key, j, { out: 'up', part: j.steps.make ? 0 : undefined }); j.extra = j.steps.make ? await go.race(j.steps.make((part) => { go.moved(); if (!j.cut) mark(key, j, { part }); }, go)) : null; }
      if (j.cut) return;
      j.posting = true; mark(key, j, { out: 'up', part: undefined });
      const r = await go.race(j.steps.post(j.extra)); go.end();
      const id = Number(r?.id) || 0;
      if (id) { before.set(id, { key: 'w' + j.msg.id, url: j.msg.media?.url, poster: j.msg.media?.poster }); mark(key, j, { done: id }); }
      await Promise.all([...(landed.get(key) || [])].map(async (f) => { try { await f(); } catch { /* read again by itself */ } }));
      j.posting = false;
      // It stays under the one from the server for a moment, never seen twice (see `done`).
      if (id) setTimeout(() => drop(key, j), 3000); else drop(key, j);
      return;
    } catch (e: any) {
      go.end(); j.posting = false;
      if (j.cut) return;
      if ((go.why !== 'stuck' && !isDrop(e)) || tried >= 12) { j.extra = undefined; mark(key, j, { out: 'failed', part: undefined }); j.steps.onFail?.(isDrop(e) ? '' : e?.message || ''); return; }
      mark(key, j, { out: 'waiting', part: undefined });
      await new Promise<void>((ok) => { const off = whenBack(ok, Math.min(tried, 3)); j.off = () => { off(); ok(); }; }); j.off = null;
      if (j.cut) return;
    }
  }
}
// Files go one after another, so they arrive in the order they were picked; words don't wait for them.
const begin = (key: string, j: Job) => { if (!j.steps.make) return carry(key, j); const next = (lines.get(key) || Promise.resolve()).then(() => (j.cut ? undefined : carry(key, j))); lines.set(key, next); return next; };

/** Sends it. `msg` is how it looks until it's there (its number is below zero). */
export function sendOut(to: Place, msg: Msg, steps: Steps) { const key = keyOf(to); const j: Job = { msg: { ...msg, out: 'up', ...(steps.make ? { part: 0 } : {}) }, steps, go: null, posting: false, off: null, cut: false }; jobs.set(key, [...(jobs.get(key) || []), j]); draw(key); return begin(key, j); }
/** One that wasn't sent: once more. */
export function sendAgain(to: Place, id: number) { const key = keyOf(to); const j = (jobs.get(key) || []).find((x) => x.msg.id === id); if (j?.msg.out !== 'failed') return; mark(key, j, { out: 'up', part: j.steps.make ? 0 : undefined }); begin(key, j); }
/** Stops it, or takes away one that wasn't sent. */
export function letGo(to: Place, id: number) { const key = keyOf(to); const j = (jobs.get(key) || []).find((x) => x.msg.id === id); if (!j || j.posting || j.msg.done) return; j.cut = true; j.go?.stop('cancelled'); j.off?.(); drop(key, j); }
/** What a chat shows: what the server has, then what's on its way and isn't in it yet. */
export const withGoing = <M extends Msg>(have: M[], going: Msg[]): M[] => { const has = new Set(have.map((m) => m.id)); return [...have, ...(going.filter((m) => !m.done || !has.has(m.done)) as M[])]; };
