// Following people, one answer for the whole app: follow someone from a wave, their profile, a list
// or your activity, and every other screen shows it at once (like Instagram). Screens still get
// "following" from the server; once you've followed or unfollowed someone here, this answer wins.
import { useSyncExternalStore } from 'react';
import { api, ApiError } from './api';

const known = new Map<number, boolean>();
const watchers = new Set<() => void>();
let version = 0;
const bump = () => { version++; watchers.forEach((f) => f()); };

/** Re-draws the screen when anyone is followed or unfollowed. */
export const usePeopleFollows = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => version, () => version);

/** Whether you follow this person: your latest choice here, or what the server said. */
export const followsPerson = (id: number, fromServer?: boolean) => (known.has(id) ? Boolean(known.get(id)) : Boolean(fromServer));

/** Follow or unfollow: shows at once everywhere, goes to the server behind (or waits for the connection). */
export async function followPerson(id: number, on: boolean, token: string | null) {
  if (!id) return;
  const before = known.get(id);
  known.set(id, on); bump();
  try {
    await api(`/api/app/people/${id}/follow`, { method: on ? 'PUT' : 'DELETE', token });
  } catch (problem) {
    // Turned down by the server (blocked, signed out): back as it was.
    if (problem instanceof ApiError) { if (before === undefined) known.delete(id); else known.set(id, before); bump(); }
    throw problem;
  }
}

/** Signing out or switching accounts: start over. */
export function forgetFollows() { known.clear(); bump(); }
