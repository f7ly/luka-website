// Each account wears its own theme. It's kept with the account on the server, so it's there on another phone; on this one it
// changes at once and is sent behind (again later, if there was no connection).
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useAccount, type MyTheme } from './account';
import { api } from './api';
import { savedLook, useSettings } from './settings';
import Storage, { readNow } from './storage';
import { isTheme } from './themes';

/** Not on the server yet. */
const UNSENT = 'luka.theme.unsent.';
/** What's worn with nobody signed in. */
const NOBODY = 'luka.theme.0';
const unsent = (id: number): MyTheme | null => { try { const t = JSON.parse(readNow(UNSENT + id) || 'null'); return isTheme(t?.id) ? t : null; } catch { return null; } };
async function send(id: number, token: string, theme: MyTheme) {
  try {
    await api('/api/app/me/theme', { method: 'PUT', body: { theme }, token });
    if (readNow(UNSENT + id) === JSON.stringify(theme)) await Storage.removeItem(UNSENT + id);
  } catch { /* sent again when the app is next in front */ }
}

/** Puts a theme on, for the account in use. */
export function useWear() {
  const { setTheme } = useSettings(); const account = useAccount();
  const now = useRef(account); now.current = account;
  return useCallback((id: string) => {
    if (!isTheme(id)) return;
    setTheme(id);
    const { listener, token, wears } = now.current;
    if (!listener || !token) { Storage.setItem(NOBODY, id); return; }
    const theme = { id };
    Storage.setItem(UNSENT + listener.id, JSON.stringify(theme)).then(() => send(listener.id, token, theme));
    wears(theme);
  }, [setTheme]);
}

/** Follows the account in use: its theme comes on with it, and when it's changed from another phone. */
export function ThemeSync() {
  const { setTheme } = useSettings(); const { ready, listener, token } = useAccount();
  const id = listener?.id || 0; const theirs = listener?.theme?.id;
  const before = useRef<number | null>(null);
  useEffect(() => {
    if (!ready || (token && !id)) return;
    const mine = id ? unsent(id)?.id || theirs : readNow(NOBODY);
    // Someone else's turn: nothing to show for it. The same account: it changes softly.
    setTheme(isTheme(mine) ? mine : savedLook(), before.current !== id); before.current = id;
  }, [ready, id, theirs, token, setTheme]);
  useEffect(() => {
    if (!id || !token) return;
    const again = () => { const t = unsent(id); if (t) send(id, token, t); };
    again();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') again(); });
    return () => sub.remove();
  }, [id, token]);
  return null;
}
