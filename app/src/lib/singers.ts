// A company's songs are many singers' in one page: each song is named "singer - song".
const PART = /\s+[-–—]\s+/;

export const singerOf = (title: string) => { const at = title.search(PART); return at > 0 ? title.slice(0, at).trim() : ''; };
/** The song's own name, without its singer's. */
export const songOf = (title: string) => (singerOf(title) ? title.slice(title.search(PART)).replace(PART, '').trim() : title);
/** Someone kept under a name of their family. */
const UNDER: Record<string, string> = { 'محمد شاكر': 'فضل شاكر' };
/** The names a song is found under: each of two who sing it together ("A & B - song"). */
export const namesOf = (title: string) => singerOf(title).split(/\s*&\s*/).filter(Boolean).map((who) => UNDER[who] || who);
/** Everyone who sings on the page, the one with most songs first; none when it's all one singer's. */
export function singersOf(songs: { title: string }[]) {
  const many = new Map<string, number>();
  for (const s of songs) for (const who of namesOf(s.title)) many.set(who, (many.get(who) || 0) + 1);
  return many.size > 1 ? [...many].sort((a, b) => b[1] - a[1]).map(([who]) => who) : [];
}

/** The pages a song is on: its artist's first, then those of the ones who made it with them. */
export const ownersOf = (s: { artistId?: number | null; withIds?: number[] }) => [...new Set([Number(s.artistId) || 0, ...(s.withIds || [])])].filter(Boolean);

/** Companies whose singers' own pages show the songs it brings out for them too. */
const SHARED = new Set(['rotana']);
const same = (title: string) => title.normalize('NFC').replace(/\(.*?\)|[\u064b-\u065f\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}]/gu, '');
/** Singers' pages with their company's songs of theirs among their own, the best known first; only those pages that gain some. */
export function withCompanies<S extends { artistId?: number | null; withIds?: number[]; title: string; order?: number }>(songs: S[], pages: { id: number; name: string; username?: string; verified?: unknown }[]) {
  const shared = new Set(pages.filter((p) => p.verified === 'music' && SHARED.has((p.username || '').toLowerCase())).map((p) => p.id)); const out = new Map<number, S[]>();
  const named = new Map(pages.filter((p) => p.verified && p.verified !== 'music').map((p) => [p.name.normalize('NFC'), p.id] as const)); if (!shared.size) return out;
  for (const s of songs) if (shared.has(Number(s.artistId))) for (const who of namesOf(s.title)) { const id = named.get(who.normalize('NFC')); if (id !== undefined) { const l = out.get(id); if (l) l.push(s); else out.set(id, [s]); } }
  if (!out.size) return out;
  const own = new Map([...out.keys()].map((id) => [id, [] as S[]])); for (const s of songs) for (const id of ownersOf(s)) own.get(id)?.push(s);
  for (const [id, theirs] of out) { const mine = own.get(id)!; const have = new Set(mine.map((s) => same(s.title))); out.set(id, [...mine, ...theirs.filter((s) => !have.has(same(songOf(s.title))))].sort((a, b) => (a.order || 0) - (b.order || 0))); }
  return out;
}
