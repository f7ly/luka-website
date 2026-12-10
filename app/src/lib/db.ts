// The phone's own database, like big apps keep (SQLite, in WAL mode so reads never wait for writes).
// It holds what the server last answered for each screen (so any screen opens at once, even after a
// restart or with no connection) and the outbox of things done offline. Builds made before SQLite was
// added simply don't have it: everything then falls back to the old storage and keeps working.
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

type Db = {
  execSync(sql: string): void;
  runSync(sql: string, ...params: any[]): { lastInsertRowId: number; changes: number };
  getFirstSync<T>(sql: string, ...params: any[]): T | null;
  getAllSync<T>(sql: string, ...params: any[]): T[];
  withTransactionSync(fn: () => void): void;
};

export const sqliteReady = Platform.OS !== 'web' && Boolean(requireOptionalNativeModule('ExpoSQLite'));

// Each step brings an older database up to date; the number is kept in the file itself.
const STEPS: string[] = [
  `CREATE TABLE IF NOT EXISTS answers (key TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS answers_at ON answers (at);
   CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, method TEXT NOT NULL, path TEXT NOT NULL, body TEXT, token TEXT, at INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`,
  // Pictures and videos kept on the phone (stories, ahead of time): where each one is, its size,
  // when it was last used and when it can go.
  `CREATE TABLE IF NOT EXISTS media (url TEXT PRIMARY KEY NOT NULL, path TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL, expires INTEGER NOT NULL DEFAULT 0);
   CREATE INDEX IF NOT EXISTS media_used ON media (used);`,
];

let db: Db | null = null;
let broken = false;
/** The database, or null on builds without SQLite (or if it can't be opened). */
export function database(): Db | null {
  if (db || broken || !sqliteReady) return db;
  try {
    const SQLite = require('expo-sqlite');
    const opened: Db = SQLite.openDatabaseSync('luka.db');
    opened.execSync('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    const at = opened.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version || 0;
    for (let i = at; i < STEPS.length; i++) {
      opened.withTransactionSync(() => { opened.execSync(STEPS[i]); opened.execSync(`PRAGMA user_version = ${i + 1}`); });
    }
    db = opened;
  } catch (problem) {
    broken = true;
    try { require('./errors').reportError(problem, { place: 'sqlite open' }); } catch { /* fine */ }
  }
  return db;
}

/** Runs a write without ever throwing (a full disk mustn't break a screen). */
export function quietly(fn: (d: Db) => void) {
  const d = database();
  if (!d) return false;
  try { fn(d); return true; } catch { return false; }
}
