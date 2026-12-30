// Notes (a few words over someone's picture for a day): yours, and your friends'.
import { useSyncExternalStore } from 'react';
import { api, peek } from './api';

export type Note = { body: string; trackId: number | null; at: string; until: string; audience?: 'friends' | 'close' };
export type NoteOf = Note & { person: { id: number; artistId?: number; name: string; username: string; avatar: string; verified?: boolean } };
type All = { mine: Note | null; notes: NoteOf[] };
const NONE: All = { mine: null, notes: [] };
let all: All = NONE; let of = ''; const heard = new Set<() => void>();
const set = (next: All) => { all = next; heard.forEach((f) => f()); };
const fresh = (n?: Note | null) => Boolean(n && Date.parse(n.until) > Date.now());
export const useNotes = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => all, () => all);
export function loadNotes(token: string | null) {
  if (!token) { of = ''; set(NONE); return; }
  if (of !== token) { of = token; const kept = peek<All>('/api/app/w/notes', token); set(kept ? { mine: fresh(kept.mine) ? kept.mine : null, notes: (kept.notes || []).filter(fresh) } : NONE); }
  api<All>('/api/app/w/notes', { token }).then((r) => { if (of === token) set({ mine: r.mine || null, notes: r.notes || [] }); }).catch(() => {});
}
export async function saveNote(token: string | null, note: { body: string; trackId: number | null; audience: string }) { const r = await api<{ note: Note }>('/api/app/w/notes', { method: 'PUT', body: note, token }); if (of === (token || '')) set({ ...all, mine: r.note }); }
export async function dropNote(token: string | null) { const was = all; set({ ...all, mine: null }); try { await api('/api/app/w/notes', { method: 'DELETE', token }); } catch (e) { if (of === (token || '')) set(was); throw e; } }
