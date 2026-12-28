// The accounts someone shows when asking to be verified: a link from the right site, written one way however it was typed.
// (Used on the phone and by the server, so both say the same.)
export const SITES = ['youtube', 'tiktok', 'instagram', 'spotify'] as const;
export type Site = (typeof SITES)[number];
export type Links = Partial<Record<Site, string>>;

const NAME = '[\\p{L}\\p{N}_.\\-·]{1,60}';
const HOSTS: Record<Site, RegExp> = { youtube: /^(?:www\.|m\.|music\.)?youtube\.com$/, tiktok: /^(?:www\.|m\.)?tiktok\.com$/, instagram: /^(?:www\.|m\.)?instagram\.com$/, spotify: /^open\.spotify\.com$/ };
const PATHS: Record<Site, [RegExp, (m: RegExpMatchArray) => string][]> = {
  youtube: [[new RegExp(`^/@(${NAME})(?:/|$)`, 'u'), (m) => 'youtube.com/@' + m[1]], [/^\/channel\/(UC[\w-]{22})(?:\/|$)/, (m) => 'youtube.com/channel/' + m[1]], [new RegExp(`^/(c|user)/(${NAME})(?:/|$)`, 'u'), (m) => `youtube.com/${m[1]}/${m[2]}`]],
  tiktok: [[/^\/@([\w.]{1,40})(?:\/|$)/, (m) => 'tiktok.com/@' + m[1]]],
  instagram: [[/^\/(?!(?:p|reel|reels|explore|stories|accounts|tv|direct)(?:\/|$))([\w.]{1,40})(?:\/|$)/i, (m) => 'instagram.com/' + m[1]]],
  spotify: [[/^\/(?:intl-[a-z-]{2,5}\/)?(artist|user)\/([\w.%-]{1,80})(?:\/|$)/i, (m) => `open.spotify.com/${m[1].toLowerCase()}/${m[2]}`]],
};

/** The link as it's kept (youtube.com/@luka), or '' when it isn't an account on that site. */
export function linkOn(site: Site, typed: unknown): string {
  const text = String(typed ?? '').replace(/[\s\u200e\u200f\u2066-\u2069]/g, ''); if (!text || text.length > 300) return '';
  const m = text.match(/^(?:https?:\/\/)?([a-z0-9.-]+)(\/[^?#]*)?(?:[?#].*)?$/iu); if (!m || !HOSTS[site].test(m[1].toLowerCase())) return '';
  let path = m[2] || ''; try { path = decodeURIComponent(path); } catch { return ''; }
  for (const [shape, said] of PATHS[site]) { const hit = path.match(shape); if (hit) return said(hit); }
  return '';
}
/** All of them: the good ones, and the sites whose link isn't one. */
export function cleanLinks(given: any): { links: Links; wrong: Site[] } {
  const links: Links = {}; const wrong: Site[] = [];
  for (const s of SITES) { const typed = String(given?.[s] ?? '').trim(); if (!typed) continue; const link = linkOn(s, typed); if (link) links[s] = link; else wrong.push(s); }
  return { links, wrong };
}
/** The same account, however its letters were written. */
export const sameLink = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
