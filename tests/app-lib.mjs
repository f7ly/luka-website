// Runs the app's own code (app/src/lib/*.ts) under Node with the phone's parts faked: its storage, its files and
// the network. Each call gives a freshly opened app; give it the same `phone` to open the app again.
import { registerHooks } from 'node:module';
import { after } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const LIB = new URL('../app/src/lib/', import.meta.url).href;
const FAKE = {
  'react-native': 'const S = globalThis.__phone; export const Platform = { get OS() { return S().os; } }; export const Linking = { openURL: async () => {} }; export const Share = { share: async () => {} };',
  react: 'export const useSyncExternalStore = (sub, get) => get();',
  expo: 'export const requireOptionalNativeModule = () => null;',
  'expo-image': 'export const Image = { prefetch: async () => {} };',
};
const LIBS = {
  storage: 'const S = globalThis.__phone; const kv = () => S().kv; const Storage = { getItem: async (k) => kv().get(k) ?? null, setItem: async (k, v) => { kv().set(k, String(v)); }, removeItem: async (k) => { kv().delete(k); }, getAllKeys: async () => [...kv().keys()] }; export default Storage; export const readNow = (k) => kv().get(k) ?? null;',
  api: 'const S = globalThis.__phone; export const API_BASE = "https://x"; export const peek = () => null; export const api = (path, o = {}) => S().api(path, o);',
  errors: 'export const reportError = () => {};',
  waves: 'const S = globalThis.__phone; export const patchWave = (id, p) => { S().waves.set(id, { ...(S().waves.get(id) || {}), ...p }); };',
  wavesDb: 'const S = globalThis.__phone; export const dropWave = (id) => { S().dropped.push(id); };',
  mediaCache: 'export const adoptMedia = async () => {}; export const keepAhead = () => {};',
  db: 'export const database = () => null; export const quietly = () => {};',
};
registerHooks({
  resolve(spec, context, next) {
    if (FAKE[spec]) return { url: 'fake:' + spec, shortCircuit: true };
    const at = String(context.parentURL || '');
    if (/^\.\.?\//.test(spec) && at.startsWith(LIB)) {
      const run = new URL(at).search; const name = spec.replace(/^\.\//, '');
      if (LIBS[name]) return { url: 'fake:lib/' + name + run, shortCircuit: true };
      const file = new URL(spec + '.ts', at.split('?')[0]);
      return { url: existsSync(file) ? file.href + run : 'fake:nothing', shortCircuit: true };
    }
    return next(spec, context);
  },
  load(url, context, next) {
    if (url.startsWith('fake:')) {
      const name = url.slice(5).split('?')[0];
      return { format: 'module', shortCircuit: true, source: name === 'nothing' ? 'export default null;' : name.startsWith('lib/') ? LIBS[name.slice(4)] : FAKE[name] };
    }
    if (url.startsWith(LIB)) return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url.split('?')[0]), 'utf8')) };
    return next(url, context);
  },
});

// (Files are tidied a minute later: nobody waits for that here.)
const later = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => { const t = later(f, ms, ...a); if (ms >= 5000) t.unref(); return t; };

// (An app that's closed has no clocks.)
const clocks = new Set(); const every = globalThis.setInterval; globalThis.setInterval = (...a) => { const t = every(...a); clocks.add(t); return t; };
const shut = () => { clocks.forEach((t) => clearInterval(t)); clocks.clear(); }; after(shut);

let opened = 0; let phone = null;
globalThis.__phone = () => phone;
export const newPhone = () => ({ os: 'ios', kv: new Map(), files: new Set(), sent: [], cancelled: [], waves: new Map(), dropped: [], asked: [], uploads: () => 200, answer: async () => ({}), async api(path, o) { this.asked.push({ path, ...o }); return this.answer(path, o); } });
const FS = {
  documentDirectory: 'file:///app/', cacheDirectory: 'file:///cache/', FileSystemUploadType: { BINARY_CONTENT: 0 }, FileSystemSessionType: { BACKGROUND: 0 },
  makeDirectoryAsync: async () => {}, copyAsync: async ({ from, to }) => { if (!phone.files.has(from)) throw new Error('no file ' + from); phone.files.add(to); },
  deleteAsync: async (p) => { for (const f of [...phone.files]) if (f === p || (p.endsWith('/') && f.startsWith(p))) phone.files.delete(f); },
  readDirectoryAsync: async (p) => [...phone.files].filter((f) => f.startsWith(p)).map((f) => f.slice(p.length)),
  getInfoAsync: async (p) => ({ exists: phone.files.has(p), size: 100 }),
  createUploadTask: (url, uri, _o, told) => { let off = false; return { uploadAsync: async () => { const status = await phone.uploads(url, uri, (part) => told?.({ totalBytesSent: part * 100, totalBytesExpectedToSend: 100 })); if (off) return undefined; if (status < 300) phone.sent.push({ url, uri }); return { status }; }, cancelAsync: async () => { off = true; phone.cancelled.push(uri); } }; },
};
/** The app, just opened on this phone. lib('waveUpload') is that file of it; as(id) is the account in use. */
export async function openApp(on = newPhone()) {
  shut(); phone = on; const run = '?run=' + ++opened;
  const lib = (name) => import(LIB + name + '.ts' + run);
  const got = new Map();
  for (const n of ['storage', 'errors']) got.set('./' + n, await import('fake:lib/' + n + run).catch(() => null));
  globalThis.require = (n) => (n.startsWith('expo-file-system') ? FS : got.get(n) || {});
  const draft = await lib('waveDraft'); got.set('./waveDraft', draft);
  const who = existsSync(new URL('who.ts', LIB)) ? await lib('who') : { setWho() {} };
  return { phone, lib, as: (id) => who.setWho(id) };
}
export const until = async (ok, what = 'it') => { for (let i = 0; i < 400; i++) { if (await ok()) return; await new Promise((r) => setTimeout(r, 5)); } throw new Error('never: ' + what); };
