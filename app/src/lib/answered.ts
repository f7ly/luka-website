// What a message answers, told over it: only what it's called by and its picture.
import type { Msg } from './social';
import type { Wave } from './waves';

export const waveCover = (w?: Wave | null) => (w ? w.poster || (w.kind === 'photo' ? w.photos?.[0] || w.video : '') || '' : '');
/** The wave a message is (a link to it and nothing after), or 0. */
export const waveOf = (body?: string | null) => Number((/\/wave\?id=(\d+)\s*$/.exec(body || '') || [])[1]) || 0;
/** The picture shown for a message that's answered; none for one taken back, nor for what's looked at once. */
export function answeredPic(to: NonNullable<Msg['replyTo']>, from?: Msg, wave?: Wave | null, cover?: string | null): string {
  if (to.gone) return '';
  if (waveOf(to.body)) return waveCover(wave);
  const m = from?.media; if (m?.once) return '';
  if (to.media === 'photo' || to.media === 'sticker') return m?.url || '';
  if (to.media === 'video') return m?.poster || '';
  return !to.media && !to.body && to.trackId ? cover || '' : '';
}
