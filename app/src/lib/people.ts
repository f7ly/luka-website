// Following people, one answer for the whole app: follow someone from a wave, their profile, a list
// or your activity, and every other screen shows it at once (like Instagram). Screens still get
// "following" from the server; once you've followed or unfollowed someone here, this answer wins.
import { useSyncExternalStore } from 'react';
import { api, ApiError } from './api';

const known = new Map<number, boolean>();
// Private accounts you asked to follow, waiting for their answer.
const asked = new Map<number, boolean>();
/** Whether you asked to follow this private account and it hasn't answered yet. */
export const askedPerson = (id: number, fromServer?: boolean) => (asked.has(id) ? Boolean(asked.get(id)) : Boolean(fromServer));
export const noteAsked = (id: number, on: boolean) => { asked.set(id, on); if (on) known.set(id, false); bump(); };
const watchers = new Set<() => void>();
let version = 0;
const bump = () => { version++; watchers.forEach((f) => f()); };

/** Re-draws the screen when anyone is followed or unfollowed. */
export const usePeopleFollows = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => version, () => version);

// Your own "Following" number moves on the phone the moment you tap; the server's answer follows.
const movers = new Set<(by: number) => void>();
export const onFollowMoved = (f: (by: number) => void) => { movers.add(f); return () => { movers.delete(f); }; };
export const followMoved = (by: number) => movers.forEach((f) => f(by));

/** Whether you follow this person: your latest choice here, or what the server said. */
export const followsPerson = (id: number, fromServer?: boolean) => (known.has(id) ? Boolean(known.get(id)) : Boolean(fromServer));

/** Follow or unfollow (true when a private account was asked and has yet to answer): shows at once everywhere, goes to the server behind (or waits for the connection). */
export async function followPerson(id: number, on: boolean, token: string | null): Promise<boolean> {
  if (!id) return false;
  const before = known.get(id);
  const by = asked.get(id) ? 0 : on ? 1 : -1;
  if (by) followMoved(by);
  known.set(id, on); asked.set(id, false); bump();
  try {
    const r = await api<{ requested?: boolean }>(`/api/app/people/${id}/follow`, { method: on ? 'PUT' : 'DELETE', token });
    if (r?.requested) { if (by) followMoved(-by); noteAsked(id, true); return true; }
    return false;
  } catch (problem) {
    // Turned down by the server (blocked, signed out): back as it was.
    if (problem instanceof ApiError) { if (by) followMoved(-by); if (before === undefined) known.delete(id); else known.set(id, before); bump(); }
    throw problem;
  }
}

/** Signing out or switching accounts: start over. */
export function forgetFollows() { known.clear(); asked.clear(); bump(); }
