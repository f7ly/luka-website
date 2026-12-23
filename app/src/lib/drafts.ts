// What you'd begun writing in a chat stays there until you send it, and shows in the list as a draft.
import { useSyncExternalStore } from 'react';
import AsyncStorage from './storage';

const KEY = 'luka.chatDrafts'; let all: Record<string, string> = {}; const heard = new Set<() => void>(); let timer: ReturnType<typeof setTimeout> | null = null;
AsyncStorage.getItem(KEY).then((v) => { if (v) { all = { ...JSON.parse(v), ...all }; heard.forEach((f) => f()); } }).catch(() => {});
export const draftOf = (chat: string) => all[chat] || '';
export function keepDraft(chat: string, text: string) {
  if ((all[chat] || '') === text) return;
  const next = { ...all }; if (text.trim()) next[chat] = text.slice(0, 1000); else delete next[chat];
  all = next; heard.forEach((f) => f());
  if (timer) clearTimeout(timer); timer = setTimeout(() => { AsyncStorage.setItem(KEY, JSON.stringify(all)).catch(() => {}); }, 400);
}
export const useDrafts = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => all, () => all);
