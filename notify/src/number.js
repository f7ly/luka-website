// The number that sends. Linked once, with a code typed on its own phone; after that it connects from what's kept here, for a
// few seconds at a time. Nothing people write to it is read, kept or logged: every chat but its own notes is left alone
// (and, during a try, the one phone being tried: only that an answer came is noted, never what it says).
import { DurableObject } from 'cloudflare:workers';
import makeWASocket, { Browsers, jidNormalizedUser } from '@whiskeysockets/baileys';
import { store } from './store.js';

const quiet = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, child() { return quiet; } };
const GB = 0.128; const MOST = 1500; 
// What's said here is given back to the clock, which writes it down: a line of this object's own shows only once all its work is over.
const told = [];
const say = (o) => { told.push({ at: new Date().toISOString(), ...o }); };
const why = (e) => String(e?.message || e).replace(/\d{7,}/g, '…').slice(0, 200);

export class Alerts extends DurableObject {
  #busy = false; #also = new Set(); // (the phone being tried, under both the names WhatsApp has for it)
  /** `ask`: what to do and when it was asked ("link:…", "test:…", "try:…", "forget:…"). Each is done once, and an old one isn't done at all. */
  async tick(ask, phone, to) { try { await this.#tick(ask, phone, to); } catch (e) { say({ failed: why(e) }); } return told.splice(0); }
  async #tick(ask, phone, to) {
    const [what, at] = String(ask || '').split(':'); const db = this.ctx.storage;
    if (this.#busy || !Number(at) || Date.now() - Number(at) > 20 * 60e3 || (await db.get('did')) === ask) return;
    const day = 'spent:' + new Date().toISOString().slice(0, 10); const spent = (await db.get(day)) || 0; if (spent > MOST) return say({ did: 'stopped', why: 'the day’s limit' });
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
    const s = store(this.ctx.storage, 'alerts'); const auth = await s.open(); const own = () => jidNormalizedUser(auth.creds.me?.id || '');
    const sock = makeWASocket({ auth: { creds: auth.creds, keys: auth.keys }, logger: quiet, browser: Browsers.macOS('Chrome'), syncFullHistory: false, shouldSyncHistoryMessage: () => false, markOnlineOnConnect: false, generateHighQualityLinkPreview: false, shouldIgnoreJid: (jid) => Boolean(jid) && !this.#also.has(jidNormalizedUser(jid)) && own() !== '' && jidNormalizedUser(jid) !== own() && !(auth.creds.me?.lid && jidNormalizedUser(jid) === jidNormalizedUser(auth.creds.me.lid)) });
    let saving = Promise.resolve(); const keep = () => (saving = saving.then(() => s.keep(auth.creds)).catch((e) => say({ keeping: why(e) })));
    sock.ev.on('creds.update', (u) => { Object.assign(auth.creds, u); keep(); });
    const end = await new Promise((done) => {
      const timer = setTimeout(() => done({ time: true }), most); const over = (r) => { clearTimeout(timer); done(r); };
      sock.ev.on('connection.update', (u) => { if (u.connection === 'close') over({ code: u.lastDisconnect?.error?.output?.statusCode || 0, said: why(u.lastDisconnect?.error || '') }); else Promise.resolve(on(u, sock, auth, over)).catch((e) => over({ failed: why(e) })); });
    });
    try { sock.end(undefined); } catch { /* closed already */ }
    await keep(); return { ...end, registered: Boolean(auth.creds.account), auth };
  }

  async #link(phone, ready) {
    const s = store(this.ctx.storage, 'alerts'); if ((await s.open()).creds.account) return say({ did: 'link', already: true });
    await s.forget(); let asked = false;
    const one = await this.#connect(async (u, sock) => { if (u.qr && !asked) { asked = true; const code = await sock.requestPairingCode(String(phone).replace(/\D/g, '')); say({ code: code.slice(0, 4) + '-' + code.slice(4) }); ready(); } }, 170e3);
    say({ did: 'link', closed: one.code || 0, said: one.said || one.failed || '', linked: one.registered });
    if (one.registered) await this.#test();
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

  async #forget() {
    await this.#connect(async (u, sock, auth, over) => { if (u.connection === 'open') { await sock.logout(); over({ fine: true }); } }, 20e3).catch(() => {});
    await store(this.ctx.storage, 'alerts').forget(); say({ did: 'forget', done: true });
  }
}
