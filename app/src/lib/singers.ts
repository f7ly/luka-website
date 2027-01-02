// A company's songs are many singers' in one page: each song is named "singer - song".
const PART = /\s+[-–—]\s+/;

export const singerOf = (title: string) => { const at = title.search(PART); return at > 0 ? title.slice(0, at).trim() : ''; };
/** The song's own name, without its singer's. */
export const songOf = (title: string) => (singerOf(title) ? title.slice(title.search(PART)).replace(PART, '').trim() : title);
/** Everyone who sings on the page, the one with most songs first; none when it's all one singer's. */
export function singersOf(songs: { title: string }[]) {
  const many = new Map<string, number>();
  for (const s of songs) { const who = singerOf(s.title); if (who) many.set(who, (many.get(who) || 0) + 1); }
  return many.size > 1 ? [...many].sort((a, b) => b[1] - a[1]).map(([who]) => who) : [];
}
