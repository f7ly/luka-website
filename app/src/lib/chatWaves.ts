// The waves sent in chats, as each account sees them, read once while the app is open.
import type { Wave } from './waves';

const kept = new Map<string, Wave | null>(); const asked = new Map<string, Promise<void>>();
const at = (id: number, token: string | null) => id + ' ' + (token || '');
/** The wave of this number; null: it's gone, undefined: not known yet. */
export const waveKept = (id: number, token: string | null) => kept.get(at(id, token));
/** Reads it once. One that couldn't be read for want of a network isn't gone: it's asked for the next time. */
export function readWave(id: number, token: string | null, read: () => Promise<{ wave: Wave }>): Promise<void> {
  const key = at(id, token); if (kept.has(key)) return Promise.resolve();
  let going = asked.get(key);
  if (!going) {
    going = read().then((r) => { kept.set(key, r.wave); }, (e) => { if (e?.status === 404 || e?.status === 403 || e?.status === 410) kept.set(key, null); }).finally(() => { asked.delete(key); });
    asked.set(key, going);
  }
  return going;
}
