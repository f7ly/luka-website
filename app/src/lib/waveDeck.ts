// What's sounding in the wave on screen, for the panel of its song: the panel has no player of its own, it shows and moves this one.
import { useSyncExternalStore } from 'react';

export type Deck = {
  waveId: number;
  /** Seconds: where it is and how long it is (the clip, for its own sound; the song, when it's made with one). */
  at: () => number; length: () => number;
  /** A finger is on the line, moves it, and lifts. */
  grab: () => void; move: (sec: number) => void; drop: (sec: number) => void;
  /** The panel is up: a song goes on past the clip's end instead of starting over. Down again, it falls back in step when the clip next starts over. */
  hold: (on: boolean) => void;
};
let deck: Deck | null = null; const watchers = new Set<() => void>();
export const setDeck = (d: Deck) => { deck = d; watchers.forEach((w) => w()); return () => { if (deck === d) { deck = null; watchers.forEach((w) => w()); } }; };
export const useDeck = (waveId: number) => { const d = useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => deck, () => deck); return d?.waveId === waveId ? d : null; };

/** Whether that wave is held, and the way to hold it or let it go. */
export type Playing = { waveId: number; paused: boolean; set: (paused: boolean) => void };
let playing: Playing | null = null;
export const setPlaying = (p: Playing) => { playing = p; watchers.forEach((w) => w()); return () => { if (playing === p) playing = null; }; };
export const usePlaying = (waveId: number) => { const p = useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => playing, () => playing); return p?.waveId === waveId ? p : null; };
