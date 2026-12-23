// Many reads, one trip. A page asks the database 10 to 50 small questions, and each was a request of its
// own: slow (six at a time) and, past 50 in one go, refused — which showed as people without a name or
// a picture. Here the reads asked in the same moment go together as one call to app_reads and come back
// together. What it can't put in words of its own (joins, odd filters) is asked alone, as before.

const NAME = /^[a-z_][a-z0-9_]*$/i;
const OPS = new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'is', 'in', 'cs', 'ov', 'like', 'ilike']);
const plain = (v) => { try { return decodeURIComponent(v.replace(/\+/g, ' ')); } catch { return null; } };

/** Cuts at the commas that aren't inside brackets or quotes. */
function pieces(text) {
  const out = []; let depth = 0; let quoted = false; let cur = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\' && quoted) { cur += c + (text[++i] ?? ''); continue; }
    if (c === '"') quoted = !quoted;
    if (!quoted) { if (c === '(' || c === '{') depth++; if (c === ')' || c === '}') depth--; }
    if (c === ',' && !depth && !quoted) { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur || out.length) out.push(cur);
  return out;
}
const bare = (v) => (/^".*"$/s.test(v) ? v.slice(1, -1).replace(/\\(.)/g, '$1') : v);

/** "eq.5" of a column, as [column, not, op, value]. Null when it isn't one of the plain ones. */
function condition(col, said) {
  if (!NAME.test(col)) return null;
  let no = false;
  if (said.startsWith('not.')) { no = true; said = said.slice(4); }
  const dot = said.indexOf('.'); if (dot < 0) return null;
  const op = said.slice(0, dot); let v = said.slice(dot + 1);
  if (!OPS.has(op)) return null;
  if (op === 'is' && !/^(null|true|false)$/.test(v)) return null;
  if (op === 'in') { if (!/^\(.*\)$/s.test(v)) return null; return [col, no, op, pieces(v.slice(1, -1)).map(bare)]; }
  if (op === 'like' || op === 'ilike') v = v.replace(/\*/g, '%');
  return [col, no, op, v];
}
/** or=(a.eq.1,and(b.gt.2,c.is.null)) as { any: [...] } / { all: [...] }. */
function group(text, any) {
  if (!/^\(.*\)$/s.test(text)) return null;
  const list = [];
  for (const p of pieces(text.slice(1, -1))) {
    let one;
    if (p.startsWith('and(')) one = group(p.slice(3), false);
    else if (p.startsWith('or(')) one = group(p.slice(2), true);
    else if (p.startsWith('not.and(') || p.startsWith('not.or(')) return null;
    else { const dot = p.indexOf('.'); one = dot < 0 ? null : condition(p.slice(0, dot), unquoted(p.slice(dot + 1))); }
    if (!one) return null;
    list.push(one);
  }
  return list.length ? (any ? { any: list } : { all: list }) : null;
}
// Inside or=(…) a value may be wrapped in quotes to hold commas and dots.
const unquoted = (said) => said.replace(/^((?:not\.)?[a-z]+\.)"(.*)"$/s, (_, head, v) => head + v.replace(/\\(.)/g, '$1'));

/** A read in the REST API's words, as plain parts; null when it must be asked alone. */
export function readParts(table, query) {
  if (!NAME.test(table)) return null;
  const out = { t: table, c: [], w: [], o: [], l: 1000, s: 0 };
  for (const part of String(query || '').split('&').filter(Boolean)) {
    const eq = part.indexOf('='); if (eq < 0) return null;
    const key = plain(part.slice(0, eq)); const v = plain(part.slice(eq + 1));
    if (key === null || v === null) return null;
    if (key === 'select') { if (v === '*') continue; const cols = v.split(','); if (!cols.every((c) => NAME.test(c))) return null; out.c = cols; }
    else if (key === 'order') {
      for (const o of v.split(',')) {
        const [col, ...how] = o.split('.');
        if (!NAME.test(col) || how.some((h) => !['asc', 'desc', 'nullsfirst', 'nullslast'].includes(h))) return null;
        const desc = how.includes('desc');
        out.o.push([col, desc, how.includes('nullsfirst') ? true : how.includes('nullslast') ? false : desc]);
      }
    } else if (key === 'limit') { if (!/^\d+$/.test(v)) return null; out.l = Math.min(1000, Number(v)); }
    else if (key === 'offset') { if (!/^\d+$/.test(v)) return null; out.s = Number(v); }
    else if (key === 'or' || key === 'and') { const g = group(v, key === 'or'); if (!g) return null; out.w.push(g); }
    else { const c = condition(key, v); if (!c) return null; out.w.push(c); }
  }
  return out;
}

const MOST = 40;
/** One per request served: reads asked within the same moment leave together. */
export class OneTrip {
  constructor(send) { this.send = send; this.waiting = []; this.off = false; }

  /** The answer, or undefined when this read has to be asked alone. */
  ask(table, query) {
    if (this.off) return undefined;
    const parts = readParts(table, query);
    // Big ones (the catalog's pages) travel side by side, not one behind the other.
    if (!parts || (parts.l >= 500 && parts.t === 'app_tracks')) return undefined;
    return new Promise((ok) => {
      this.waiting.push({ parts, ok });
      if (this.waiting.length === 1) setTimeout(() => this.go(), 1);
      else if (this.waiting.length >= MOST) this.go();
    });
  }

  async go() {
    const list = this.waiting; this.waiting = [];
    if (!list.length) return;
    let answers = null;
    try { answers = await this.send(list.map((x) => x.parts)); } catch { answers = null; }
    // The call itself failed: these, and the rest of this request's, are asked one by one.
    if (!Array.isArray(answers) || answers.length !== list.length) { this.off = true; list.forEach((x) => x.ok(ALONE)); return; }
    // One that failed by itself is asked alone too, so its error is the real one.
    list.forEach((x, i) => x.ok(Array.isArray(answers[i]) ? answers[i] : ALONE));
  }
}
export const ALONE = Symbol('ask it alone');
