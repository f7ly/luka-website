// A page asks the database its questions one after another: who you follow, then their waves, then who made them…
// up to ten waits in a row, each a trip. What a page asked last time is almost always what it asks this time, so
// beside the database those questions are remembered (never the answers) and all asked at once as the page opens.
// The page then finds each one answered, or on its way (see memory.js). What has changed since is asked as before.
const MOST = 90; const LONG = 6000; const DAYS = 14; const PAGES = 500;
// Typed searches and names being tried are one of a kind; signing in is asked first anyway.
const ONCE = /[?&](q|before|after|cursor|from|offset|have)=|\/(search|username|catalog|ping)/;
const PRIVATE = /^app_(sessions|private|backup_codes|security_log|sign_ins)$|%40|@/;
const TIMES = /20\d\d-\d\d-\d\dT\d\d(?::|%3A)\d\d(?::|%3A)\d\d(?:\.\d+)?Z/gi;

/** "Since an hour ago", asked again later, is a different hour: moved along with the clock. A time that isn't
 *  a round while back (when something was made) stays as it is. */
export const moved = (text, then, now) => text.replace(TIMES, (at) => {
  const t = Date.parse(at.replace(/%3A/gi, ':')); const back = then - t; const off = Math.abs(back - Math.round(back / 60e3) * 60e3);
  if (!Number.isFinite(t) || off > 1500) return at;
  const next = new Date(now - Math.round(back / 60e3) * 60e3).toISOString();
  return /%3A/i.test(at) ? next.replace(/:/g, '%3A') : next;
});
const plain = (list, at) => moved(JSON.stringify(list), at, 0);

export class Ahead {
  constructor(storage = null, now = () => Date.now()) { this.storage = storage; this.now = now; this.pages = new Map(); this.writes = 0; }

  /** This page for this person, without saying who: nothing for what's asked once. */
  async key(request, url) {
    const path = url.pathname + url.search; const who = request.headers.get('authorization') || '';
    if (request.method !== 'GET' || ONCE.test(path) || path.length > 300) return null;
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(who + ' ' + path)));
    return 'page:' + Array.from(bytes.slice(0, 14), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  async known(key) {
    if (this.pages.has(key)) return this.pages.get(key);
    const kept = (await this.storage?.get(key).catch(() => null)) || null;
    if (kept && !this.pages.has(key)) this.pages.set(key, kept);
    return this.pages.get(key) || null;
  }
  /** Asks all of it now; nobody waits for the answers here. */
  async ask(key, db) {
    const page = await this.known(key); if (!page) return 0;
    const now = this.now();
    for (const [kind, name, said] of page.list) {
      const text = moved(said, page.at, now);
      Promise.resolve().then(() => (kind === 'rpc' ? db.rpc(name, JSON.parse(text)) : db.select(name, text))).catch(() => {});
    }
    return page.list.length;
  }
  /** What the page asked this time, for the next. */
  learn(key, asked) {
    const seen = new Set(); const list = [];
    for (const q of asked) {
      if (q.big || PRIVATE.test(q.name) || PRIVATE.test(q.said) || q.said.length > LONG) continue;
      const id = q.kind + q.name + q.said; if (seen.has(id)) continue;
      seen.add(id); list.push([q.kind, q.name, q.said]); if (list.length >= MOST) break;
    }
    // One question is one wait either way.
    if (list.length < 2) return;
    const at = this.now(); const had = this.pages.get(key); const same = had && plain(had.list, had.at) === plain(list, at);
    this.pages.delete(key); this.pages.set(key, { at, list, kept: same ? had.kept : at });
    if (this.pages.size > PAGES) this.pages.delete(this.pages.keys().next().value);
    // Written down so it's there after a quiet while: when it changed, or once a day.
    if (!this.storage || (same && at - (had.kept || 0) < 864e5)) return;
    this.pages.get(key).kept = at;
    this.storage.put(key, this.pages.get(key), { allowUnconfirmed: true }).catch(() => {});
    if (++this.writes % 300 === 1) this.clean().catch(() => {});
  }
  async clean() {
    const old = this.now() - DAYS * 864e5; const gone = [];
    for (const [key, page] of await this.storage.list({ prefix: 'page:', limit: 5000 })) if (!(page?.kept > old)) gone.push(key);
    for (let i = 0; i < gone.length; i += 100) await this.storage.delete(gone.slice(i, i + 100), { allowUnconfirmed: true });
  }
}
