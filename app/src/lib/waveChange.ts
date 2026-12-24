// Changing or deleting a wave of yours: shown at once, and put back as it was if the server couldn't take it (the
// error goes to whoever asked, to say why).
import { api } from './api';
import { patchWave, type Wave } from './waves';
import { dropWave } from './wavesDb';

type Change = Partial<Pick<Wave, 'visibility' | 'allowComments' | 'allowDownload'>>;
const turns = new Map<string, number>(); let turn = 0;
export async function changeWave(wave: Wave, change: Change, token: string | null) {
  const mine = ++turn; const keys = Object.keys(change) as (keyof Change)[];
  const was = Object.fromEntries(keys.map((k) => [k, wave[k]])) as Change;
  for (const k of keys) turns.set(k + wave.id, mine);
  patchWave(wave.id, change);
  try { await api(`/api/app/w/waves/${wave.id}`, { method: 'PATCH', body: change, token }); } catch (problem) {
    // Changed again since: the later one decides.
    const back = keys.filter((k) => turns.get(k + wave.id) === mine);
    if (back.length) patchWave(wave.id, Object.fromEntries(back.map((k) => [k, was[k]])) as Change);
    throw problem;
  }
}
/** Gone from the phone once it's gone from the server. */
export async function deleteWave(id: number, token: string | null) {
  await api(`/api/app/w/waves/${id}`, { method: 'DELETE', token });
  dropWave(id);
}
