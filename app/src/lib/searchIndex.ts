// The app's own search, on the phone: words written loosely in Arabic or English, one slip allowed, and how
// a word sounds in the other alphabet. Every song is made searchable once and kept, a few at a time after
// the app opens, so the search page opens at once and typing never waits.
import type { Track } from './catalog';

// Arabic and English written loosely: no marks, one form of alef / yaa / waw / taa marbuta,
// Arabic digits as 0-9, lower case, no symbols.
export const normal = (text: string) => text.toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ئ/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه')
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  // Quote marks inside a word are part of it (Alsa"a, Alsa'a, Alsa”a → alsaa), not a space.
  .replace(/(\p{L})[’'`"“”‘´ʼ]+(?=\p{L})/gu, '$1')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
// "الماجد" and "ماجد" are the same word for searching.
export const bare = (word: string) => (word.length > 4 && word.startsWith('ال') ? word.slice(2) : word);

// One slip allowed in longer words (a missing, extra or wrong letter): "رشد" still finds "راشد".
export function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; let j = 0; let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

// The sound of a word in plain Latin consonants, the same for Arabic and English spellings:
// "مونا" / "Mona" → mn, "راشد" / "Rashed" → rshd, "بصماوي" / "Basmawi" → bsm, "mesqa3" / "مسقع" → msk.
const AR: Record<string, string> = { 'ا': '', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'th', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': '', 'غ': 'gh', 'ف': 'f', 'ق': 'k', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': '', 'ي': '', 'ء': '' };
const ARABIZI: Record<string, string> = { '2': '', '3': '', '5': 'kh', '6': 't', '7': 'h', '9': 's' };
export function sound(word: string) {
  const w = bare(word);
  let out = [...w].map((c) => (c in AR ? AR[c] : c)).join('');
  if (/[a-z]/.test(out)) out = out.replace(/[235679]/g, (d) => ARABIZI[d] ?? d);
  return out.replace(/^al(?=.{3})/, '').replace(/[qg]/g, 'k').replace(/ph/g, 'f').replace(/[aeiouwy]/g, '').replace(/(.)\1+/g, '$1');
}

/** How well the typed words fit a text: 0 = no match, higher is better. */
export function fit(text: string, tokens: string[], words: string[], sounds?: string[], wordSounds?: string[]) {
  let total = 0;
  for (const w of words) {
    const wb = bare(w);
    let best = 0;
    for (const tk of tokens) {
      const tb = bare(tk);
      if (tk === w || tb === wb) { best = 4; break; }
      if (tk.startsWith(w) || tb.startsWith(wb)) best = Math.max(best, 3);
      else if (tk.includes(w)) best = Math.max(best, 2);
      else if (w.length >= 3 && (near(wb, tb) || near(wb, tb.slice(0, wb.length)))) best = Math.max(best, 1);
    }
    if (!best && text.includes(w)) best = 2;
    // Written in the other alphabet, or spelled differently: compare how it sounds.
    if (!best && sounds && wordSounds) {
      const ws = wordSounds[words.indexOf(w)];
      // Only when the sound is long enough and covers most of the word (no "l" finding everything).
      if (ws && ws.length >= 3 && sounds.some((sd) => sd.startsWith(ws) && ws.length >= sd.length * 0.75)) best = 1;
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

/** Whether some words have what was typed in them, both written loosely (أحمد / احمد). */
export const says = (words: string, typed: string) => normal(words).includes(normal(typed));
/** How well a person fits what was typed (0: not at all): the very @name, then the very name, then what begins with it. */
export function nameFit(typed: string, name: string, username = '') {
  const q = normal(typed); const qj = q.replace(/ /g, ''); if (!qj) return 0;
  const n = normal(name); const h = normal(username).replace(/ /g, ''); const parts = [n, ...name.split(/[|｜–—-]/).map(normal)].filter(Boolean);
  if (h === qj) return 100;
  if (parts.some((p) => p === q || p.replace(/ /g, '') === qj)) return 90;
  if (h.startsWith(qj)) return 70;
  if (parts.some((p) => p.startsWith(q) || bare(p).startsWith(bare(q)))) return 65;
  const words = q.split(' '); const have = n.split(' ');
  if (words.every((w) => have.some((x) => x.startsWith(w) || bare(x).startsWith(bare(w))))) return 50;
  // One or two letters in the middle of a word are in half of all names: not a match.
  return qj.length > 2 && (h.includes(qj) || n.replace(/ /g, '').includes(qj)) ? 30 : 0;
}
/** The people who fit, best first. */
export const byName = <P extends { name: string; username?: string }>(typed: string, list: P[]) => list.map((p, i) => ({ p, i, s: nameFit(typed, p.name || '', p.username || '') })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.p);

// The song's own name from a long title: "اسماعيل مبارك - شوق (فيديوكليب) | البوم شوق 2014" → "شوق".
// Splits on | and dashes, drops the parts that are only the artist's name, and the usual extras
// (live, concert, video clip, exclusive, years, brackets).
const EXTRA = /\b(official|music|video|clip|lyrics?|live|concert|audio|hd|4k|exclusive|cover|remix|version|session|feat|ft)\b|فيديو ?كليب|فيديوكليب|كليب|حصري[اًا]?|حصريا|حفل[هة]?|حفلة|جلس[هة]|موسم|البوم|النسخ[هة] الاصلي[هة]|اوديو|مباشر|لايف|كاريوكي|\b(19|20)\d\d\b/g;
export function songNames(rawTitle: string, artistName: string) {
  const who = normal(artistName).split(' ').filter((w) => w.length > 2);
  const parts = rawTitle.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').split(/\s*[|｜]\s*|\s+[-–—]\s+|\.{2,}|\s*–\s*/);
  const out: string[] = [];
  for (const part of parts) {
    const n = normal(normal(part).replace(EXTRA, ' '));
    if (!n) continue;
    const ws = n.split(' ');
    // Only the artist's name (in either language): not the song.
    const plain = (w: string) => bare(w).replace(/^al(?=.{3})/, '');
    if (ws.filter((w) => w.length > 2).every((w) => who.some((x) => x === w || near(plain(x), plain(w))))) continue;
    out.push(n);
  }
  return out;
}

export type Entry = { x: Track; title: string; who: string; all: string; tokens: string[]; titleTokens: string[]; sounds: string[]; names: string[] };
const kept = new WeakMap<Track, Entry>();
/** A song ready to be searched (worked out the first time it's asked for). */
export function entryOf(x: Track, artist: string): Entry {
  const had = kept.get(x);
  if (had) return had;
  const title = normal(x.title); const who = normal(artist);
  const tokens = (title + ' ' + who).split(' ');
  const e = { x, title, who, all: title + ' ' + who, tokens, titleTokens: title.split(' '), sounds: tokens.map(sound), names: songNames(x.title, artist) };
  kept.set(x, e);
  return e;
}
/** The songs that fit what was typed, best first: the song's own name, then a title that begins with it, then the rest. */
export function findSounds(typed: string, tracks: Track[], artist: (x: Track) => string, limit = 30): Track[] {
  const q = normal(typed); if (!q) return []; const words = q.split(' '); const heard = words.map(sound);
  const out: { x: Track; s: number }[] = [];
  for (const x of tracks) {
    const e = entryOf(x, artist(x)); const s = fit(e.all, e.tokens, words, e.sounds, heard);
    // One or two letters only count where a word begins with them.
    if (!s || (q.length < 3 && s < words.length * 3)) continue;
    out.push({ x, s: s + (e.names.some((n) => bare(n) === bare(q)) ? 30 : e.names.some((n) => n.startsWith(q)) ? 10 : 0) + (e.title.startsWith(q) ? 8 : 0) + (fit(e.title, e.titleTokens, words) ? 4 : 0) });
  }
  return out.sort((a, b) => b.s - a.s).slice(0, limit).map((e) => e.x);
}
let turn = 0;
/** Gets every song ready in the background, a few at a time between frames. */
export function warmSearch(tracks: Track[], artistOf: (x: Track) => { name: string }) {
  const mine = ++turn; let i = 0;
  const some = () => {
    if (mine !== turn) return;
    const until = Date.now() + 6;
    while (i < tracks.length && Date.now() < until) { entryOf(tracks[i], artistOf(tracks[i]).name); i++; }
    if (i < tracks.length) setTimeout(some, 24);
  };
  setTimeout(some, 4000);
}
