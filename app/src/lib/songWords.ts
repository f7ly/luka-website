// A song's words and when each is sung: kept once read, for the player and the song of the day.
import { useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { syncedLines } from './sungLines';

export type SongText = { lyrics: string; story: string };
const cache = new Map<number, SongText>();
const given = new Set<number>();
/** A private song's words come with its link, and only there. */
export function keepWords(id: number, words: SongText) { cache.set(id, words); given.add(id); }
const changed = new Set<() => void>();
/** Just saved here: the player has them at once. */
export function newLyrics(id: number, lyrics: string) { cache.set(id, { lyrics, story: cache.get(id)?.story || '' }); changed.forEach((f) => f()); }
/** `id` 0: nothing to read yet. */
export function useSongText(id: number) {
  const [got, setGot] = useState<{ id: number; words: SongText } | null>(null);
  useEffect(() => {
    if (!id || given.has(id)) return undefined;
    let live = true;
    api<SongText>(`/api/app/x/track/${id}`).then((words) => { cache.set(id, words); if (live) setGot({ id, words }); }).catch(() => {});
    return () => { live = false; };
  }, [id]);
  const [, look] = useState(0);
  useEffect(() => { const f = () => { setGot(null); look((n) => n + 1); }; changed.add(f); return () => { changed.delete(f); }; }, []);
  const words = (got?.id === id ? got.words : cache.get(id)) || null; const lyrics = words?.lyrics || '';
  const synced = useMemo(() => (lyrics ? syncedLines(lyrics) : null), [lyrics]);
  return { words, synced };
}
