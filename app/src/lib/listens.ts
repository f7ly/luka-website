// Your listening, kept on the phone in its own tables: every song you played and for how long, a running
// score for each song, and which songs you play together. Home's rows, what plays next, and Your listening
// all come from here on the spot. Each account has its own; a private session writes nothing.
import { useSyncExternalStore } from 'react';
import { api } from './api';
import { database, quietly, sqliteReady } from './db';
import Storage from './storage';
import { fade, partOf, type Heard, type Listen } from './taste';

let made = false;
function db() {
  const d = sqliteReady ? database() : null;
  if (!d) return null;
  if (!made) {
    try {
      d.execSync(`CREATE TABLE IF NOT EXISTS listens (id INTEGER PRIMARY KEY AUTOINCREMENT, acc INTEGER NOT NULL, track INTEGER NOT NULL, artist INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, seconds INTEGER NOT NULL DEFAULT 0, length INTEGER NOT NULL DEFAULT 0);
        CREATE INDEX IF NOT EXISTS listens_at ON listens (acc, at);
        CREATE TABLE IF NOT EXISTS song_stats (acc INTEGER NOT NULL, track INTEGER NOT NULL, artist INTEGER NOT NULL DEFAULT 0, plays INTEGER NOT NULL DEFAULT 0, skips INTEGER NOT NULL DEFAULT 0, score REAL NOT NULL DEFAULT 0, last INTEGER NOT NULL DEFAULT 0, p0 INTEGER NOT NULL DEFAULT 0, p1 INTEGER NOT NULL DEFAULT 0, p2 INTEGER NOT NULL DEFAULT 0, p3 INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (acc, track));
        CREATE TABLE IF NOT EXISTS song_pairs (acc INTEGER NOT NULL, a INTEGER NOT NULL, b INTEGER NOT NULL, n REAL NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (acc, a, b));`);
      made = true;
    } catch { return null; }
  }
  return d;
}

let version = 0; const watchers = new Set<() => void>();
const changed = () => { version++; watchers.forEach((f) => f()); };
/** Redraws when a song is added to the listening. */
export const useListens = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => version, () => version);

// Without the database (the web, old builds): this run only.
const memory: Listen[] = []; const memoryStats = new Map<number, Heard>();

/** A song was played for this long (called when it changes or stops). */
export function noteListen(acc: number, track: number, artist: number, seconds: number, length: number, at = Date.now()) {
  const s = Math.round(seconds);
  if (s < 3 || !track) return;
  // Heard: half a minute or half the song. Skipped: left within the first quarter (and not nearly at the end).
  const heard = s >= 30 || (length > 0 && s >= length / 2);
  const skipped = !heard && (!length || s < length * 0.25);
  const part = partOf(at);
  const old = memoryStats.get(track);
  const ok = quietly((d) => {
    if (!db()) throw new Error('no tables');
    d.withTransactionSync(() => {
      const was = d.getFirstSync<any>('SELECT score, last FROM song_stats WHERE acc = ? AND track = ?', acc, track);
      const score = (was ? fade(was.score, was.last, at) : 0) + (heard ? 1 : 0);
      d.runSync('INSERT INTO listens (acc, track, artist, at, seconds, length) VALUES (?, ?, ?, ?, ?, ?)', acc, track, artist, at, s, Math.round(length || 0));
      d.runSync(`INSERT INTO song_stats (acc, track, artist, plays, skips, score, last, p0, p1, p2, p3) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(acc, track) DO UPDATE SET artist = excluded.artist, plays = plays + excluded.plays, skips = skips + excluded.skips, score = excluded.score, last = excluded.last, p0 = p0 + excluded.p0, p1 = p1 + excluded.p1, p2 = p2 + excluded.p2, p3 = p3 + excluded.p3`,
        acc, track, artist, heard ? 1 : 0, skipped ? 1 : 0, score, at, ...[0, 1, 2, 3].map((p) => (heard && p === part ? 1 : 0)));
      // Played within the same hour: they go together (nearer in time counts more).
      if (heard) {
        const before = d.getAllSync<{ track: number }>('SELECT track FROM listens WHERE acc = ? AND at > ? AND at < ? AND track != ? AND seconds >= 30 ORDER BY at DESC LIMIT 4', acc, at - 36e5, at, track);
        before.forEach((b, i) => { for (const [x, y] of [[track, b.track], [b.track, track]]) d.runSync('INSERT INTO song_pairs (acc, a, b, n, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(acc, a, b) DO UPDATE SET n = MIN(6, n + excluded.n), at = excluded.at', acc, x, y, 1 / (i + 1), at); });
      }
      if (Math.random() < 0.02) { d.runSync('DELETE FROM listens WHERE at < ?', at - 400 * 864e5); d.runSync('DELETE FROM song_pairs WHERE at < ?', at - 180 * 864e5); }
    });
  });
  if (!ok) {
    memory.push({ track, artist, at, seconds: s });
    const h: Heard = old || { id: track, artist, plays: 0, skips: 0, last: at, score: 0, parts: [0, 0, 0, 0] };
    h.score = fade(h.score, h.last, at) + (heard ? 1 : 0); h.plays += heard ? 1 : 0; h.skips += skipped ? 1 : 0; h.last = at; if (heard) h.parts[part]++;
    memoryStats.set(track, h);
  }
  changed();
}

