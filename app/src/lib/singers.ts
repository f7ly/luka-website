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
