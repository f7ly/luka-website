// A comment you started and didn't send stays with its wave: closed, moved on from, or the app closed. Each account has
// its own, on the phone only; the last 30.
import { keepMine, readMine } from './mine';
import { whoNow } from './who';

type Kept<R> = { wave: number; text: string; reply?: R | null };
const NAME = 'luka.commentDrafts';
let list: Kept<any>[] = []; let whose = -1; let reading: Promise<void> | null = null;
const ready = () => {
  const who = whoNow();
  if (whose !== who) { whose = who; list = []; reading = readMine<Kept<any>>(NAME).then((l) => { if (whose === who) list = [...list, ...l.filter((x) => !list.some((y) => y.wave === x.wave))]; }); }
  return reading || Promise.resolve();
};
export async function unfinished<R>(wave: number): Promise<Kept<R> | null> { await ready(); return list.find((x) => x.wave === wave) || null; }
export async function keepUnfinished<R>(wave: number, text: string, reply: R | null) {
  const who = whoNow(); await ready(); if (who !== whoNow()) return;
  const had = list.some((x) => x.wave === wave);
  if (!text.trim() && !had) return;
  list = [...(text.trim() ? [{ wave, text, reply }] : []), ...list.filter((x) => x.wave !== wave)].slice(0, 30);
  await keepMine(NAME, list);
}
