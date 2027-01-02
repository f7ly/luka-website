// The app's own search, on the phone: words written loosely in Arabic or English, one slip allowed, and how
// a word sounds in the other alphabet. Every song is made searchable once and kept, a few at a time after
// the app opens, so the search page opens at once and typing never waits.
import type { Track } from './catalog';
import { fameOf } from './taste';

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

// The same name written in one word or two ("عبد المجيد" / "عبدالمجيد", "ابو بكر" / "ابوبكر", "يا طيب" / "ياطيب", "ال مخلص" /
// "المخلص") is one, and a letter held down ("حبيييبي") counts once.
export const spoken = (text: string) => normal(text).replace(/(\p{L})\1{2,}/gu, '$1').replace(/(^| )(عبد|ابو|يا|ال) (?=\p{L})/gu, '$1$2');
const LATIN = /[a-z]/;
/** Letters people swap when they write by ear ("ظاع" / "ضاع", "عبدو" / "عبده", "جرا" / "جرى"). */
const ear = (word: string) => (LATIN.test(word) ? word.replace(/(.)\1+/g, '$1').replace(/(?<=.{2})[aeiouy]+$/, '') : word.replace(/ظ/g, 'ض').replace(/ذ/g, 'د').replace(/ث/g, 'ت').replace(/ص/g, 'س').replace(/ط/g, 'ت').replace(/غ/g, 'ق').replace(/(?<=\p{L}{2})[اهيو]$/u, 'ا'));
export type Word = { w: string; bare: string; ear: string; sound: string; latin: boolean };
const wordKept = new Map<string, Word>();
/** A word with the ways it can be written (the same words come up in thousands of titles: worked out once). */
function wordOf(w: string): Word {
  let it = wordKept.get(w);
  if (!it) { const b = bare(w); it = { w, bare: b, ear: ear(b), sound: sound(w), latin: LATIN.test(w) }; wordKept.set(w, it); }
  return it;
}
/** A text's words, and the second half of the ones written in two ("عبد المجيد": عبدالمجيد and المجيد). */
function wordsOf(text: string) {
  const out = spoken(text).split(' ').filter(Boolean); const has = new Set(out);
  for (const m of normal(text).matchAll(/(?:^| )(?:عبد|ابو|يا) (\p{L}+)/gu)) if (!has.has(m[1])) { has.add(m[1]); out.push(m[1]); }
  for (const w of [...out]) { const rest = w.match(/^عبد(ال\p{L}{3,})$/u)?.[1]; if (rest && !has.has(rest)) { has.add(rest); out.push(rest); } }
  return out.map(wordOf);
}
/** How well one typed word fits some words: 4 the word itself, 3 it begins with it or is the same by ear or in the other alphabet,
 *  2 it's inside one, 1 one slip away, 0 not there. */
