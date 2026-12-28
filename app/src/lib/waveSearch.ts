import type { Wave } from './waves';

// Hashtags everyone puts on everything say nothing about what's in the wave.
const EMPTY_TAGS = /^(fyp+|foryou(page)?|explore|viral|trend(ing)?|luka|لوكا|اكسبلور\p{L}*|ترند|فوريو|fy)$/iu;
/** Something to look for: at least one word or number in it, not only emojis or marks. */
const said = (x?: string | null) => (/[\p{L}\p{N}]{2}/u.test(x || '') ? x! : '');
/** What someone watching this would search for: its place, its own hashtag, or the song in it. */
export const searchFor = (w: Pick<Wave, 'tags' | 'location' | 'title'>, song?: string) => {
  const tag = (w.tags || []).find((x) => said(x) && !EMPTY_TAGS.test(x));
  return String(tag || said(w.location) || (w.title && w.title.length < 40 ? said(w.title) : '') || said(song)).replace(/_/g, ' ').slice(0, 40).trim();
};
