// What the phone keeps for itself, in its own database (SQLite), so these work at once, with no
// connection and without asking the server: the people you deal with (for sending and mentioning),
// the stories you've watched, and your story drafts. On a build without SQLite (or on the web) the same
// calls work from memory and the old storage instead.
import { isMine, whoNow } from './who';
import { here } from './waveDraft';
import { Platform } from 'react-native';
import { database, quietly } from './db';
import Storage, { readNow } from './storage';
import { byName } from './searchIndex';
import type { Person } from './social';
// A verified mark with a colour of its own, as it's kept in the table.
const MARKS = ['', '', 'pink', 'black', 'official', 'music'];

// Each account on the phone has its own people and watched stories (`account`); the ones kept before, with nobody's name
// on them, are read again from the server.
// The tables are made the first time any of these runs (separately from the app's main steps, so a
// problem here can never stop the rest of the database from opening).
let made = false;
function db() {
  const d = database();
  if (!d) return null;
  if (!made) {
    try {
      d.execSync(`DROP TABLE IF EXISTS people; DROP TABLE IF EXISTS story_seen;
        CREATE TABLE IF NOT EXISTS people_of (account INTEGER NOT NULL, id INTEGER NOT NULL, name TEXT NOT NULL DEFAULT '', username TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT '', verified INTEGER NOT NULL DEFAULT 0, owner INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (account, id));
        CREATE INDEX IF NOT EXISTS people_of_at ON people_of (account, at DESC);
        CREATE TABLE IF NOT EXISTS story_seen_of (account INTEGER NOT NULL, story_id INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (account, story_id));
        CREATE INDEX IF NOT EXISTS story_seen_of_at ON story_seen_of (at);
        CREATE TABLE IF NOT EXISTS story_drafts (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, cover TEXT NOT NULL DEFAULT '', data TEXT NOT NULL);`);
      made = true;
    } catch { return null; }
  }
  return d;
}

// ---------- People ----------
const memory = new Map<number, Person[]>();
const peopleKey = () => 'luka.people.' + whoNow();
function memoryPeople(): Person[] {
  if (!memory.has(whoNow())) { let kept: Person[] = []; try { kept = JSON.parse(readNow(peopleKey()) || '[]'); } catch { /* none */ } memory.set(whoNow(), kept); }
  return memory.get(whoNow())!;
}
/** The people the phone knows, most recently seen first (chats and follows, kept from last time). */
export function localPeople(limit = 60): Person[] {
  const d = db();
  if (!d) return memoryPeople().slice(0, limit);
  try {
    return d.getAllSync<any>('SELECT id, name, username, avatar, verified, owner FROM people_of WHERE account = ? ORDER BY at DESC LIMIT ?', whoNow(), limit)
      .map((r) => ({ id: Number(r.id), name: r.name, username: r.username, avatar: r.avatar, verified: (MARKS[Number(r.verified)] || Boolean(r.verified)) as boolean, owner: Boolean(r.owner) }));
  } catch { return []; }
}
/** Keeps people (in the order given: the first is the most recent). */
export function rememberPeople(list: Person[]) {
  const clean = list.filter((p) => p && Number(p.id) > 0).slice(0, 200);
  if (!clean.length) return;
  const now = Date.now();
  const saved = quietly((d) => {
    if (!db()) throw new Error('no tables');
    d.withTransactionSync(() => {
      clean.forEach((p, i) => d.runSync(
        'INSERT INTO people_of (account, id, name, username, avatar, verified, owner, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(account, id) DO UPDATE SET name = excluded.name, username = excluded.username, avatar = excluded.avatar, verified = excluded.verified, owner = excluded.owner, at = MAX(people_of.at, excluded.at)',
        whoNow(), Number(p.id), p.name || '', p.username || '', p.avatar || '', MARKS.indexOf(String(p.verified)) > 1 ? MARKS.indexOf(String(p.verified)) : p.verified ? 1 : 0, p.owner ? 1 : 0, now - i,
      ));
      d.runSync('DELETE FROM people_of WHERE account = ? AND id NOT IN (SELECT id FROM people_of WHERE account = ? ORDER BY at DESC LIMIT 1000)', whoNow(), whoNow());
    });
  });
  if (!saved) {
    const have = new Set(clean.map((p) => p.id));
    memory.set(whoNow(), [...clean, ...memoryPeople().filter((p) => !have.has(p.id))].slice(0, 200));
    Storage.setItem(peopleKey(), JSON.stringify(memoryPeople())).catch(() => {});
  }
}
/** People on the phone whose name or @username has what was typed (no server needed). */
export function findPeopleLocal(term: string, limit = 20): Person[] {
  return term.trim().replace(/^@/, '') ? byName(term, localPeople(1000)).slice(0, limit) : localPeople(limit);
}

