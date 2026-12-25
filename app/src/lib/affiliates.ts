// Who belongs with whom: one small list for the whole app, kept on the phone and read again as it comes to the front. The
// marks, the pictures and the numbers all look here, so a main account's new picture shows everywhere by itself.
import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { api } from './api';
import Storage, { readNow } from './storage';

export type Tied = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: any; owner?: boolean };
type Said = { links: { who: Tied; main: Tied }[]; official: Tied | null };
/** The same picture, however its address is written. */
export const pictureKey = (uri?: string) => (uri ? uri.replace(/^https?:\/\/[^/]+/, '').split('?')[0] : '');

const KEPT = 'luka.affiliates';
let mains = new Map<string, Tied>(); let theirs = new Map<number, Tied[]>(); let square = new Set<string>(); let app = ''; let raw = ''; let turn = 0;
const watchers = new Set<() => void>(); const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
function take(said: Said) {
  const now = JSON.stringify(said); if (now === raw) return false; raw = now;
  mains = new Map(); theirs = new Map(); square = new Set();
  for (const { who, main } of said.links) {
    mains.set('a' + who.id, main); if (who.artistId) mains.set('p' + who.artistId, main);
    theirs.set(main.id, [...(theirs.get(main.id) || []), who]);
  }
  for (const m of [said.official, ...said.links.map((l) => l.main)]) if (m?.avatar) square.add(pictureKey(m.avatar));
  app = pictureKey(said.official?.avatar);
  turn++; watchers.forEach((w) => w()); return true;
}
try { const old = readNow(KEPT); if (old) take(JSON.parse(old)); } catch { /* read again below */ }
export const readAffiliates = () => api<Said>('/api/app/w/affiliates', { fresh: true } as any).then((r) => { if (Array.isArray(r?.links) && take(r)) Storage.setItem(KEPT, JSON.stringify(r)).catch(() => {}); }).catch(() => {});

/** Someone as any list hands them over: `id` is the account; `artistId` their page, when they have one. */
export type Whose = { id?: number | string; artistId?: number | null } | null | undefined;
export const mainOf = (who: Whose, page?: boolean) => (!who ? undefined : (page ? mains.get('p' + who.id) : mains.get('a' + who.id) || (who.artistId ? mains.get('p' + who.artistId) : undefined)));
const useTurn = () => useSyncExternalStore(watch, () => turn, () => turn);
export const useMain = (who: Whose, page?: boolean) => { useTurn(); return mainOf(who, page); };
export const useAffiliates = (account: number) => { useTurn(); return theirs.get(account) || NONE; };
const NONE: Tied[] = [];
/** Every picture inside is a circle, whoever it is (the Inbox and Activity). */
export const AllRound = createContext(false);
/** The app's own account's picture and a main account's are rounded squares; everyone else's is a circle. */
export const useSquare = (uri?: string) => { const round = useContext(AllRound); return useSyncExternalStore(watch, () => Boolean(uri) && square.has(pictureKey(uri)), () => false) && !round; };
/** The app's own picture inside a circle: its logo reaches the edges, so there it stands smaller, whole, with black around it. */
export const useLogo = (uri?: string) => { const round = useContext(AllRound); return useSyncExternalStore(watch, () => Boolean(uri) && app !== '' && pictureKey(uri) === app, () => false) && round; };
/** How round a square one's corners are, for its size. */
export const cornerOf = (size: number) => Math.round(size * 0.24);

/** Kept up to date by itself (once, at the root). */
export function AffiliatesSync() {
  useEffect(() => {
    readAffiliates(); const timer = setInterval(() => { if (AppState.currentState === 'active') readAffiliates(); }, 180000);
    const back = AppState.addEventListener('change', (s) => { if (s === 'active') readAffiliates(); });
    return () => { clearInterval(timer); back.remove(); };
  }, []);
  return null;
}