/** Every song played, with its numbers. */
export function heardSongs(acc: number): Heard[] {
  const d = db();
  if (!d) return [...memoryStats.values()];
  try {
    return d.getAllSync<any>('SELECT * FROM song_stats WHERE acc = ? ORDER BY last DESC LIMIT 3000', acc)
      .map((r) => ({ id: Number(r.track), artist: Number(r.artist), plays: Number(r.plays), skips: Number(r.skips), last: Number(r.last), score: Number(r.score), parts: [r.p0, r.p1, r.p2, r.p3].map(Number) }));
  } catch { return []; }
}
/** Songs you've played around this one, and how often. */
export function playedWith(acc: number, track: number): Map<number, number> {
  const d = db();
  if (!d) return new Map();
  try { return new Map(d.getAllSync<any>('SELECT b, n FROM song_pairs WHERE acc = ? AND a = ? ORDER BY n DESC LIMIT 60', acc, track).map((r) => [Number(r.b), Number(r.n)])); } catch { return new Map(); }
}
export function listensSince(acc: number, from: number): Listen[] {
  const d = db();
  if (!d) return memory.filter((l) => l.at >= from);
  try { return d.getAllSync<any>('SELECT track, artist, at, seconds FROM listens WHERE acc = ? AND at >= ? ORDER BY at', acc, from).map((r) => ({ track: Number(r.track), artist: Number(r.artist), at: Number(r.at), seconds: Number(r.seconds) })); } catch { return []; }
}
/** Clear listening history: gone from the phone too. */
export function forgetListens(acc: number) {
  memory.length = 0; memoryStats.clear();
  quietly((d) => { if (db()) for (const t of ['listens', 'song_stats', 'song_pairs']) d.runSync(`DELETE FROM ${t} WHERE acc = ?`, acc); });
  Storage.setItem('luka.listens.from.' + acc, '1').catch(() => {});
  changed();
}

/** The first time on this phone: what the account played before (the server's counts) fills the scores in,
 *  so Home knows you from the first minute. */
export async function bringListens(acc: number, token: string | null, artistOf: (track: number) => number) {
  if (!acc || !token || !db()) return;
  const key = 'luka.listens.from.' + acc;
  if (await Storage.getItem(key)) return;
  try {
    const r = await api<{ items: { trackId: number; plays: number; at?: string }[] }>('/api/app/x/history', { token });
    quietly((d) => d.withTransactionSync(() => {
      for (const x of r.items || []) {
        const last = Date.parse(x.at || '') || Date.now() - 14 * 864e5; const plays = Math.max(1, Number(x.plays) || 1);
        d.runSync('INSERT OR IGNORE INTO song_stats (acc, track, artist, plays, skips, score, last) VALUES (?, ?, ?, ?, 0, ?, ?)', acc, Number(x.trackId), artistOf(Number(x.trackId)), plays, Math.min(12, plays), last);
      }
    }));
    await Storage.setItem(key, '1');
    changed();
  } catch { /* next time */ }
}
