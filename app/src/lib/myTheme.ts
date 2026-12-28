// Each account wears its own theme. It's kept with the account on the server, so it's there on another phone; on this one it
// changes at once and is sent behind (again later, if there was no connection).
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useAccount } from './account';
import { api } from './api';
import { savedLook, useSettings } from './settings';
import Storage, { readNow } from './storage';
import { baseOf, isTheme, takenApart, wornAs, type MyTheme } from './themes';

/** Not on the server yet. */
const UNSENT = 'luka.theme.unsent.';
/** What's worn with nobody signed in. */
const NOBODY = 'luka.theme.0';
const unsent = (id: number): MyTheme | null => { try { const t = JSON.parse(readNow(UNSENT + id) || 'null'); return baseOf(t?.id) ? t : null; } catch { return null; } };
async function send(id: number, token: string, theme: MyTheme) {
  try {
    await api('/api/app/me/theme', { method: 'PUT', body: { theme }, token });
    if (readNow(UNSENT + id) === JSON.stringify(theme)) await Storage.removeItem(UNSENT + id);
  } catch { /* sent again when the app is next in front */ }
}

/** Puts a theme on (as `wornAs` writes it), for the account in use. */
export function useWear() {
  const { setTheme } = useSettings(); const keep = useKeep();
  return useCallback((worn: string, /** With no fade of its own. */ atOnce?: boolean) => { if (!isTheme(worn)) return; setTheme(worn, atOnce); keep(worn); }, [setTheme, keep]);
}
/** Keeps what's worn, and whether friends see it, with the account. */
function useKeep() {
  const account = useAccount(); const now = useRef(account); now.current = account;
  return useCallback((worn: string, show?: boolean) => {
    const { listener, token, wears } = now.current;
    if (!listener || !token) { Storage.setItem(NOBODY, worn); return; }
    const theme: MyTheme = { ...takenApart(worn), show: show ?? Boolean((unsent(listener.id) || listener.theme)?.show) };
    Storage.setItem(UNSENT + listener.id, JSON.stringify(theme)).then(() => send(listener.id, token, theme));
    wears(theme);
  }, []);
}
/** Whether friends see your theme on your profile, and the switch for it; nobody signed in: null. */
export function useShown(): [boolean, (on: boolean) => void] | null {
  const { theme } = useSettings(); const { listener, token } = useAccount(); const keep = useKeep();
  return listener && token ? [Boolean(listener.theme?.show), (on) => keep(theme, on)] : null;
}

/** Follows the account in use: its theme comes on with it, and when it's changed from another phone. */
export function ThemeSync() {
  const { setTheme } = useSettings(); const { ready, listener, token } = useAccount();
  const id = listener?.id || 0; const theirs = wornAs(listener?.theme);
  const before = useRef<number | null>(null);
  useEffect(() => {
    if (!ready || (token && !id)) return;
    const mine = id ? wornAs(unsent(id)) || theirs : readNow(NOBODY);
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
