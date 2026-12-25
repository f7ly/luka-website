// What's said in a video on this phone: its sound is taken out, sent, and comes back written.
import { Platform } from 'react-native';
import { API_BASE } from './api';
import { inWords } from './serverWords';
import { voiceOf } from './voiceOf';
import type { Said } from './waves';

/** Reads parts of a file on the phone (or in the browser). */
async function open(uri: string): Promise<{ size: number; read: (from: number, n: number) => Promise<Uint8Array>; close: () => void }> {
  if (Platform.OS === 'web') { const all = new Uint8Array(await (await fetch(uri)).arrayBuffer()); return { size: all.length, read: async (from, n) => all.slice(from, from + n), close: () => {} }; }
  const FS = require('expo-file-system'); const file = new FS.File(uri); const h = file.open();
  return { size: Number(file.size) || 0, close: () => { try { h.close(); } catch { /* closed */ } }, read: async (from, n) => { h.offset = from; return typeof h.readBytes === 'function' ? await h.readBytes(n) : h.readBytesSync(n); } };
}
export function hearVideo(uri: string, lang: string, token: string, onPart: (p: number) => void): { done: Promise<Said[]>; stop: () => void } {
  const off = new AbortController();
  const done = (async () => {
    const f = await open(uri); let voice: Uint8Array | null = null;
    try { voice = await voiceOf(f.read, f.size); } finally { f.close(); }
    if (off.signal.aborted) return [];
    if (!voice || voice.length < 800) return [];
    onPart(0.12);
    const go = fetch(API_BASE + '/api/app/w/hear' + (lang ? '?lang=' + lang : ''), { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'audio/aac' }, body: voice as any, signal: off.signal });
    setTimeout(() => onPart(0.27), 700);
    const r = await go; const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(inWords(out.error || 'Request failed'));
    onPart(1); return (out.lines || []) as Said[];
  })();
  return { done, stop: () => off.abort() };
}
