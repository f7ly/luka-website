// A story or wave deleted while it was going up: the server is told its number, so one that got there at the last
// moment is deleted there too, and one still on its way is turned away. Kept on the phone until the server has it.
import { api } from './api';

const KEY = 'luka.postDrops.';
const busy = new Set<number>();
const store = () => require('./storage').default;
const read = async (owner: number): Promise<string[]> => { try { return JSON.parse((await store().getItem(KEY + owner)) || '[]'); } catch { return []; } };
// One change at a time, so two deleted together are both kept.
let line: Promise<unknown> = Promise.resolve();
const change = (owner: number, how: (l: string[]) => string[]) => { const p = line.then(async () => { const next = how(await read(owner)); if (next.length) await store().setItem(KEY + owner, JSON.stringify(next)); else await store().removeItem(KEY + owner); }); line = p.catch(() => {}); return line; };

/** Numbers of the posts this account deleted that the server hasn't heard of yet. */
export const droppedKeys = async (owner: number) => { await line; return read(owner); };
export async function forgetPost(owner: number, key: string | undefined, token: string | null) {
  if (!key) return;
  await change(owner, (l) => [...l.filter((k) => k !== key), key].slice(-50));
  await sendDrops(owner, token);
}
/** Tells the server; what it couldn't be told is tried again, more and more slowly, and when the app opens. */
export async function sendDrops(owner: number, token: string | null, tried = 0): Promise<void> {
  if (!token || busy.has(owner)) return; busy.add(owner);
  let left = false;
  try {
    for (let list = await droppedKeys(owner); list.length && !left; list = await droppedKeys(owner)) {
      const key = list[0];
      try { await api('/api/app/w/posting/' + key, { method: 'DELETE', token }); await change(owner, (l) => l.filter((k) => k !== key)); } catch { left = true; }
    }
  } finally { busy.delete(owner); }
  if (left && tried < 8) setTimeout(() => sendDrops(owner, token, tried + 1), Math.min(120000, 5000 * 2 ** tried));
}
