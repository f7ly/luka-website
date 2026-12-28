// A trial with no number linked: can Cloudflare open a WhatsApp Web session, as far as the QR, again and again for a day?
import { DurableObject } from 'cloudflare:workers';
import makeWASocket, { Browsers, initAuthCreds } from '@whiskeysockets/baileys';

const quiet = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, child() { return quiet; } };

export class Trial extends DurableObject {
  /** One go: open, get the QR (only that it came, never the QR itself), stay `hold` seconds, close. */
  async go(hold) {
    const start = Date.now(); const r = { at: new Date(start).toISOString(), hold, open: 0, qr: 0, stayed: 0, code: 0, said: '' };
    const sock = makeWASocket({ auth: { creds: initAuthCreds(), keys: { get: async () => ({}), set: async () => {} } }, logger: quiet, browser: Browsers.ubuntu('LuKaWaves'), syncFullHistory: false, markOnlineOnConnect: false, generateHighQualityLinkPreview: false });
    await new Promise((done) => {
      const end = setTimeout(done, 25000 + hold * 1000);
      sock.ws.on('open', () => { r.open = Date.now() - start; });
      sock.ev.on('connection.update', (u) => {
        if (u.qr && !r.qr) { r.qr = Date.now() - start; r.long = u.qr.length; setTimeout(() => { clearTimeout(end); done(); }, hold * 1000); }
        if (u.connection === 'close') { r.code = u.lastDisconnect?.error?.output?.statusCode || 0; r.said = String(u.lastDisconnect?.error?.message || '').slice(0, 120); clearTimeout(end); done(); }
      });
    });
    r.stayed = Date.now() - start; try { sock.end(undefined); } catch { /* closed already */ }
    const n = ((await this.ctx.storage.get('n')) || 0) + 1; const good = ((await this.ctx.storage.get('good')) || 0) + (r.qr ? 1 : 0); await this.ctx.storage.put({ n, good });
    const line = { trial: 'whatsapp', n, good, ...r }; console.log(JSON.stringify(line));
    return line;
  }
}

export default {
  async scheduled(controller, env) {
    // Every ten minutes a short one (15 seconds, what a message needs); at the hour one that stays longer.
    const long = new Date(controller.scheduledTime).getUTCMinutes() === 0;
    try { await env.TRIAL.getByName('one').go(long ? 90 : 15); } catch (e) { console.error(JSON.stringify({ trial: 'whatsapp', failed: String(e?.stack || e).slice(0, 600) })); }
  },
  fetch: () => new Response('Not found', { status: 404 }),
};
