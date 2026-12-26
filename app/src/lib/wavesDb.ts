// Waves kept on the phone in their own tables (SQLite): every wave this account has seen, once each,
// the three tabs' lists as they were left, and which waves were watched. The Waves tab, a profile
// opened for the first time and search all show from here on the spot, then the server's answer takes
// over. Builds without SQLite (and the web) work as before, from memory.
import { database, quietly, sqliteReady } from './db';
import type { Wave } from './waves';

/** An account's rows are its own (what's liked, saved or visible differs between accounts). */
export const accOf = (token?: string | null) => (token ? token.slice(-12) : '-');

let made = false;
function db() {
  const d = sqliteReady ? database() : null;
  if (!d) return null;
  if (!made) {
    try {
      d.execSync(`CREATE TABLE IF NOT EXISTS waves (acc TEXT NOT NULL, id INTEGER NOT NULL, who TEXT NOT NULL, words TEXT NOT NULL DEFAULT '', data TEXT NOT NULL, made TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, PRIMARY KEY (acc, id));
        CREATE INDEX IF NOT EXISTS waves_who ON waves (acc, who, made DESC);
        CREATE INDEX IF NOT EXISTS waves_at ON waves (at);
        CREATE TABLE IF NOT EXISTS wave_lists (acc TEXT NOT NULL, tab TEXT NOT NULL, pos INTEGER NOT NULL, wave_id INTEGER NOT NULL, PRIMARY KEY (acc, tab, pos));
        CREATE TABLE IF NOT EXISTS wave_seen (acc TEXT NOT NULL, wave_id INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (acc, wave_id));`);
      made = true;
    } catch { return null; }
  }
  return d;
}

const whoOf = (w: Wave) => (w.author?.artistId ? 'artist:' + w.author.artistId : 'person:' + w.author?.id);
// Accents, tashkeel and the shapes of alef and ya don't matter when searching.
export const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u065f\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
const wordsOf = (w: Wave) => plain([w.title, w.caption, ...(w.tags || []).map((x) => '#' + x), w.author?.name, w.author?.username, w.location].filter(Boolean).join(' '));

// Written together a moment later, so taking in a page never holds up the screen.
const waiting = new Map<string, { acc: string; w: Wave }>();
let timer: ReturnType<typeof setTimeout> | null = null;
let written = 0;
function write() {
  timer = null;
  const rows = [...waiting.values()]; waiting.clear();
  quietly((d) => {
    if (!db()) return;
    d.withTransactionSync(() => {
      const now = Date.now();
      for (const { acc, w } of rows) d.runSync('INSERT OR REPLACE INTO waves (acc, id, who, words, data, made, at) VALUES (?, ?, ?, ?, ?, ?, ?)', acc, Number(w.id), whoOf(w), wordsOf(w), JSON.stringify(w), w.at || '', now);
      if ((written += rows.length) > 200) {
        written = 0;
        d.runSync('DELETE FROM waves WHERE at < (SELECT at FROM waves ORDER BY at DESC LIMIT 1 OFFSET 3000)');
        d.runSync('DELETE FROM wave_seen WHERE at < ?', now - 30 * 864e5);
      }
    });
  });
}
/** Takes in the waves of any answer from the server. */
export function keepWaves(token: string | null | undefined, list: unknown) {
  if (!sqliteReady || !Array.isArray(list)) return;
  const acc = accOf(token);
  for (const w of list as Wave[]) if (w && Number(w.id) && w.author && typeof w.video === 'string') waiting.set(acc + w.id, { acc, w });
  if (waiting.size && !timer) timer = setTimeout(write, 600);
}

