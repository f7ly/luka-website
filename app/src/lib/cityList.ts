// The cities in order, in the language the app is in, under their letters; "ال" doesn't count, so الرياض is under ر.
import { SAUDI_CITIES } from './saudiCities';

const plain = (s: string) => s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ًٌٍَُِّْـ'’-]/g, '').replace(/\s+/g, ' ').trim();
const bare = (s: string, lang: 'ar' | 'en') => (lang === 'ar' ? plain(s).replace(/^ال(?=.{2})/, '') : plain(s).replace(/^al (?=.{2})/, ''));
export type Lettered = { letter: string; cities: string[][] };
export function citiesByLetter(lang: 'ar' | 'en'): Lettered[] {
  const at = lang === 'ar' ? 1 : 0; const groups = new Map<string, string[][]>();
  for (const c of [...SAUDI_CITIES].sort((a, b) => bare(a[at], lang).localeCompare(bare(b[at], lang), lang))) { const l = bare(c[at], lang)[0].toUpperCase(); groups.set(l, [...(groups.get(l) || []), c]); }
  return [...groups].map(([letter, cities]) => ({ letter, cities }));
}
/** Found by any way it's written; the ones that begin with it come first. */
export function findCities(word: string): string[][] {
  const q = plain(word); if (!q) return []; const q2 = q.replace(/^ال(?=.{2})/, '');
  const score = (c: string[]) => Math.min(...c.map((n) => { const p = plain(n); const b = p.replace(/^(ال|al )(?=.{2})/, ''); return p.startsWith(q) || b.startsWith(q2) ? 0 : p.includes(q) ? 1 : 9; }));
  return SAUDI_CITIES.map((c) => [score(c), c] as const).filter(([s]) => s < 9).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
}
export const cityNamed = (en: string) => SAUDI_CITIES.find((c) => c[0] === en);
