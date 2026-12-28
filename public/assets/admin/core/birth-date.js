/**
 * The date of birth out of what was read from an ID (see id-reader.js). It answers only when it's sure: a date beside the words
 * "date of birth", or the coded lines of a passport or card, whose own check digit has to agree. Anything else is null.
 */
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12, يناير: 1, فبراير: 2, مارس: 3, ابريل: 4, مايو: 5, يونيو: 6, يوليو: 7, اغسطس: 8, سبتمبر: 9, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12 };
const DAY = 864e5;

export const plain = (text) => String(text || '').replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[\u06f0-\u06f9]/g, (d) => d.charCodeAt(0) - 0x6f0)
  .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u0640\u064b-\u0652]/g, '').replace(/[أإآ]/g, 'ا').toLowerCase();

const real = (y, m, d) => { const at = Date.UTC(y, m - 1, d); const back = new Date(at); return back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? at : null; };
let hijri = null;
/** A Hijri day (Umm al-Qura) as a day of ours. */
export function fromHijri(y, m, d) {
  if (y < 1300 || y > 1500 || m < 1 || m > 12 || d < 1 || d > 30) return null;
  hijri ||= new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });
  const near = Math.floor((11 * y + 3) / 30) + 354 * y + 30 * m - Math.floor((m - 1) / 2) + d + 1948440 - 385;
  for (const off of [0, 1, -1, 2, -2, 3, -3]) {
    const at = (near + off - 2440588) * DAY; const p = Object.fromEntries(hijri.formatToParts(at).map((x) => [x.type, x.value]));
    if (Number.parseInt(p.year, 10) === y && Number(p.month) === m && Number(p.day) === d) return at;
  }
  return null;
}

/** Every date in a line: { at, or (the same with day and month the other way round), from, to }. */
function datesIn(line) {
  const out = []; const add = (y, m, d, hit) => {
    const at = y >= 1300 && y <= 1500 ? fromHijri(y, m, d) : y >= 1900 && y <= 2100 ? real(y, m, d) : null; if (at === null) return;
    out.push({ at, or: y >= 1900 && d <= 12 && m !== d ? real(y, d, m) : at, from: hit.index, to: hit.index + hit[0].length });
  };
  for (const hit of line.matchAll(/(?<!\d)(\d{4})\s?[/.\-]\s?(\d{1,2})\s?[/.\-]\s?(\d{1,2})(?!\d)/g)) add(+hit[1], +hit[2], +hit[3], hit);
  for (const hit of line.matchAll(/(?<!\d)(\d{1,2})\s?[/.\-]\s?(\d{1,2})\s?[/.\-]\s?(\d{4})(?!\d)/g)) add(+hit[3], +hit[2], +hit[1], hit);
  for (const hit of line.matchAll(/(?<!\d)(\d{1,2})[\s/.\-]*([a-z]{3,9}|[\u0621-\u064a]{4,7})[\s/.\-]*(\d{4})(?!\d)/g)) { const m = MONTHS[hit[2]] || MONTHS[hit[2].slice(0, 3)]; if (m) { const n = out.length; add(+hit[3], m, +hit[1], hit); if (out.length > n) out[n].or = out[n].at; } }
  return out;
}

const digit = (text) => [...text].reduce((n, c, i) => n + (/\d/.test(c) ? +c : c === '<' ? 0 : c.charCodeAt(0) - 55) * [7, 3, 1][i % 3], 0) % 10;
/** The coded lines of a passport or card: the date only when both of its check digits agree. */
function coded(text, now) {
  for (const line of String(text).toUpperCase().split('\n').map((l) => l.replace(/\s/g, ''))) {
    const m = line.match(/^.{9}[\dO][A-Z<0]{3}([\dO]{6})([\dO])[MFX<]([\dO]{6})([\dO])/) || line.match(/^([\dO]{6})([\dO])[MFX<]([\dO]{6})([\dO])[A-Z<]{3}/); if (!m) continue;
    const [born, one, ends, two] = m.slice(1).map((v) => v.replace(/O/g, '0')); if (digit(born) !== +one || digit(ends) !== +two) continue;
    const y = +born.slice(0, 2); const year = 2000 + y > new Date(now).getUTCFullYear() ? 1900 + y : 2000 + y; const at = real(year, +born.slice(2, 4), +born.slice(4)); if (at !== null) return at;
  }
  return null;
}

const BORN = /birth|b[il1]rth|born|\bd\.?o\.?b\b|الميلاد|ميلاد|المبلاد/; const OTHER = /expir|issue|valid|انتهاء|الانتهاء|اصدار|الاصدار|صلاحي/;
/** A line that's about the date of birth (not the place), and one that's about another date. */
export const isBirth = (line) => BORN.test(plain(line)) && (!/place|مكان|بلد/.test(plain(line)) || /date|تاريخ/.test(plain(line)));
export const isOther = (line) => OTHER.test(plain(line));
/** The date of birth, or null when it isn't sure of one. */
export function birthFrom(text, now = Date.now()) {
  const lines = plain(text).split('\n').map((l) => l.trim()).filter(Boolean); const found = []; const code = coded(text, now); if (code !== null) found.push({ at: code, or: code });
  lines.forEach((line, i) => {
    if (!isBirth(line)) return; const label = line.search(BORN); const other = line.search(OTHER);
    // The one on its own line, or else on the next, where nothing there says it's another date.
    let near = datesIn(line); if (near.length && other >= 0) near = [near.sort((a, b) => Math.abs(a.from - label) - Math.abs(b.from - label))[0]].filter((x) => Math.abs(x.from - label) < Math.abs(x.from - other));
    if (!near.length && lines[i + 1] && other < 0 && !OTHER.test(lines[i + 1]) && !BORN.test(lines[i + 1])) near = datesIn(lines[i + 1]);
    found.push(...near);
  });
  if (!found.length) return null;
  // The same day written both ways (Hijri and ours) may be a day apart; two different ones say it isn't sure.
  if (Math.max(...found.map((f) => f.at)) - Math.min(...found.map((f) => f.at)) > 2 * DAY) return null;
  const { at, or } = found[0]; const age = ageAt(at, now); if (age < 5 || age > 110) return null;
  // Where day and month could be the other way round and it matters, it isn't sure either.
  return or !== null && (ageAt(or, now) >= 18) !== (age >= 18) ? null : at;
}
/** How old someone born then is today, in Saudi Arabia. */
export function ageAt(born, now = Date.now()) {
  const b = new Date(born); const n = new Date(now + 3 * 36e5); const y = n.getUTCFullYear() - b.getUTCFullYear();
  return n.getUTCMonth() > b.getUTCMonth() || (n.getUTCMonth() === b.getUTCMonth() && n.getUTCDate() >= b.getUTCDate()) ? y : y - 1;
}
