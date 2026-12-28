// Words with times: which line is being sung, and when each of its words is.
export type Timed = { at: number; line: string; /** When each word is sung, when the words say it themselves. */ words?: number[] };
export type Sung = { at: number; until: number; text: string; words: { text: string; at: number }[] };
const secs = (m: string, s: string, part?: string) => Number(m) * 60 + Number(s) + (part ? Number('0.' + part) : 0);

/** "[01:23.45] words" lines (synced lyrics), each word with its own <01:23.45> or not; null when the words have no times. */
export function syncedLines(text: string): Timed[] | null {
  const out: Timed[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const times = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!times.length) continue;
    const said = raw.replace(/\[[^\]]*\]/g, ''); const line = said.replace(/<\d[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const own: number[] = []; let at: number | null = null; let all = true;
    for (const part of said.split(/(<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>)/)) {
      const t = part.match(/^<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>$/);
      if (t) at = secs(t[1], t[2], t[3]); else for (const w of part.split(/\s+/)) if (w) { if (at === null) all = false; own.push(at ?? 0); }
    }
    // (Said more than once: its words' own times are only right the first time.)
    for (const m of times) out.push({ at: secs(m[1], m[2], m[3]), line, ...(all && own.length && times.length === 1 ? { words: own } : {}) });
  }
  return out.length >= 3 ? out.sort((a, b) => a.at - b.at) : null;
}
/** Each line with its words' times. A line without them: they're spread over how long it lasts (not over a long silence after it). */
export function sungLines(lines: Timed[]): Sung[] {
  return lines.flatMap((l, i) => {
    const words = l.line.split(/\s+/).filter(Boolean); if (!words.length) return [];
    const next = i + 1 < lines.length ? lines[i + 1].at : Infinity; const long = Math.min(next - l.at, Math.max(4, words.length * 0.9));
    const at = l.words?.length === words.length ? l.words : words.map((_, k) => l.at + (long * k) / words.length);
    return [{ at: l.at, until: Math.min(next, Math.max(l.at + long, at[at.length - 1]) + 5), text: l.line, words: words.map((text, k) => ({ text, at: at[k] })) }];
  });
}
/** The name shows this long from the song's start. */
export const NAME_FIRST = 5;
/** The line to show at this second, or -1: the song's name. */
export const lineAt = (lines: Sung[], at: number) => (at < NAME_FIRST ? -1 : lines.findIndex((l) => at >= l.at && at < l.until));
/** When what shows next changes. */
export const changeAfter = (lines: Sung[], at: number) => Math.min(...[NAME_FIRST, ...lines.flatMap((l) => [l.at, l.until])].filter((x) => x > at), Infinity);
