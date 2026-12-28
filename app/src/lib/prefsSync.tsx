// What's picked in the app itself (its switches, text size, crossfade, quiet hours, language) goes with the account: it's there
// on another phone, and each account on this one has its own. Changed at once here, sent behind, and again later with no connection.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAccount } from './account';
import { api } from './api';
import { onQuiet, quietHours, setQuietHours, type Quiet } from './notifications';
import { usePlayer } from './player';
import { useSettings, type Flags } from './settings';
import Storage, { readNow } from './storage';

type Prefs = { flags?: Partial<Flags>; lang?: 'ar' | 'en'; size?: number; fade?: number; quiet?: Quiet | null };
const UNSENT = 'luka.prefs.unsent.';
/** The same thing however its parts are ordered. */
export const asOne = (p: Prefs) => JSON.stringify([Object.entries(p.flags || {}).sort(([a], [b]) => (a < b ? -1 : 1)), p.lang || '', p.size || 1, p.fade || 0, p.quiet ? [p.quiet.from, p.quiet.to] : null]);

export function PrefsSync() {
  const { flags, bigger, lang, ready: loaded, putFlags, setBigger, setLang } = useSettings();
  const { crossfade, setCrossfade } = usePlayer(); const { ready, listener, token } = useAccount(); const id = Number(listener?.id) || 0;
  const [quiet, setQuiet] = useState<Quiet | null | undefined>(undefined);
  useEffect(() => { const read = () => { quietHours().then(setQuiet); }; read(); return onQuiet(read); }, []);
  const here: Prefs = { flags, lang, size: bigger, fade: crossfade, quiet: quiet || null }; const now = useRef(here); now.current = here; const said = asOne(here);
  // What the server has, as far as this phone knows, and for whom.
  const theirs = useRef<{ id: number; said: string }>({ id: 0, said: '' }); const who = useRef(id); who.current = id;
  const send = useCallback(async (account: number, key: string) => {
    const mine = now.current; const what = asOne(mine);
    try {
      await api('/api/app/w/settings', { method: 'PATCH', body: { app_prefs: mine }, token: key });
      if (who.current !== account) return;
      theirs.current = { id: account, said: what }; if (asOne(now.current) === what) await Storage.removeItem(UNSENT + account);
    } catch { /* sent again when the app is next in front */ }
  }, []);
  const read = useCallback(async (account: number, key: string) => {
    if (readNow(UNSENT + account)) { theirs.current = { id: account, said: '' }; await send(account, key); return; }
    try {
      const got = (await api<{ settings: { app_prefs?: Prefs } }>('/api/app/w/settings', { token: key })).settings.app_prefs || {};
      // Changed here meanwhile, or another account came in: that stands.
      if (who.current !== account || readNow(UNSENT + account)) return;
      if (!got.flags) { await send(account, key); return; }
      // A language is only taken on a phone where none was picked: the one picked here stays.
      const speak = got.lang && !readNow('luka.lang') ? got.lang : now.current.lang;
      const next: Prefs = { flags: { ...now.current.flags, ...got.flags }, lang: speak, size: got.size || 1, fade: got.fade || 0, quiet: got.quiet || null };
      theirs.current = { id: account, said: asOne(next) };
      if (asOne(next) === asOne(now.current)) return;
      putFlags(got.flags); if (speak && speak !== now.current.lang) setLang(speak); setBigger(next.size!); setCrossfade(next.fade!); await setQuietHours(next.quiet || null);
    } catch { /* read again when the app is next in front */ }
  }, [putFlags, send, setBigger, setCrossfade, setLang]);
  const up = ready && loaded && quiet !== undefined;
  useEffect(() => {
    if (!up || !id || !token) return;
    read(id, token);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') read(id, token); });
    return () => sub.remove();
  }, [up, id, token, read]);
  // Something was changed here.
  useEffect(() => {
    if (!up || !id || !token || theirs.current.id !== id || theirs.current.said === said) return;
    const wait = setTimeout(() => { if (theirs.current.id !== id || theirs.current.said === asOne(now.current)) return; Storage.setItem(UNSENT + id, '1').then(() => send(id, token)); }, 500);
    return () => clearTimeout(wait);
  }, [up, id, token, said, send]);
  return null;
}
