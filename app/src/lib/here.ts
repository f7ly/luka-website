// Who is here now, for the green dot on people's pictures. The server says who (people who have written to you, with Activity
// status on for both of you, and nobody limited or blocked); it's asked once a minute, together with saying you're here.
import { useSyncExternalStore } from 'react';

let now = new Set<number>(); const heard = new Set<() => void>();
const watch = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
const tell = () => { heard.forEach((f) => f()); };
/** Everyone who's here. */
export function setHere(ids: unknown) {
  if (!Array.isArray(ids)) return; const next = new Set(ids.map(Number).filter(Boolean));
  if (next.size === now.size && [...next].every((x) => now.has(x))) return;
  now = next; tell();
}
export const useHere = (id?: number | null) => useSyncExternalStore(watch, () => Boolean(id) && now.has(Number(id)), () => false);
