// The `ws` package's shape over Cloudflare's own WebSocket, which is opened with a fetch.
import { EventEmitter } from 'node:events';

export default class WebSocket extends EventEmitter {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
  readyState = 0;
  #live = null; #told = false;

  constructor(url, { origin, headers = {}, handshakeTimeout = 20000 } = {}) {
    super();
    const timer = setTimeout(() => this.#fail('Opening the connection took too long'), handshakeTimeout);
    // (No abort signal: it would stay tied to the open connection.)
    fetch(String(url).replace(/^ws/, 'http'), { headers: { ...headers, origin, upgrade: 'websocket' } }).then((r) => {
      clearTimeout(timer);
      if (this.readyState === 3) return void r.webSocket?.accept?.();
      if (!r.webSocket) return this.#fail('The connection was refused (HTTP ' + r.status + ')');
      const live = (this.#live = r.webSocket); live.binaryType = 'arraybuffer';
      live.addEventListener('message', (e) => this.emit('message', Buffer.from(e.data)));
      live.addEventListener('error', (e) => this.emit('error', new Error(String(e?.message || e?.error?.message || 'Connection error'))));
      live.addEventListener('close', (e) => this.#gone(e.code, e.reason));
      live.accept(); this.readyState = 1; this.emit('open');
    }, (e) => { clearTimeout(timer); this.#fail(String(e?.message || e)); });
  }
  #fail(said) { if (this.readyState === 3) return; this.emit('error', new Error(said)); this.#gone(1006, said); }
  #gone(code, reason) { this.readyState = 3; if (this.#told) return; this.#told = true; this.emit('close', code, Buffer.from(String(reason || ''))); }
  send(data, cb) { try { this.#live.send(data); cb?.(); } catch (e) { cb?.(e); } }
  ping() {} pong() {}
  close(code = 1000) { if (this.readyState >= 2) return; this.readyState = 2; try { this.#live?.close(code); } catch { /* already gone */ } this.#gone(code, ''); }
  terminate() { this.close(); }
}
export { WebSocket };
