// A wave sent in a chat: the message itself and an answer to it show the same one.
import { useEffect, useState } from 'react';
import { useAccount } from './account';
import { readWave, waveKept } from './chatWaves';
import { useOnline } from './online';
import { oneWave, type Wave } from './waves';

/** The wave of this number; null: it's gone, undefined: not known yet (or no number). */
export function useWave(id: number): Wave | null | undefined {
  const { token } = useAccount(); const online = useOnline(); const [, seen] = useState(0);
  useEffect(() => {
    if (!id || waveKept(id, token) !== undefined) return; let here = true;
    readWave(id, token, () => oneWave(id, token)).then(() => { if (here) seen((n) => n + 1); }); return () => { here = false; };
  }, [id, token, online]); // eslint-disable-line react-hooks/exhaustive-deps
  return id ? waveKept(id, token) : undefined;
}
