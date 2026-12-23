// Messages kept on the phone in a table of their own, so the search in Messages looks through what was said
// (not only the last line of each chat), at once and with no connection. Each account's are its own, and go
// with it when it's taken off the phone.
import { database, quietly, sqliteReady } from './db';
import { plain } from './wavesDb';

let made = false;
function db() {
  const d = sqliteReady ? database() : null;
  if (!d) return null;
  if (!made) {
    try {
      d.execSync(`CREATE TABLE IF NOT EXISTS chat_lines (acc TEXT NOT NULL, id INTEGER NOT NULL, person INTEGER NOT NULL, mine INTEGER NOT NULL, words TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (acc, id));
        CREATE INDEX IF NOT EXISTS chat_lines_person ON chat_lines (acc, person, at DESC);`);
      made = true;
    } catch { return null; }
  }
  return d;
}
const accOf = (token: string) => token.slice(-12);
const upTo = new Map<string, number>();

/** Keeps a conversation's lines (only the ones not kept yet are written). */
export function keepLines(token: string | null, person: number, list: { id: number; mine: boolean; body: string; at: string; edited?: boolean }[]) {
  if (!token || !sqliteReady || !list.length) return;
  const acc = accOf(token); const key = acc + person; const last = upTo.get(key) || 0;
  const fresh = list.filter((m) => (m.id > last || m.edited) && m.body);
  const top = Math.max(last, ...list.map((m) => m.id));
  if (!fresh.length) return;
  const ok = quietly((d) => { if (!db()) throw new Error('no table'); d.withTransactionSync(() => { for (const m of fresh) d.runSync('INSERT OR REPLACE INTO chat_lines (acc, id, person, mine, words, body, at) VALUES (?, ?, ?, ?, ?, ?, ?)', acc, m.id, person, m.mine ? 1 : 0, plain(m.body), m.body, m.at); }); });
  if (ok) upTo.set(key, top);
}
/** Taken back (by either side): not found by searching any more. */
export function dropMissing(token: string | null, person: number, list: { id: number }[]) {
  if (!token || !sqliteReady || !list.length) return;
  const ids = list.map((m) => m.id).filter((x) => x > 0); if (!ids.length) return;
  const first = Math.min(...ids); const have = new Set(ids);
  quietly((d) => { if (!db()) return; for (const r of d.getAllSync<{ id: number }>('SELECT id FROM chat_lines WHERE acc = ? AND person = ? AND id >= ?', accOf(token), person, first)) if (!have.has(Number(r.id))) d.runSync('DELETE FROM chat_lines WHERE acc = ? AND id = ?', accOf(token), r.id); });
}
export type Line = { id: number; person: number; mine: boolean; body: string; at: string };
/** Lines with every word typed, the newest first. */
export function searchLines(token: string | null, term: string, limit = 40): Line[] {
  const words = plain(term).split(/\s+/).map((x) => x.replace(/[%_]/g, '')).filter(Boolean).slice(0, 5);
  const d = db();
  if (!d || !token || !words.length) return [];
  try {
    return d.getAllSync<any>(`SELECT id, person, mine, body, at FROM chat_lines WHERE acc = ? ${words.map(() => 'AND words LIKE ?').join(' ')} ORDER BY at DESC LIMIT ?`, accOf(token), ...words.map((x) => '%' + x + '%'), limit)
      .map((r) => ({ id: Number(r.id), person: Number(r.person), mine: Boolean(r.mine), body: r.body, at: r.at }));
  } catch { return []; }
}
export function forgetLines(token: string, person?: number) {
  const acc = accOf(token);
  for (const k of [...upTo.keys()]) if (person ? k === acc + person : k.startsWith(acc)) upTo.delete(k);
  quietly((d) => { if (db()) { if (person) d.runSync('DELETE FROM chat_lines WHERE acc = ? AND person = ?', acc, person); else d.runSync('DELETE FROM chat_lines WHERE acc = ?', acc); } });
}