/** A tab's list as it is now, for the next time the app opens. */
export function keepList(token: string | null | undefined, tab: string, list: Wave[]) {
  if (!sqliteReady) return;
  keepWaves(token, list);
  const acc = accOf(token); const ids = list.slice(0, 60).map((w) => Number(w.id));
  quietly((d) => {
    if (!db()) return;
    d.withTransactionSync(() => {
      d.runSync('DELETE FROM wave_lists WHERE acc = ? AND tab = ?', acc, tab);
      ids.forEach((id, i) => d.runSync('INSERT INTO wave_lists (acc, tab, pos, wave_id) VALUES (?, ?, ?, ?)', acc, tab, i, id));
    });
  });
}
const read = (rows: { data: string }[]) => rows.flatMap((r) => { try { return [JSON.parse(r.data) as Wave]; } catch { return []; } });
/** That list again; For You leaves out the ones already watched, unless that leaves nothing. */
export function keptList(token: string | null | undefined, tab: string): Wave[] {
  const d = db();
  if (!d) return [];
  try {
    const acc = accOf(token);
    const all = (fresh: boolean) => read(d.getAllSync<{ data: string }>(`SELECT w.data FROM wave_lists l JOIN waves w ON w.acc = l.acc AND w.id = l.wave_id ${fresh ? 'LEFT JOIN wave_seen s ON s.acc = l.acc AND s.wave_id = l.wave_id' : ''} WHERE l.acc = ? AND l.tab = ? ${fresh ? 'AND s.wave_id IS NULL' : ''} ORDER BY l.pos LIMIT 30`, acc, tab));
    const unseen = tab === 'foryou' ? all(true) : [];
    return unseen.length ? unseen : all(false);
  } catch { return []; }
}
/** Watched on this phone. */
export function noteWaveSeen(token: string | null | undefined, id: number) {
  quietly((d) => { if (db()) d.runSync('INSERT OR REPLACE INTO wave_seen (acc, wave_id, at) VALUES (?, ?, ?)', accOf(token), id, Date.now()); });
}
/** Which of these were watched on this phone. */
export function seenOf(token: string | null | undefined, ids: number[]): Set<number> {
  const d = db();
  if (!d || !ids.length) return new Set();
  const list = ids.slice(0, 400);
  try { return new Set(d.getAllSync<{ wave_id: number }>(`SELECT wave_id FROM wave_seen WHERE acc = ? AND wave_id IN (${list.map(() => '?').join(',')})`, accOf(token), ...list).map((r) => Number(r.wave_id))); } catch { return new Set(); }
}
/** Someone's waves the phone has (their profile opens with these the first time). */
export function wavesBy(token: string | null | undefined, kind: 'person' | 'artist', id: number): Wave[] {
  const d = db();
  if (!d) return [];
  try { return read(d.getAllSync<{ data: string }>('SELECT data FROM waves WHERE acc = ? AND who = ? ORDER BY made DESC LIMIT 60', accOf(token), kind + ':' + id)); } catch { return []; }
}
/** One wave, if the phone has it. */
export function waveById(token: string | null | undefined, id: number): Wave | null {
  const d = db();
  if (!d) return null;
  try { const r = d.getFirstSync<{ data: string }>('SELECT data FROM waves WHERE acc = ? AND id = ?', accOf(token), id); return r ? JSON.parse(r.data) : null; } catch { return null; }
}
/** Waves on the phone whose caption, title, hashtags or maker have every word typed. */
export function searchWavesLocal(token: string | null | undefined, term: string, limit = 24): Wave[] {
  const d = db(); const words = plain(term).split(/\s+/).map((x) => x.replace(/[%_]/g, '')).filter(Boolean).slice(0, 5);
  if (!d || !words.length) return [];
  try { return read(d.getAllSync<{ data: string }>(`SELECT data FROM waves WHERE acc = ? ${words.map(() => 'AND words LIKE ?').join(' ')} ORDER BY made DESC LIMIT ?`, accOf(token), ...words.map((x) => '%' + x + '%'), limit)); } catch { return []; }
}
// The lists on screen lose it as well.
let told: (gone: (w: Wave) => boolean) => void = () => {};
export const whenDropped = (f: typeof told) => { told = f; };
/** Deleted, hidden or no longer there: gone from the phone too. */
export function dropWave(id: number) {
  told((w) => w.id === id);
  for (const k of [...waiting.keys()]) if (waiting.get(k)?.w.id === id) waiting.delete(k);
  quietly((d) => { if (db()) { d.runSync('DELETE FROM waves WHERE id = ?', id); d.runSync('DELETE FROM wave_lists WHERE wave_id = ?', id); } });
}
/** Everything kept from one person (you blocked them). */
export function dropWavesBy(kind: 'person' | 'artist', id: number) { for (const [k, v] of [...waiting]) if (whoOf(v.w) === kind + ':' + id) waiting.delete(k); told((w) => whoOf(w) === kind + ':' + id); quietly((d) => { if (db()) d.runSync('DELETE FROM waves WHERE who = ?', kind + ':' + id); }); }
/** An account taken off this phone: its waves go with it. */
export function forgetWaves(token: string) {
  const acc = accOf(token);
  for (const [k, v] of waiting) if (v.acc === acc) waiting.delete(k);
  quietly((d) => { if (db()) for (const table of ['waves', 'wave_lists', 'wave_seen']) d.runSync(`DELETE FROM ${table} WHERE acc = ?`, acc); });
}
