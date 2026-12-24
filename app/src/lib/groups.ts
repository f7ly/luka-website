// Group chats: the list for Messages (kept, so it's there at once) and one group's page.
import { useSyncExternalStore } from 'react';
import { api, peek } from './api';
import { onLive } from './live';
import type { Msg, Person } from './social';

export type GroupRow = { id: number; name: string; count: number; faces: { name: string; avatar: string }[]; names: string[]; muted: boolean; at: string; unread: number;
  last: { mine: boolean; by: string; body: string; note: string; media: string; song: boolean } | null };
export type GroupMsg = Msg & { by: { id: number; name: string; avatar: string }; note: string };
export type GroupPage = { timer?: number; read?: { id: number; at: string }[]; group: { admins?: number[]; /** You own it, or help run it. */ runs?: boolean; id: number; name: string; mine: boolean; muted: boolean; owner: number | null; people: Person[] }; messages: GroupMsg[] };

let rows: GroupRow[] | null = null; let token: string | null = null;
const heard = new Set<() => void>();
const set = (next: GroupRow[] | null) => { rows = next; heard.forEach((f) => f()); };
export function loadGroups(as: string | null) {
  if (as !== token) { token = as; set(as ? peek<{ groups: GroupRow[] }>('/api/app/s/groups', as)?.groups || null : null); }
  if (!as) return Promise.resolve();
  return api<{ groups: GroupRow[] }>('/api/app/s/groups', { token: as }).then((r) => { if (as === token) set(r.groups || []); }).catch(() => {});
}
onLive((note) => { if ((note.t === 'group' || (note.t === 'read' && note.group)) && token) loadGroups(token); });
/** One of them changed here first; the server is told by whoever calls. */
export const patchGroup = (id: number, change: Partial<GroupRow> | null) => { if (rows) set(change ? rows.map((g) => (g.id === id ? { ...g, ...change } : g)) : rows.filter((g) => g.id !== id)); };
export const useGroups = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => rows, () => rows);
/** Its name, or who is in it. */
export const groupTitle = (g: { name: string; names?: string[]; people?: Person[] }, me = 0) => g.name || (g.names || (g.people || []).filter((p) => p.id !== me).map((p) => p.name)).slice(0, 3).join('، ') || 'LuKa';
/** "Sara added Omar", the way you'd say it about yourself or someone else. */
export function groupNote(t: (k: any, v?: any) => string, note: string, mine: boolean, name: string, body: string) {
  const v = { name, who: body, to: body };
  if (note === 'made') return t(mine ? 'youMade' : 'groupMade', v);
  if (note === 'added') return t(mine ? 'youAdded' : 'groupAdded', v);
  if (note === 'joined') return t('noteJoined', v);
  if (note === 'left') return t('groupLeft', v);
  if (note === 'removed') return t(mine ? 'youRemoved' : 'groupRemoved', v);
  return body ? t(mine ? 'youNamed' : 'groupNamed', v) : t(mine ? 'youUnnamed' : 'groupUnnamed', v);
}
