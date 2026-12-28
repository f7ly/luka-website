// Putting times on a song's words, one tap a line. (The same as the app's own: app/src/lib/timeWords.ts.)
const TIME = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
/** The lines there are to sing: with the time each already has. (A name in brackets alone, like [Chorus], isn't one.) */
export function linesOf(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const times = [...raw.matchAll(TIME)].map((m) => Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0));
    const line = raw.replace(/\[[^\]]*\]/g, '').replace(/<\d[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); if (!line) continue;
    for (const at of times.length ? times : [null]) out.push({ text: line, at });
  }
  return out.every((l) => l.at !== null) ? out.sort((a, b) => a.at - b.at) : out;
}
const two = (n) => String(n).padStart(2, '0');
export const stamp = (at) => { const c = Math.max(0, Math.round(at * 100)); return `[${two(Math.floor(c / 6000))}:${two(Math.floor(c / 100) % 60)}.${two(c % 100)}]`; };
export const written = (lines) => lines.map((l) => (l.at === null ? '' : stamp(l.at) + ' ') + l.text).join('\n');
/** The next line starts now. (Not before the one above it: after going back, that one plays again first.) */
export const tapped = (lines, next, at) => (at <= (lines[next - 1]?.at ?? -1) ? lines : lines.map((l, i) => (i === next ? { ...l, at } : l)));
/** Back to this line: it and all after it wait for their taps again. */
export const backTo = (lines, i) => lines.map((l, k) => (k >= i ? { ...l, at: null } : l));
/** Where the song goes when you go back to a line: a little before it. */
export const before = (lines, i) => Math.max(0, (lines[i]?.at ?? lines[i - 1]?.at ?? 0) - 3);
export const clock = (s) => Math.floor(s / 60) + ':' + two(Math.floor(s % 60));