function oneFit(t: Word, x: Word) {
  if (x.w === t.w || x.bare === t.bare) return 4;
  if (x.w.startsWith(t.w) || x.bare.startsWith(t.bare)) return 3;
  if (t.w.length > 2 && x.ear === t.ear) return 3;
  if (t.latin !== x.latin && t.sound.length > 2 && x.sound === t.sound) return 3;
  if (t.w.length > 2 && (x.w.includes(t.w) || (t.ear.length > 3 && x.ear.startsWith(t.ear)))) return 2;
  // One slip: in a three-letter word only a letter left out ("رشد" / "راشد"), never one in place of another.
  if (t.bare.length > 3 ? near(t.bare, x.bare) || near(t.bare, x.bare.slice(0, t.bare.length)) : t.bare.length === 3 && x.bare.length === 4 && near(t.bare, x.bare)) return 1;
  // How it sounds, when that's long enough and covers most of the word (no "l" finding everything).
  return t.sound.length > 2 && x.sound.startsWith(t.sound) && t.sound.length >= x.sound.length * 0.75 ? 1 : 0;
}
// The same words are in thousands of titles: each is weighed once for what's typed.
type Typed = Word & { seen: Map<Word, number> };
function wordFit(t: Typed, list: Word[]) {
  let best = 0;
  for (const x of list) {
    let n = t.seen.get(x);
    if (n === undefined) { n = oneFit(t, x); t.seen.set(x, n); }
    if (n > best) { best = n; if (n === 4) break; }
  }
  return best;
}
type Fit = { total: number; least: number; missed: number };
/** The typed words in some others: all of them together, the weakest one, and how many aren't there. */
function fits(typed: Typed[], list: Word[]): Fit {
  let total = 0; let least = 4; let missed = 0;
  for (const t of typed) { const n = wordFit(t, list); if (!n) missed++; else { total += n; least = Math.min(least, n); } }
  return { total, least: missed === typed.length ? 0 : least, missed };
}
// What's typed around a name and isn't part of it ("اغاني راشد الماجد", "angham songs").
const AROUND = new Set(['اغاني', 'اغنيه', 'اغنيات', 'تردد', 'ترددات', 'كلمات', 'song', 'songs']);
/** What was typed, ready to look for. One-letter words say nothing on their own, unless that's all there is. */
function typedOf(text: string) {
  const q = spoken(text); const whole = q.split(' ').filter(Boolean); const long = whole.filter((w) => w.length > 1); const all = long.length ? long : whole;
  const own = all.filter((w) => !AROUND.has(w)); const words = own.length ? own : all;
  return { q, core: own.length && own.length < all.length ? whole.filter((w) => !AROUND.has(w)).join(' ') : q, whole, words: words.map((w): Typed => ({ ...wordOf(w), seen: new Map() })) };
}
// The rest of a name people know and the page doesn't say, and short names in the other alphabet.
const KNOWN_AS: Record<string, string> = {
  'شيرين': 'عبدالوهاب sherine abdelwahab', 'عايض': 'يوسف ayed ayedh', 'احلام': 'الشامسي ahlam alshamsi', 'نوال': 'الكويتيه nawal kuwaitia', 'اصاله': 'نصري assala nasri', 'بلقيس': 'فتحي balqees fathi', 'هند': 'البحرينيه hind', 'جنات': 'jannat',
};
type Page = { name: string; username?: string };
const pageKept = new Map<string, Word[]>();
/** The words a page is found by: its name, its @username taken apart (RashedAlmajid: rashed, almajid), the two in one word, and what else it's known as. */
function pageWords(a: Page) {
  const key = a.name + '\n' + (a.username || ''); let it = pageKept.get(key);
  if (!it) {
    const user = (a.username || '').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2'); const name = spoken(a.name);
    it = [...new Map([...wordsOf(a.name), ...wordsOf(user), ...wordsOf(name.replace(/ /g, '')), ...wordsOf(normal(user).replace(/ /g, '')), ...wordsOf(KNOWN_AS[name] || '')].map((w) => [w.w, w])).values()];
    pageKept.set(key, it);
  }
  return it;
}
/** The pages that fit what was typed, best first. A name with a song typed after it still finds the name. */
export function findArtists<A extends Page & { verified?: unknown }>(typed: string, pages: A[]): { a: A; sure: boolean; very: boolean; full: boolean }[] {
  const { q, core, words } = typedOf(typed.replace(/^\s*@/, '')); if (!words.length) return [];
  const handle = typed.trim().toLowerCase().replace(/^@/, '');
  return pages.map((a) => {
    const list = pageWords(a); const f = fits(words, list); const name = spoken(a.name); const own = name.split(' ').map(wordOf); const user = (a.username || '').toLowerCase();
    const byHandle = handle.length >= 2 && user.startsWith(handle) ? 6 + (user === handle ? 4 : 0) : 0;
    // The whole name is in what was typed, with more around it.
    const inside = f.missed && name.length > 3 && own.every((x) => words.some((w) => w.bare === x.bare || (w.w.length > 2 && w.ear === x.ear))) ? own.length * 3 : 0;
    const base = Math.max(f.missed ? 0 : f.total + (name.startsWith(core) || name.startsWith(q) ? 3 : 0), byHandle, inside);
    // The blue badge only orders matches; it never makes a page match on its own.
    return { a, s: base ? base + (a.verified ? 0.5 : 0) : 0, sure: Boolean(inside) || (!f.missed && (f.least >= 3 || (words.length > 1 && f.total >= words.length * 2))), very: !f.missed && f.least === 4, full: !f.missed && f.least >= 3 && own.every((x) => wordFit({ ...x, seen: new Map() }, words) >= 3) };
  }).filter((x) => x.s > 0).sort((x, y) => y.s - x.s || x.a.name.length - y.a.name.length);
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

export type Entry = { x: Track; title: string; words: Word[]; titleWords: Word[]; names: string[] };
const kept = new WeakMap<Track, Entry>();
/** A song ready to be searched (worked out the first time it's asked for). */
export function entryOf(x: Track, artist: string, username = ''): Entry {
  const had = kept.get(x);
  if (had) return had;
  const title = spoken(x.title); const titleWords = wordsOf(x.title);
  // A company's page: the song's singer is in its title ("نوال - أبيك"), known by their other names too.
  const singer = / [-–—] /.test(x.title) ? KNOWN_AS[spoken(x.title.split(/ [-–—] /)[0])] : '';
  const words = [...new Map([...titleWords, ...pageWords({ name: artist, username }), ...(singer ? wordsOf(singer) : [])].map((w) => [w.w, w])).values()];
  const e = { x, title, words, titleWords, names: songNames(x.title, artist).map(spoken) };
  kept.set(x, e);
  return e;
}
/** The songs that fit what was typed, best first: the song named just that, the typed singer's own songs, a title that begins
 *  with it, then the rest; between equals, yours and the better known. */
export function findSongs<X extends Track>(typed: string, tracks: X[], artist: (x: X) => Page, more: { top?: { id: number; very?: boolean; /** The whole name was typed. */ full?: boolean } | null; yours?: (x: X) => number; limit?: number } = {}): X[] {
  const { q, core, whole, words } = typedOf(typed); if (!words.length) return [];
  const bareCore = core.split(' ').map(bare).join(' '); const short = core.replace(/ /g, '').length < 3;
  const scored: { x: X; s: number; least: number }[] = []; const partly: { x: X; s: number }[] = [];
  for (const x of tracks) {
    const a = artist(x); const e = entryOf(x, a.name, a.username); const f = fits(words, e.words);
    const own = (more.yours?.(x) || 0) + fameOf(x) * 1.5;
    if (f.missed) {
      // Not all of it is here: kept aside for when nothing has all of it ("ياطيب القلب وينك").
      if (!scored.length && words.length > 1 && f.missed <= Math.floor(words.length / 2) && f.least >= 3) partly.push({ x, s: f.total + words.reduce((n, w) => n + (wordFit(w, e.titleWords) >= 3 ? w.w.length * 0.5 : 0), 0) + own });
      continue;
    }
    // One or two letters only count where a word begins with them.
    if (short && f.least < 3) continue;
    const bareNames = e.names.map((n) => n.split(' ').map(bare).join(' '));
    // The very name beats everything ("شوق": the song "شوق"), then a name that begins with it; the very word beats a near one.
    const named = e.names.includes(core) ? 30 : bareNames.includes(bareCore) ? 26 : bareNames.some((n) => n.startsWith(bareCore + ' ')) ? 10 : 0;
    const theirs = Boolean(more.top) && more.top?.id === x.artistId; const said = fits(words, e.titleWords); const very = !said.missed && said.least === 4;
    const bonus = (theirs ? (more.top?.full ? 60 : more.top?.very ? 26 : 20) : 0) + named + (very ? 2 : 0) + (e.title.startsWith(core) || e.title.startsWith(q) ? 8 : 0)
      // Everything typed, one-letter words and numbers too ("part 1"): the title with all of it comes first.
      + (whole.length > 1 ? (e.title.includes(q) || e.title.includes(core) ? 6 : 0) + (very && whole.every((w) => w.length > 1 || e.titleWords.some((y) => y.w === w)) ? 5 : 0) : 0) + (said.missed ? 0 : 4);
    scored.push({ x, s: f.total + bonus + own, least: theirs ? 4 : f.least });
  }
  // With real matches there, the ones a slip away only get in the way.
  const real = scored.some((e) => e.least > 1) ? scored.filter((e) => e.least > 1) : scored;
  return (real.length ? real : partly).sort((m, n) => n.s - m.s).slice(0, more.limit || 80).map((e) => e.x);
}
/** The same by the song alone (picking a sound). */
export const findSounds = (typed: string, tracks: Track[], artist: (x: Track) => string, limit = 30): Track[] => findSongs(typed, tracks, (x) => ({ name: artist(x) }), { limit });
let turn = 0;
/** Gets every song ready in the background, a few at a time between frames. */
export function warmSearch(tracks: Track[], artistOf: (x: Track) => { name: string; username?: string }) {
  const mine = ++turn; let i = 0;
  const some = () => {
    if (mine !== turn) return;
    const until = Date.now() + 6;
    while (i < tracks.length && Date.now() < until) { const a = artistOf(tracks[i]); entryOf(tracks[i], a.name, a.username); i++; }
    if (i < tracks.length) setTimeout(some, 24);
  };
  setTimeout(some, 4000);
}
