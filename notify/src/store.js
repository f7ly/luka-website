// The linked session, kept in this object's own storage: its keys never leave Cloudflare and are never logged.
import { BufferJSON, initAuthCreds } from '@whiskeysockets/baileys';

const PART = 60000; // (a value may only be so big)
export function store(storage, name) {
  const at = (k) => name + ':' + k;
  const read = async (k) => {
    const v = await storage.get(at(k)); if (v === undefined) return null;
    if (typeof v === 'string') return JSON.parse(v, BufferJSON.reviver);
    let all = ''; for (let i = 0; i < v.parts; i++) all += await storage.get(at(k) + '#' + i);
    return JSON.parse(all, BufferJSON.reviver);
  };
  const drop = async (k) => { const v = await storage.get(at(k)); if (v?.parts) for (let i = 0; i < v.parts; i++) await storage.delete(at(k) + '#' + i); await storage.delete(at(k)); };
  const write = async (k, value) => {
    await drop(k); if (value === null || value === undefined) return;
    const s = JSON.stringify(value, BufferJSON.replacer);
    if (s.length <= PART) return void (await storage.put(at(k), s));
    const parts = Math.ceil(s.length / PART); for (let i = 0; i < parts; i++) await storage.put(at(k) + '#' + i, s.slice(i * PART, (i + 1) * PART));
    await storage.put(at(k), { parts });
  };
  return {
    async open() {
      const kept = await read('creds'); const creds = kept || initAuthCreds();
      return {
        fresh: !kept, creds,
        keys: {
          get: async (type, ids) => { const out = {}; for (const id of ids) { const v = await read(type + '/' + id); if (v !== null) out[id] = v; } return out; },
          set: async (data) => { for (const type of Object.keys(data)) for (const id of Object.keys(data[type])) await write(type + '/' + id, data[type][id]); },
        },
      };
    },
    keep: (creds) => write('creds', creds),
    async forget() { const all = await storage.list({ prefix: name + ':' }); for (const k of all.keys()) await storage.delete(k); },
  };
}
