/** Finds which song a file belongs to from its name, in Arabic, English or a mix. */
const NOISE = /\b(official|audio|video|lyrics?|visuali[sz]er|remaster(ed)?|master|final|mix(down)?|wav|mp3|m4a|hd|hq|prod|copy|track|song|version|v\d+|\d{3}kbps)\b/gi;
const NOISE_AR = /(^|\s)(حصريا|حصري|كلمات|تعديل مميز|النسخة الاصلية|نسخة|ماستر|فيديو كليب)(?=\s|$)/g;
export function plain(name) {
  return String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').toLowerCase().normalize('NFKD')
    .replace(/[\u064b-\u065f\u0670\u0640\u0300-\u036f]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(NOISE, ' ').replace(NOISE_AR, ' ').replace(/^\s*\d{1,3}\s+(?=\S)/, '').replace(/\s+/g, ' ').trim();
}
const pairs = (s) => { const x = ' ' + s + ' '; const out = new Map(); for (let i = 0; i < x.length - 1; i++) { const p = x.slice(i, i + 2); out.set(p, (out.get(p) || 0) + 1); } return out; };
/** How alike two names are, 0 to 1. */
export function alike(a, b) {
  if (!a || !b) return 0; if (a === b) return 1;
  const A = pairs(a); const B = pairs(b); let same = 0; for (const [k, n] of A) same += Math.min(n, B.get(k) || 0);
  const count = (m) => [...m.values()].reduce((x, y) => x + y, 0);
  const score = (2 * same) / (count(A) + count(B));
  const short = a.length < b.length ? a : b; const long = short === a ? b : a;
  // The whole title inside a longer name ("LuKa - title (official)") is a strong sign, for real titles.
  return short.length >= 6 && (' ' + long + ' ').includes(' ' + short + ' ') ? Math.max(score, 0.86) : score;
}
/** One song for each file at most, surest first. `sure` is false when it should be checked by eye. */
export function matchFiles(files, songs) {
  const all = [];
  files.forEach((f, i) => { const n = plain(f); for (const s of songs) { const title = plain(s.title); const artist = plain(String(s.artist || '').split('|')[0]);
    all.push({ i, id: s.id, score: Math.max(alike(n, title), artist ? alike(n, artist + ' ' + title) : 0) }); } });
  all.sort((x, y) => y.score - x.score);
  const out = files.map(() => ({ id: null, sure: false })); const used = new Set();
  for (const m of all) {
    if (m.score < 0.55) break;
    if (out[m.i].id !== null || used.has(m.id)) continue;
    const rival = all.find((o) => o.i === m.i && o.id !== m.id && !used.has(o.id));
    out[m.i] = { id: m.id, sure: m.score >= 0.8 && (!rival || m.score - rival.score >= 0.08) }; used.add(m.id);
  }
  return out;
}
