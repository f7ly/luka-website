// A wave sent in a chat, read once while the app is open: the message itself and an answer to it show the same one.
import { useEffect, useState } from 'react';
import { useAccount } from './account';
import { oneWave, type Wave } from './waves';

const kept = new Map<number, Wave | null>(); const asked = new Map<number, Promise<Wave | null>>();
/** The wave of this number; null: it's gone, undefined: not known yet (or no number). */
export function useWave(id: number): Wave | null | undefined {
  const { token } = useAccount(); const [, seen] = useState(0);
  useEffect(() => {
    if (!id || kept.has(id)) return; let here = true;
    let going = asked.get(id); if (!going) { going = oneWave(id, token).then((r) => r.wave, () => null).then((w) => { kept.set(id, w); asked.delete(id); return w; }); asked.set(id, going); }
    going.then(() => { if (here) seen((n) => n + 1); }); return () => { here = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return id ? kept.get(id) : undefined;
}