// ---------- Stories you've watched ----------
const seenMemory = new Set<string>(); const seenKey = (id: number) => whoNow() + ':' + id;
/** Marks a story watched on the phone (the ring stays grey even before the server hears of it). */
export function noteStorySeen(id: number) {
  seenMemory.add(seenKey(id));
  quietly((d) => { if (!db()) throw new Error('no tables'); d.runSync('INSERT OR IGNORE INTO story_seen_of (account, story_id, at) VALUES (?, ?, ?)', whoNow(), id, Date.now()); });
}
/** Which of these stories the phone knows you've watched. */
export function storiesSeenLocal(ids: number[]): Set<number> {
  const out = new Set(ids.filter((id) => seenMemory.has(seenKey(id))));
  const d = db();
  if (!d || !ids.length) return out;
  try {
    for (let i = 0; i < ids.length; i += 400) {
      const part = ids.slice(i, i + 400);
      d.getAllSync<{ story_id: number }>(`SELECT story_id FROM story_seen_of WHERE account = ? AND story_id IN (${part.map(() => '?').join(',')})`, whoNow(), ...part).forEach((r) => out.add(Number(r.story_id)));
    }
    // Stories last a day (a month in the archive): older marks go.
    if (Math.random() < 0.05) d.runSync('DELETE FROM story_seen_of WHERE at < ?', Date.now() - 35 * 864e5);
  } catch { /* fine */ }
  return out;
}

// ---------- Story drafts ----------
export type StoryDraftFile = { id: number; at: number; cover: string; data: any };
const draftsKey = 'luka.storyDrafts';
/** Your saved story drafts, newest first. */
/** This account's (the ones kept before each account had its own are the first account's, see who.ts). */
export const storyDrafts = () => allStoryDrafts().filter((x) => isMine(x.data, x.at)).slice(0, 30).map((x) => ({ ...x, cover: here(x.cover || ''), data: { ...x.data, items: (x.data?.items || []).map((i: any) => ({ ...i, uri: here(i.uri || '') })), drafts: eachPhoto(x.data?.drafts, here) } }));
/** The photos put on them as stickers: their files are kept (and thrown away) with the draft. */
const eachPhoto = (drafts: any[] | undefined, at: (uri: string) => string) => (drafts || []).map((d) => (d?.stickers ? { ...d, stickers: d.stickers.map((s: any) => (s?.type === 'photo' ? { ...s, photo: at(s.photo || '') } : s)) } : d));
function allStoryDrafts(): StoryDraftFile[] {
  const d = db();
  if (!d) { try { return JSON.parse(readNow(draftsKey) || '[]'); } catch { return []; } }
  try {
    return d.getAllSync<any>('SELECT id, at, cover, data FROM story_drafts ORDER BY at DESC LIMIT 300').map((r) => ({ id: Number(r.id), at: Number(r.at), cover: r.cover, data: JSON.parse(r.data) }));
  } catch { return []; }
}
/** Keeps the files of a draft in the app's own folder (the cache can be emptied by the phone). */
async function keepFile(uri: string, folder: string) {
  if (!uri || Platform.OS === 'web' || !/^file:/.test(uri)) return uri;
  const FS = require('expo-file-system/legacy');
  if (uri.startsWith(FS.documentDirectory)) return uri;
  await FS.makeDirectoryAsync(folder, { intermediates: true }).catch(() => {});
  const to = folder + uri.split('/').pop();
  await FS.copyAsync({ from: uri, to });
  return to;
}
export async function saveStoryDraft(items: { uri: string; kind: string }[], data: any, replace?: number | null) {
  const FS = Platform.OS === 'web' ? null : require('expo-file-system/legacy');
  const folder = FS ? FS.documentDirectory + 'story-drafts/' + Date.now() + '/' : '';
  const kept = [];
  for (const it of items) kept.push({ ...it, uri: FS ? await keepFile(it.uri, folder) : it.uri });
  const cover = kept.find((x) => x.kind === 'photo')?.uri || '';
  const moved = new Map<string, string>();
  if (FS) for (const s of (data?.drafts || []).flatMap((d: any) => d?.stickers || [])) if (s?.type === 'photo') moved.set(s.photo, await keepFile(s.photo, folder));
  const row = { items: kept, ...data, ...(data?.drafts ? { drafts: eachPhoto(data.drafts, (uri) => moved.get(uri) || uri) } : {}), owner: whoNow() };
  if (replace) deleteStoryDraft(replace, false);
  const d = db();
  if (d) { try { d.runSync('INSERT INTO story_drafts (at, cover, data) VALUES (?, ?, ?)', Date.now(), cover, JSON.stringify(row)); return; } catch { /* old storage below */ } }
  let n = 1; const list = allStoryDrafts().filter((x) => !isMine(x.data, x.at) || n++ < 30);
  Storage.setItem(draftsKey, JSON.stringify([{ id: Date.now(), at: Date.now(), cover, data: row }, ...list])).catch(() => {});
}
export function deleteStoryDraft(id: number, files = true) {
  const draft = allStoryDrafts().find((x) => x.id === id);
  const d = db();
  if (d) { try { d.runSync('DELETE FROM story_drafts WHERE id = ?', id); } catch { /* fine */ } }
  else Storage.setItem(draftsKey, JSON.stringify(allStoryDrafts().filter((x) => x.id !== id))).catch(() => {});
  if (files && draft && Platform.OS !== 'web') {
    const FS = require('expo-file-system/legacy');
    const photos = (draft.data?.drafts || []).flatMap((d: any) => d?.stickers || []).filter((s: any) => s?.type === 'photo').map((s: any) => s.photo);
    for (const uri of [...(draft.data?.items || []).map((it: any) => it.uri), ...photos]) if (String(uri || '').includes('/story-drafts/')) FS.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
}
