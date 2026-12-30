// Runs the app's own code (app/src/lib/*.ts) under Node with the phone's parts faked: its storage, its files and
// the network. Each call gives a freshly opened app; give it the same `phone` to open the app again.
import { registerHooks } from 'node:module';
import { after } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const LIB = new URL('../app/src/lib/', import.meta.url).href;
const FAKE = {
  'react-native': 'const S = globalThis.__phone; export const Platform = { get OS() { return S().os; } }; export const Linking = { openURL: async () => {} }; export const AppState = { addEventListener: (_n, f) => { S().woke = f; return { remove() {} }; } }; export const Share = { share: async () => {} };',
  react: 'export const useSyncExternalStore = (sub, get) => get(); export const createContext = () => null; export const useContext = () => null; export const useEffect = () => {}; export const useState = (v) => [typeof v === "function" ? v() : v, () => {}]; export const useRef = (v) => ({ current: v });',
  expo: 'export const requireOptionalNativeModule = () => null;',
  'expo-constants': 'export default { expoConfig: { version: "1" } };',
  'expo-localization': 'export const getLocales = () => [{ languageCode: "en" }];',
  'expo-image': 'const S = globalThis.__phone; export const Image = { prefetch: async (l) => { (S().pictures ||= []).push(...[l].flat()); } };',
};
const LIBS = {
  account: 'export const inWaves = (a) => (a.waves ? { ...a, ...a.waves } : a);',
  storage: 'const S = globalThis.__phone; const kv = () => S().kv; const Storage = { getItem: async (k) => kv().get(k) ?? null, setItem: async (k, v) => { kv().set(k, String(v)); }, removeItem: async (k) => { kv().delete(k); }, getAllKeys: async () => [...kv().keys()] }; export default Storage; export const readNow = (k) => kv().get(k) ?? null;',
  api: 'const S = globalThis.__phone; export class ApiError extends Error { constructor(m, s) { super(m); this.status = s; } } export const API_BASE = "https://x"; export const peek = () => null; export const waitingFor = () => []; export const warm = () => {}; export const keepAnswer = () => {}; export const api = (path, o = {}) => S().api(path, o);',
  errors: 'export const reportError = () => {};',
  waves: 'const S = globalThis.__phone; export const feed = (...a) => S().feed(...a); export const patchWave = (id, p) => { S().waves.set(id, { ...(S().waves.get(id) || {}), ...p }); };',
  wavesDb: 'const S = globalThis.__phone; export const accOf = (t) => (t ? t.slice(-12) : "-"); export const forgetWaves = () => {}; export const keepWaves = () => {}; export const keepList = () => {}; export const keptList = () => []; export const noteWaveSeen = () => {}; let told = () => {}; export const whenDropped = (f) => { told = f; }; export const dropWave = (id) => { S().dropped.push(id); told((w) => w.id === id); }; export const dropWavesBy = (kind, id) => told((w) => (kind === \'artist\' ? w.author.artistId === id : !w.author.artistId && w.author.id === id));',
  mediaCache: 'const S = globalThis.__phone; export const adoptMedia = async () => {}; export const keepAhead = async (l) => { (S().ahead ||= []).push(...l.map((x) => x.url)); }; export const forgetFile = (u) => { (S().forgot ||= []).push(u); };',
  db: 'const S = globalThis.__phone; export const sqliteReady = true; export const database = () => S().db; export const quietly = (f) => { if (!S().db) return false; try { f(S().db); return true; } catch { return false; } };',
  secure: 'export const getItemAsync = async () => null; export const setItemAsync = async () => {};',
  chatVideo: 'export const sendChatVideo = async () => ({});',
  messagesDb: 'export const forgetLines = () => {}; export const keepLines = () => {}; export const dropMissing = () => {}; export const searchLines = () => [];', metrics: 'export const timeRequest = () => () => {};',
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
const timers = new Set(); const later = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => { const t = later(f, ms, ...a); if (ms >= 5000) t.unref(); timers.add(t); return t; };

// (An app that's closed has no clocks.)
const clocks = new Set(); const every = globalThis.setInterval; globalThis.setInterval = (...a) => { const t = every(...a); clocks.add(t); return t; };
const shut = () => { clocks.forEach((t) => clearInterval(t)); clocks.clear(); timers.forEach((t) => clearTimeout(t)); timers.clear(); }; after(shut);

/** The phone's own database, as the app talks to it. */
export const newDb = () => { const d = new DatabaseSync(':memory:'); return { execSync: (q) => d.exec(q), getAllSync: (q, ...a) => d.prepare(q).all(...a), runSync: (q, ...a) => d.prepare(q).run(...a), withTransactionSync: (f) => { d.exec('BEGIN'); try { f(); d.exec('COMMIT'); } catch (e) { d.exec('ROLLBACK'); throw e; } } }; };
let opened = 0; let phone = null;
globalThis.__phone = () => phone;
export const newPhone = () => ({ db: null, os: 'ios', kv: new Map(), files: new Set(), sent: [], cancelled: [], sizes: {}, waves: new Map(), dropped: [], asked: [], uploads: () => 200, answer: async () => ({}), async api(path, o) { this.asked.push({ path, ...o }); return this.answer(path, o); } });
const MB = 1024 * 1024; const sizeOf = (p) => phone.sizes[p.split('/').pop().replace(/^.*(big)/, '$1')] ?? phone.sizes[p] ?? 100;
class File {
  constructor(...at) { this.uri = at.join('/').replace('cache//', 'cache/'); }
  open() { const file = this; return { offset: 0, async readBytes(n) { const from = this.offset; this.offset += n; return { from, length: Math.max(0, Math.min(n, sizeOf(file.uri) - from)) }; }, close() {} }; }
  get exists() { return phone.files.has(this.uri); } get size() { return sizeOf(this.uri); }
  create() {} write(b) { phone.sizes[this.uri] = b.length; phone.files.add(this.uri); } delete() { phone.files.delete(this.uri); }
}
/** The storage taking a file in pieces, as it really does: it knows how much of each it has. */
export const storage = (p) => { const ups = new Map(); let n = 0; p.moved = [];
  globalThis.fetch = async (url, o = {}) => { if (p.offline) throw new TypeError('fetch failed: The network connection was lost.');
    const said = (status, h = {}) => ({ status, headers: { get: (k) => h[k] ?? null } });
    if (o.method === 'POST' && url.endsWith('/upload/resumable/sign')) { if (o.headers['x-signature'] !== 'KEY') return said(403); const to = 'https://up/storage/v1/upload/resumable/sign/' + ++n; ups.set(to, { size: Number(o.headers['upload-length']), has: 0 }); return said(201, { location: to }); }
    if (o.method === 'HEAD') return ups.has(url) ? said(200, { 'upload-offset': String(ups.get(url).has) }) : said(404);
    return said(405); };
  p.uploads = async (url, uri, told, o) => { if (p.offline || p.drop?.(p.moved.length)) throw new Error('The network connection was lost.');
    const u = ups.get(url); const len = sizeOf(uri); p.moved.push(len); told(1); if (!u) return 200;
    if (Number(o.headers['upload-offset']) !== u.has) return 409; u.has += len; return 204; };
  return ups; };
const FS = {
  documentDirectory: 'file:///app/', File, Paths: { cache: 'file:///cache/' }, cacheDirectory: 'file:///cache/', FileSystemUploadType: { BINARY_CONTENT: 0 }, FileSystemSessionType: { BACKGROUND: 0 },
  makeDirectoryAsync: async () => {}, copyAsync: async ({ from, to }) => { if (!phone.files.has(from)) throw new Error('no file ' + from); phone.files.add(to); },
  deleteAsync: async (p) => { for (const f of [...phone.files]) if (f === p || (p.endsWith('/') && f.startsWith(p))) phone.files.delete(f); },
  readDirectoryAsync: async (p) => [...phone.files].filter((f) => f.startsWith(p)).map((f) => f.slice(p.length)),
  getInfoAsync: async (p) => ({ exists: phone.files.has(p), size: sizeOf(p) }),
  moveAsync: async ({ from, to }) => { if (!phone.files.delete(from)) throw new Error('no file ' + from); phone.files.add(to); phone.sizes[to] = sizeOf(from); },
  downloadAsync: async (url, to) => { phone.fetched = [...(phone.fetched || []), url]; phone.files.add(to); phone.sizes[to] = phone.net?.[url] ?? 5000; return { status: 200, headers: phone.says ?? {} }; },
  createUploadTask: (url, uri, o, told) => { let off = false; return { uploadAsync: async () => { const status = await phone.uploads(url, uri, (part) => told?.({ totalBytesSent: part * 100, totalBytesExpectedToSend: 100 }), o); if (off) return undefined; if (status < 300) phone.sent.push({ url, uri }); return { status }; }, cancelAsync: async () => { off = true; phone.cancelled.push(uri); } }; },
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
  return { phone, lib, faked: (name) => import('fake:lib/' + name + run), as: (id) => who.setWho(id) };
}
export const until = async (ok, what = 'it') => { for (let i = 0; i < 400; i++) { if (await ok()) return; await new Promise((r) => setTimeout(r, 5)); } throw new Error('never: ' + what); };
