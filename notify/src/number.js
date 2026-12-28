// The number that sends. Linked once, with a code typed on its own phone; after that it connects from what's kept here, for a
// few seconds at a time. Nothing people write to it is read, kept or logged: every chat but its own notes is left alone
// (and, during a try, the one phone being tried: only that an answer came is noted, never what it says).
import { DurableObject } from 'cloudflare:workers';
import makeWASocket, { Browsers, jidNormalizedUser } from '@whiskeysockets/baileys';
import { store } from './store.js';
import { WORDS, fill, wrongWords } from './words.js';

const quiet = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, child() { return quiet; } };
const GB = 0.128; const MOST = 1500; /** Messages in a day, whatever they are. */ const LETTERS = 300; const KEPT = 1000;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)); const today = () => new Date().toISOString().slice(0, 10);
// What's said here is given back to the clock, which writes it down: a line of this object's own shows only once all its work is over.
const told = [];
const say = (o) => { told.push({ at: new Date().toISOString(), ...o }); };
const why = (e) => String(e?.message || e).replace(/\d{7,}/g, '…').slice(0, 200);

export class Alerts extends DurableObject {
  #busy = false; #also = new Set(); // (who is being written to, under both the names WhatsApp has for them)
  #line = null; #letters = new Map();
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS sent (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, lang TEXT NOT NULL, who TEXT NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, ms INTEGER NOT NULL DEFAULT 0, why TEXT NOT NULL DEFAULT '')");
    this.sql.exec('CREATE TABLE IF NOT EXISTS words (kind TEXT NOT NULL, lang TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY (kind, lang))');
  }
  /** `ask`: what to do and when it was asked ("link:…", "test:…", "try:…", "forget:…"). Each is done once, and an old one isn't done at all. */
  async tick(ask, phone, to) { try { await this.#awake(); await this.#tick(ask, phone, to); } catch (e) { say({ failed: why(e) }); } return told.splice(0); }
  async #tick(ask, phone, to) {
    const [what, at] = String(ask || '').split(':'); const db = this.ctx.storage;
    if (this.#busy || this.#line || !Number(at) || Date.now() - Number(at) > 20 * 60e3 || (await db.get('did')) === ask) return;
    const day = 'spent:' + new Date().toISOString().slice(0, 10); const spent = (await db.get(day)) || 0; if (spent > MOST) return say({ did: 'stopped', why: 'the day’s limit' });
    // The same way the site's messages go, to the number itself.
    if (what === 'self') { await db.put('did', ask); const r = await Promise.all(['ar', 'en'].map((lang) => this.send({ to: phone, kind: 'ticket_new', lang, values: { number: 0 } }))); return say({ did: 'self', got: r.map((x) => x.state || x.no), log: (await this.look()).log.slice(0, 2).map(({ state, tries, ms, why: no }) => [state, tries, ms, no]) }); }
    await db.put('did', ask); this.#busy = true; const start = Date.now(); let ready; const code = new Promise((r) => { ready = r; });
    // (Linking goes on after this call: the clock knocks every minute and keeps it awake.)
    const work = this.#work(what, what === 'try' ? to : phone, ready, day, spent, start); this.ctx.waitUntil(work); await (what === 'link' || what === 'try' ? Promise.race([code, work]) : work);
  }
  async #work(what, phone, ready, day, spent, start) {
    const db = this.ctx.storage;
    try { if (what === 'link') await this.#link(phone, ready); else if (what === 'test') await this.#test(); else if (what === 'try') await this.#try(phone, ready); else if (what === 'forget') await this.#forget(); }
    catch (e) { say({ did: what, failed: why(e) }); }
    finally { this.#busy = false; await db.put(day, spent + ((Date.now() - start) / 1000) * GB); say({ did: what, took: Date.now() - start, spent: Math.round(spent + ((Date.now() - start) / 1000) * GB) }); }
  }

  /** One connection. `on(u, sock)` hears how it goes; resolves with why it closed, or 'time' when it's been open long enough. */
  async #connect(on, most) {
    const began = Date.now();
    const s = store(this.ctx.storage, 'alerts'); const auth = await s.open(); const own = () => jidNormalizedUser(auth.creds.me?.id || '');
    const sock = makeWASocket({ auth: { creds: auth.creds, keys: auth.keys }, logger: quiet, browser: Browsers.macOS('Chrome'), syncFullHistory: false, getMessage: async (key) => this.#letters.get(key?.id)?.message, shouldSyncHistoryMessage: () => false, markOnlineOnConnect: false, generateHighQualityLinkPreview: false, shouldIgnoreJid: (jid) => Boolean(jid) && !this.#also.has(jidNormalizedUser(jid)) && own() !== '' && jidNormalizedUser(jid) !== own() && !(auth.creds.me?.lid && jidNormalizedUser(jid) === jidNormalizedUser(auth.creds.me.lid)) });
    let saving = Promise.resolve(); const keep = () => (saving = saving.then(() => s.keep(auth.creds)).catch((e) => say({ keeping: why(e) })));
    sock.ev.on('creds.update', (u) => { Object.assign(auth.creds, u); keep(); });
    const end = await new Promise((done) => {
      const timer = setTimeout(() => done({ time: true }), most); const over = (r) => { clearTimeout(timer); done(r); };
      sock.ev.on('connection.update', (u) => { if (u.connection === 'close') over({ code: u.lastDisconnect?.error?.output?.statusCode || 0, said: why(u.lastDisconnect?.error || '') }); else Promise.resolve(on(u, sock, auth, over)).catch((e) => over({ failed: why(e) })); });
    });
    try { sock.end(undefined); } catch { /* closed already */ }
    await keep();
    if (end.code === 401 && auth.creds.account) { await s.forget(); auth.creds.account = undefined; await this.ctx.storage.put('state', { linked: false, since: new Date().toISOString(), why: 'out' }); }
    return { ...end, registered: Boolean(auth.creds.account), auth, stayed: Date.now() - began };
  }

  async #link(phone, ready) {
    const s = store(this.ctx.storage, 'alerts'); if ((await s.open()).creds.account) return say({ did: 'link', already: true });
    await s.forget(); let asked = false;
    const one = await this.#connect(async (u, sock) => { if (u.qr && !asked) { asked = true; const code = await sock.requestPairingCode(String(phone).replace(/\D/g, '')); const shown = code.slice(0, 4) + '-' + code.slice(4); say({ code: shown }); ready(shown); } }, 170e3);
    say({ did: 'link', closed: one.code || 0, said: one.said || one.failed || '', linked: one.registered });
    if (one.registered) { await this.ctx.storage.put('state', { linked: true, since: new Date().toISOString() }); await this.#test(); }
  }

  /** From what's kept, with no QR and no code: opens, writes to its own notes, and waits for WhatsApp to say it got it. */
  async #test() {
    const start = Date.now(); const r = { open: 0, asked: false, sent: 0, got: 0 }; let id = '';
    for (let turn = 0; turn < 3; turn++) {
      const end = await this.#connect(async (u, sock, auth, over) => {
        if (u.qr) { r.asked = true; return over({ failed: 'it asked for the QR' }); }
        if (u.connection !== 'open' || r.open) return;
        r.open = Date.now() - start; const me = jidNormalizedUser(auth.creds.me.id);
        sock.ev.on('messages.update', (all) => { for (const m of all) if (m.key?.id === id && Number(m.update?.status) >= 2 && !r.got) { r.got = Date.now() - start; setTimeout(() => over({ fine: true }), 2500); } });
        const m = await sock.sendMessage(me, { text: 'LuKaWaves: تجربة الربط ✅' }); id = m?.key?.id || ''; r.sent = Date.now() - start;
      }, 30e3);
      Object.assign(r, { code: end.code || 0, said: end.said || end.failed || '', linked: end.registered });
      if (r.open || end.code !== 515) break; // (right after linking, WhatsApp asks for a new connection)
    }
    say({ did: 'test', ...r });
  }

  /** One made-up code to one phone that said yes to it: did it reach the phone, was it read, and does an answer come back? */
  async #try(phone, ready) {
    const to = String(phone || '').replace(/\D/g, ''); if (!/^9665\d{8}$/.test(to)) return say({ did: 'try', failed: 'no phone to try' });
    const start = Date.now(); const since = () => Date.now() - start; const r = { found: null, open: 0, sent: 0, server: 0, phone: 0, read: 0, answer: 0 }; let id = '';
    const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    try {
      const end = await this.#connect(async (u, sock, auth, over) => {
        if (u.qr) return over({ failed: 'it asked for the QR' });
        if (u.connection !== 'open' || r.open) return;
        r.open = since(); const [who] = (await sock.onWhatsApp(to)) || []; r.found = Boolean(who?.exists); if (!r.found) return over({ failed: 'not on WhatsApp' });
        const jid = jidNormalizedUser(who.jid); this.#also.add(jid);
        const status = (n) => { if (n >= 2 && !r.server) r.server = since(); if (n >= 3 && !r.phone) { r.phone = since(); say({ did: 'try', ...r }); ready(); } if (n >= 4 && !r.read) r.read = since(); };
        sock.ev.on('messages.update', (all) => { for (const m of all) if (id && m.key?.id === id) status(Number(m.update?.status) || 0); });
        sock.ev.on('messages.upsert', ({ messages }) => { for (const m of messages) if (!m.key?.fromMe && this.#also.has(jidNormalizedUser(m.key?.remoteJid || '')) && !r.answer) { r.answer = since(); setTimeout(() => over({ fine: true }), 2500); } });
        const lid = await sock.signalRepository?.lidMapping?.getLIDForPN(jid).catch(() => null); if (lid) this.#also.add(jidNormalizedUser(lid)); r.names = this.#also.size;
        const m = await sock.sendMessage(jid, { text: `رمز LuKaWaves التجريبي: *${code}*\nهذي تجربة فقط، رد بأي كلمة عشان نتأكد أن الرد يوصل.` }); id = m?.key?.id || ''; r.sent = since();
      }, 170e3);
      say({ did: 'try', ...r, code: end.code || 0, said: end.said || end.failed || '', linked: end.registered });
    } finally { this.#also.clear(); }
  }

  // ---- What the site asks for (see index.js › Notify) ----

  /** The line everyone writing at the same moment shares. It's opened when there's something to send, and closed a few seconds after the last one. */
  #open() {
    if (this.#line) return this.#line.up;
    const line = (this.#line = { over: () => {}, using: 0, timer: 0 });
    line.up = new Promise((ok, no) => {
      line.done = this.#connect(async (u, sock, auth, over) => {
        line.over = over; if (u.qr) return over({ failed: 'not linked' }); if (u.connection !== 'open') return;
        sock.ev.on('messages.update', (all) => { for (const m of all) this.#letters.get(m.key?.id)?.told(Number(m.update?.status) || 0); });
        await this.ctx.storage.put('seen', Date.now()); ok(sock); this.#rest();
      }, 110e3).then(async (end) => {
        if (this.#line === line) { this.#line = null; this.#also.clear(); this.#letters.clear(); } clearTimeout(line.timer); no(new Error(end.failed || end.said || (end.time ? 'closed' : 'closed ' + (end.code || ''))));
        const day = 'spent:' + today(); await this.ctx.storage.put(day, ((await this.ctx.storage.get(day)) || 0) + (end.stayed / 1000) * GB);
      }, (e) => { if (this.#line === line) this.#line = null; no(e); });
    });
    line.up.catch(() => {}); this.ctx.waitUntil(line.done); return line.up;
  }
  #rest() { const line = this.#line; if (!line) return; clearTimeout(line.timer); if (!line.using) line.timer = setTimeout(() => line.over({ fine: true }), 6000); }

  /** One message: { id, state: 'sent' | 'delivered' }, or { no }. It's tried three times under one id, so nobody gets it twice. */
  async send({ to, kind, lang, values }) {
    const phone = String(to || '').replace(/\D/g, ''); const words = WORDS[kind]; const l = lang === 'en' ? 'en' : 'ar'; if (!words || !/^\d{10,15}$/.test(phone)) return { no: 'wrong' };
    const db = this.ctx.storage; const start = Date.now(); const day = today();
    const { id: row } = this.sql.exec('INSERT INTO sent (at, day, kind, lang, who, state) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', new Date().toISOString(), day, kind, l, phone.slice(0, 3) + ' •••• ' + phone.slice(-4), 'sending').one();
    this.sql.exec('DELETE FROM sent WHERE id <= ?', row - KEPT);
    const note = (state, tries, no = '') => this.sql.exec('UPDATE sent SET state = ?, tries = ?, ms = ?, why = ? WHERE id = ?', state, tries, Date.now() - start, no, row);
    const refuse = (no, tries = 0) => { note('failed', tries, no); return { no }; };
    if ((await this.#state()).linked !== true) return refuse('link');
    if (this.sql.exec("SELECT COUNT(*) AS n FROM sent WHERE day = ? AND state <> 'failed'", day).one().n > LETTERS || ((await db.get('spent:' + day)) || 0) > MOST) return refuse('day');
    for (let i = 0; this.#busy && i < 10; i++) await wait(500); if (this.#busy) return refuse('busy');
    const text = fill(this.#words(kind, l), values); let id = ''; let why0 = 'line'; let level = 0; let heard = () => {};
    const reached = (n, ms) => new Promise((ok) => { const t = setTimeout(() => ok(level >= n), ms); heard = () => { if (level >= n) { clearTimeout(t); ok(true); } }; heard(); });
    for (let turn = 1; turn <= 3; turn++) {
      if (turn > 1) await wait(turn * 400);
      let line = null;
      try {
        const sock = await Promise.race([this.#open(), wait(9000).then(() => { throw new Error('slow'); })]); line = this.#line; if (!line) continue; line.using++; clearTimeout(line.timer);
        const [who] = (await sock.onWhatsApp(phone)) || []; if (who && !who.exists) return refuse('gone', turn); if (!who) { why0 = 'line'; continue; }
        const jid = jidNormalizedUser(who.jid); this.#also.add(jid); const lid = await sock.signalRepository?.lidMapping?.getLIDForPN(jid).catch(() => null); if (lid) this.#also.add(jidNormalizedUser(lid));
        id ||= '3EB0' + [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
        const letter = this.#letters.get(id) || { told: (n) => { if (n <= level) return; level = n; if (n >= 3) note('delivered', turn); heard(); } }; this.#letters.set(id, letter);
        const m = await sock.sendMessage(jid, { text }, { messageId: id }); letter.message = m?.message;
        if (!(await reached(2, 6000))) { why0 = 'unanswered'; continue; }
        if (level < 3) note('sent', turn);
        const there = await reached(3, 2500);
        return { id, state: there ? 'delivered' : 'sent' };
      } catch (e) { why0 = /not linked/.test(why(e)) ? 'link' : 'line'; console.error(JSON.stringify({ number: 'alerts', turn, failed: why(e) })); if (why0 === 'link') break; } finally { if (line) { line.using--; if (line === this.#line) this.#rest(); } }
    }
    return refuse(why0, 3);
  }
  #words(kind, lang) { return this.sql.exec('SELECT text FROM words WHERE kind = ? AND lang = ?', kind, lang).toArray()[0]?.text || WORDS[kind][lang]; }

  /** Linked or not. (The first time it's read from the session itself.) */
  async #state() {
    const kept = await this.ctx.storage.get('state'); if (kept) return kept;
    const now = { linked: Boolean((await store(this.ctx.storage, 'alerts').open()).creds.account), since: new Date().toISOString() }; if (now.linked) await this.ctx.storage.put('state', now); return now;
  }
  /** WhatsApp forgets a linked device that's never seen: twice a day it opens the line for a moment, message or not. */
  async #awake() {
    if (this.#busy || this.#line || Date.now() - ((await this.ctx.storage.get('seen')) || 0) < 12 * 36e5 || (await this.#state()).linked !== true) return;
    await this.ctx.storage.put('seen', Date.now() - 11 * 36e5); // (an hour before it's tried again, if it fails)
    await this.#open().then(() => say({ did: 'awake' }), (e) => say({ did: 'awake', failed: why(e) }));
  }

  /** For the dashboard: how the number is doing, what was sent, and the words. No whole number and no code in any of it. */
  async look() {
    const day = today(); const n = (state) => this.sql.exec('SELECT COUNT(*) AS n FROM sent WHERE day = ? AND state = ?', day, state).one().n; const s = await this.#state(); const seen = await this.ctx.storage.get('seen');
    return { linked: s.linked, since: s.since, open: Boolean(this.#line), seen: seen ? new Date(seen).toISOString() : '', today: { sent: n('sent'), delivered: n('delivered'), failed: n('failed'), most: LETTERS, spent: Math.round((await this.ctx.storage.get('spent:' + day)) || 0), mostSpent: MOST },
      log: this.sql.exec('SELECT id, at, kind, lang, who, state, tries, ms, why FROM sent ORDER BY id DESC LIMIT 100').toArray(),
      words: Object.keys(WORDS).map((kind) => ({ kind, needs: WORDS[kind].needs, ar: this.#words(kind, 'ar'), en: this.#words(kind, 'en') })) };
  }
  /** Changes one of the messages; '' puts back what it started as. */
  setWords(kind, lang, text) {
    if (text === '') { this.sql.exec('DELETE FROM words WHERE kind = ? AND lang = ?', String(kind), String(lang)); return {}; }
    const no = wrongWords(kind, lang, text); if (no) return { no }; this.sql.exec('INSERT OR REPLACE INTO words (kind, lang, text) VALUES (?, ?, ?)', kind, lang, String(text).trim()); return {};
  }
  /** Links it again, from the dashboard: the code to type on the number's own phone. */
  async relink(phone) {
    if ((await this.#state()).linked) return { no: 'linked' }; if (this.#busy || this.#line) return { no: 'busy' };
    this.#busy = true; let code = ''; let ready; const came = new Promise((ok) => { ready = ok; }); const day = 'spent:' + today(); const start = Date.now();
    const work = this.#link(phone, (c) => { code = c; ready(); }).catch((e) => say({ did: 'link', failed: why(e) })).finally(async () => { this.#busy = false; ready(); await this.ctx.storage.put(day, ((await this.ctx.storage.get(day)) || 0) + ((Date.now() - start) / 1000) * GB); });
    this.ctx.waitUntil(work); await came; return code ? { code } : { no: 'line' };
  }

  async #forget() {
    await this.#connect(async (u, sock, auth, over) => { if (u.connection === 'open') { await sock.logout(); over({ fine: true }); } }, 20e3).catch(() => {});
    await store(this.ctx.storage, 'alerts').forget(); await this.ctx.storage.put('state', { linked: false, since: new Date().toISOString() }); say({ did: 'forget', done: true });
  }
}
