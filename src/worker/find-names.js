// Finding a name by what was typed: loosely written Arabic or English, either alphabet, one slip allowed, and the
// likeliest first (the very @name, then the very name, then what begins with it).
/** Letters written loosely: no marks, one form of alef / yaa / taa marbuta, 0-9 for Arabic digits, no symbols. */
export const plain = (v) => String(v || '').toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه')
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
/** The same with nothing between the words ("Rashed Al Majid" and "rashedalmajid"). */
export const joined = (v) => plain(v).replace(/ /g, '');
const bare = (w) => (w.length > 4 && w.startsWith('ال') ? w.slice(2) : w);
const AR = { 'ا': '', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'th', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': '', 'غ': 'gh', 'ف': 'f', 'ق': 'k', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': '', 'ي': '', 'ء': '' };
/** How a word sounds in plain Latin consonants, so Arabic and English spellings meet (مونا / Mona). */
function sound(word) {
  let out = [...bare(word)].map((c) => (c in AR ? AR[c] : c)).join('');
  if (/[a-z]/.test(out)) out = out.replace(/[235679]/g, (d) => ({ 2: '', 3: '', 5: 'kh', 6: 't', 7: 'h', 9: 's' })[d]);
  return out.replace(/^al(?=.{3})/, '').replace(/[qg]/g, 'k').replace(/ph/g, 'f').replace(/[aeiouwy]/g, '').replace(/(.)\1+/g, '$1');
}
/** One slip in a longer word (a missing, extra or wrong letter). */
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; let j = 0; let slips = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++slips > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return slips + (a.length - i) + (b.length - j) <= 1;
}

/** How well a name and its @name fit what was typed: 0 is not at all. */
export function nameFits(typed, name, username) {
  const q = plain(typed); const qj = joined(typed); if (!qj) return 0;
  const n = plain(name); const h = joined(username); const parts = [n, ...String(name || '').split(/[|｜–—-]/).map(plain)].filter(Boolean);
  if (h === qj) return 100;
  if (parts.some((p) => p === q || p.replace(/ /g, '') === qj)) return 90;
  if (h.startsWith(qj)) return 70;
  if (parts.some((p) => p.startsWith(q) || bare(p).startsWith(bare(q)) || p.replace(/ /g, '').startsWith(qj))) return 65;
  const words = q.split(' '); const have = [...new Set([...n.split(' '), ...plain(username).split(' ')])].filter(Boolean);
  const every = (ok) => words.every((w) => have.some((t) => ok(w, t)));
  const begins = (w, t) => t.startsWith(w) || bare(t).startsWith(bare(w));
  if (every(begins)) return 50;
  // One or two letters in the middle of a word are in half of all names: not a match.
  if (qj.length < 3) return 0;
  if (h.includes(qj) || n.replace(/ /g, '').includes(qj)) return 30;
  const alike = (w, t) => {
    if (begins(w, t)) return true;
    if (w.length > 3 && (near(bare(w), bare(t)) || near(bare(w), bare(t).slice(0, bare(w).length)))) return true;
    const a = sound(w); const b = sound(t); if (w.length < 3 || a.length < 2) return false;
    return a === b || (a.length > 2 && b.startsWith(a) && a.length >= b.length * 0.75);
  };
  return every(alike) ? 10 : 0;
}

/** The marked ones first, where the name begins the way it was typed; then the best, then the shorter name. */
export const byName = (typed, list) => list.map((p, i) => ({ p, i, s: nameFits(typed, p.name, p.username) })).filter((x) => x.s > 0)
  .sort((a, b) => Number(Boolean(b.p.verified) && b.s >= 50) - Number(Boolean(a.p.verified) && a.s >= 50) || b.s - a.s || Number(Boolean(b.p.verified)) - Number(Boolean(a.p.verified)) || String(a.p.name).length - String(b.p.name).length || a.i - b.i).map((x) => x.p);

/** How well a hashtag fits: itself, then what begins with it, then what has it inside (three letters or more). */
export function tagFits(typed, tag) { const q = joined(typed); const g = joined(tag); return !q ? 0 : g === q ? 3 : g.startsWith(q) ? 2 : q.length > 2 && g.includes(q) ? 1 : 0; }

/** One or two letters: only where a word begins with them. */
export const saysIt = (typed, words) => { const q = plain(typed); return q.length > 2 || plain(words).split(' ').some((w) => w.startsWith(q)); };
