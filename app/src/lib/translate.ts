// Words in another language: whether they are, and what they say in yours (asked only when tapped, kept while the app is open).
import { useSyncExternalStore } from 'react';
import { api } from './api';

type Said = { on: boolean; busy?: boolean; text?: string; failed?: boolean };
const all = new Map<string, Said>(); const heard = new Set<() => void>();
const set = (k: string, v: Said) => { all.set(k, v); if (all.size > 300) all.delete(all.keys().next().value as string); heard.forEach((f) => f()); };
export const useSaid = (words: string, lang: string) => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => all.get(lang + words), () => undefined);
/** Mostly in letters the reader's language doesn't use (names, tags, links and emoji don't count). */
export function foreign(words: string, lang: string) {
  const s = String(words || '').replace(/(https?:\/\/|www\.)\S+/gi, ' ').replace(/[#@][^\s#@]+/g, ' ');
  const arabic = (s.match(/[\u0600-\u06ff]/g) || []).length; const letters = (s.match(/[a-z\u00c0-\u024f\u0370-\u05ff\u0900-\u0e7f\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/gi) || []).length;
  if (arabic + letters < 4) return false;
  if (lang === 'ar') return letters > arabic * 2;
  return arabic > letters || /[\u0370-\u05ff\u0900-\u0e7f\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(s) || (s.match(/[\u00c0-\u024f]/g) || []).length > 1;
}
export async function translate(words: string, lang: string, token: string | null) {
  const k = lang + words; const had = all.get(k);
  if (had?.busy) return; if (had?.text) { set(k, { ...had, on: !had.on }); return; }
  set(k, { on: true, busy: true });
  try { const r = await api<{ text: string }>('/api/app/w/translate', { method: 'POST', body: { text: words, to: lang === 'ar' ? 'ar' : 'en' }, token }); set(k, { on: true, text: r.text }); }
  catch (e) { set(k, { on: false, failed: true }); throw e; }
}
