// Which account is in use on this phone, for what's kept on it by itself (drafts, posts on their way, searches): each
// account sees its own. Told by AccountProvider.
import Storage from './storage';

let now = 0;
const watchers = new Set<() => void>();
export const whoNow = () => now;
export const onWho = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
/** `quiet`: while drawing; the ones watching are told after (tellWho). */
export const setWho = (id: number, quiet = false) => { const was = now; now = Number(id) || 0; if (!quiet && was !== now) tellWho(); };
export const tellWho = () => watchers.forEach((f) => f());
/** What was kept before each account had its own (no owner written) belongs to one account only: the first one added on this phone,
 *  as the server remembers it. Until that's known it's shown to nobody; it's never thrown away. */
type First = { id: number; /** When that account was made. */ since: number };
const FIRST = 'luka.firstAccount';
let first: First | null = null; let told: () => void = () => {};
const known = new Promise<void>((ok) => { told = ok; });
const take = (f: First) => { first = f; told(); tellWho(); };
/** What the phone wrote down the last time. */
export const readFirst = async () => { try { const f = JSON.parse((await Storage.getItem(FIRST)) || 'null'); if (f?.id && !first) take(f); } catch { /* asked for again */ } };
/** The server's answer: written down the first time, and never changed by an account added later. */
export const setFirst = async (id: number, since?: string | null) => {
  await readFirst(); if (first || !Number(id)) return;
  take({ id: Number(id), since: Date.parse(since || '') || 0 });
  await Storage.setItem(FIRST, JSON.stringify(first)).catch(() => {});
};
export const firstNow = () => first?.id || 0;
/** Waits until it's known, or for a moment. */
export const firstKnown = (longest = 8000) => (first ? Promise.resolve() : Promise.race([known, new Promise<void>((ok) => { setTimeout(ok, longest); })]));
/** Whether something with no owner written, kept at this time, is this account's (never one made after it). */
export const isOld = (at?: number | string | null) => { const when = typeof at === 'number' ? at : Date.parse(at || ''); return Boolean(now && first?.id === now && !(when && when < first.since)); };
export const isMine = (x: { owner?: number } | null | undefined, at?: number | string | null) => (x?.owner ? x.owner === now : isOld(at));
