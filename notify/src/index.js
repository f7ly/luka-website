// A trial with no number linked. Each round, on Cloudflare itself: the session is brought back from storage, a WhatsApp Web
// connection is opened as far as the QR, and a message goes between two made-up phones kept in storage. It stops by itself.
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import makeWASocket, { Browsers, Curve, addTransactionCapability, generateSignalPubKey as open5 } from '@whiskeysockets/baileys';
import { makeLibSignalRepository } from '../node_modules/@whiskeysockets/baileys/lib/Signal/libsignal.js';
import { store } from './store.js';
export { Alerts } from './number.js';

const quiet = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, child() { return quiet; } };
/** The free day is 13,000 GB-s for the whole account and the app has used up to 3,800: the trial may take 1,000 and no more. */
const MOST = 1000; const GB = 0.128; const DAYS = 1;
const print = async (creds) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', creds.noiseKey.public))].slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('');

export class Trial extends DurableObject {
  async #spent(add = 0) {
    const day = 'spent:' + new Date().toISOString().slice(0, 10); const n = ((await this.ctx.storage.get(day)) || 0) + add; if (add) await this.ctx.storage.put(day, n); return n;
  }

  async round(hold) {
    const db = this.ctx.storage; const start = Date.now();
    const began = (await db.get('began')) || start; if (began === start) await db.put('began', start);
    if (start - began > DAYS * 864e5) return void console.log(JSON.stringify({ trial: 'over', ...(await this.#sum()) }));
    const spent = await this.#spent(); if (spent + (hold + 30) * GB > MOST) return void console.log(JSON.stringify({ trial: 'stopped', why: 'the day’s limit', spent }));
    const line = { trial: 'round', hold };
    try { Object.assign(line, await this.#session(hold)); } catch (e) { line.failed = String(e?.stack || e).slice(0, 400); }
    try { line.letters = await this.#letters(); } catch (e) { line.letters = 'failed: ' + String(e?.stack || e).slice(0, 400); }
    line.took = Date.now() - start; line.spent = Math.round(await this.#spent((line.took / 1000) * GB) * 10) / 10;
    const add = async (k, yes) => { const n = ((await db.get('n:' + k)) || 0) + (yes ? 1 : 0); await db.put('n:' + k, n); };
    await add('rounds', true); await add('qr', line.qr > 0); await add('restored', line.restored === true); await add('letters', line.letters === 'ok');
    Object.assign(line, await this.#sum()); console.log(JSON.stringify(line));
  }
  async #sum() { const o = {}; for (const k of ['rounds', 'qr', 'restored', 'letters']) o['total_' + k] = (await this.ctx.storage.get('n:' + k)) || 0; return o; }

  /** The session comes from storage (the same keys as last time), and opens as far as the QR. The QR itself is never kept or logged. */
  async #session(hold) {
    const s = store(this.ctx.storage, 'trial'); const auth = await s.open(); const now = await print(auth.creds); const was = await this.ctx.storage.get('print');
    const r = { restored: was ? !auth.fresh && now === was : null, open: 0, qr: 0, code: 0, said: '' }; const start = Date.now();
    if (auth.fresh) { await s.keep(auth.creds); await this.ctx.storage.put('print', now); }
    const sock = makeWASocket({ auth: { creds: auth.creds, keys: auth.keys }, logger: quiet, browser: Browsers.ubuntu('LuKaWaves'), syncFullHistory: false, markOnlineOnConnect: false, generateHighQualityLinkPreview: false });
    sock.ev.on('creds.update', () => { this.ctx.waitUntil(s.keep(auth.creds)); });
    await new Promise((done) => {
      const end = setTimeout(done, 25000 + hold * 1000);
      sock.ws.on('open', () => { r.open = Date.now() - start; });
      sock.ev.on('connection.update', (u) => {
        if (u.qr && !r.qr) { r.qr = Date.now() - start; setTimeout(() => { clearTimeout(end); done(); }, hold * 1000); }
        if (u.connection === 'close') { r.code = u.lastDisconnect?.error?.output?.statusCode || 0; r.said = String(u.lastDisconnect?.error?.message || '').slice(0, 120); clearTimeout(end); done(); }
      });
    });
    r.stayed = Date.now() - start; try { sock.end(undefined); } catch { /* closed already */ }
    return r;
  }

  /** Two made-up phones, both here: one writes, the other reads and answers, with keys that were kept since the last round. */
  async #letters() {
    const open = async (name) => { const s = store(this.ctx.storage, name); const a = await s.open(); if (a.fresh) await s.keep(a.creds); const keys = addTransactionCapability(a.keys, quiet, { maxCommitRetries: 2, delayBetweenTriesMs: 50 }); return { fresh: a.fresh, creds: a.creds, keys, say: makeLibSignalRepository({ creds: a.creds, keys }, quiet) }; };
    const A = await open('one'); const B = await open('two'); const a = '966500000001@s.whatsapp.net'; const b = '966500000002@s.whatsapp.net';
    if (A.fresh || !(await A.say.validateSession(b)).exists) {
      const id = 1; const pre = Curve.generateKeyPair(); await B.keys.set({ 'pre-key': { [id]: pre } }); const p = B.creds;
      await A.say.injectE2ESession({ jid: b, session: { registrationId: p.registrationId, identityKey: open5(p.signedIdentityKey.public), signedPreKey: { keyId: p.signedPreKey.keyId, publicKey: open5(p.signedPreKey.keyPair.public), signature: p.signedPreKey.signature }, preKey: { keyId: id, publicKey: open5(pre.public) } } });
    }
    const text = 'LuKaWaves ' + Date.now(); const go = async (from, fromId, to, toId, said) => { const m = await from.say.encryptMessage({ jid: toId, data: Buffer.from(said) }); return Buffer.from(await to.say.decryptMessage({ jid: fromId, ...m })).toString(); };
    if ((await go(A, a, B, b, text)) !== text) return 'wrong'; if ((await go(B, b, A, a, 're ' + text)) !== 're ' + text) return 'wrong back';
    return 'ok';
  }
  /** Out of memory, so the next round has only what was stored. */
  leave() { this.ctx.abort('trial: starting again from storage'); }
}

/** The only door in, and only the site's own Worker can knock on it: there's no address on the web for any of this. */
export class Notify extends WorkerEntrypoint {
  #it() { return this.env.ALERTS.getByName('alerts'); }
  send(what) { return this.#it().send(what); }
  look() { return this.#it().look(); }
  setWords(kind, lang, text) { return this.#it().setWords(kind, lang, text); }
  relink() { return this.#it().relink(this.env.WHATSAPP_NUMBER); }
}

export default {
  async scheduled(controller, env) {
    // One clock for everything (a free account has five in all, and the site has four).
    await env.ALERTS.getByName('alerts').tick(env.ASK, env.WHATSAPP_NUMBER, env.TRY_NUMBER).then((all) => { for (const o of all) console.log(JSON.stringify({ number: 'alerts', ...o })); }).catch((e) => console.error(JSON.stringify({ number: 'alerts', failed: String(e?.message || e).slice(0, 200) })));
    if (new Date(controller.scheduledTime).getUTCMinutes() % 10) return;
    const one = () => env.TRIAL.getByName('one'); const long = new Date(controller.scheduledTime).getUTCMinutes() === 0;
    try { await one().round(long ? 60 : 15); } catch (e) { console.error(JSON.stringify({ trial: 'failed', said: String(e?.stack || e).slice(0, 500) })); }
    await one().leave().catch(() => {});
  },
  fetch: () => new Response('Not found', { status: 404 }),
};
