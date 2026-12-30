// Downloads follow the account (like Spotify): each account has its own list, kept on the server.
// Sign in on another phone and the same songs download there quietly; switch accounts and only that
// account's downloads show. The list is also kept on the phone per account, so it shows offline.
import AsyncStorage from './storage';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useAccount } from './account';
import { api, flushOutbox } from './api';
import { useCatalog } from './catalog';
import { isOnline, useOnline } from './online';
import { downloadedNames, downloadSongs, downloadsReady, hasFile, nameOfSong, onDownloadChange, ownedNames, setOwnedDownloads } from './songCache';

const keyOf = (id: number) => 'luka.downloads.' + id;
const CLAIMED = 'luka.downloads.claimed';

export function DownloadsSync() {
  const account = useAccount();
  const catalog = useCatalog();
  const id = Number(account.listener?.id) || 0;
  const token = account.token;
  const ready = catalog.tracks.length > 0;
  const tracksRef = useRef(catalog.tracks);
  tracksRef.current = catalog.tracks;
  const online = useOnline();

  // What the listener adds or removes goes to the account's list on the server.
  useEffect(() => {
    if (!id || !token) { onDownloadChange({}); return; }
    const idsOf = (urls: string[]) => {
      const names = new Set(urls.map(nameOfSong));
      return tracksRef.current.filter((x) => x.audioUrl && names.has(nameOfSong(x.audioUrl))).map((x) => x.id);
    };
    const remember = () => AsyncStorage.setItem(keyOf(id), JSON.stringify(ownedNames())).catch(() => {});
    onDownloadChange({
      add: (urls) => { const ids = idsOf(urls); if (ids.length) api('/api/app/s/downloads', { method: 'POST', body: { ids }, token }).catch(() => {}); remember(); },
      remove: (urls) => { const ids = idsOf(urls); if (ids.length) api('/api/app/s/downloads', { method: 'DELETE', body: { ids }, token }).catch(() => {}); remember(); },
    });
    return () => onDownloadChange({});
  }, [id, token]);

  // On sign-in or switching accounts: that account's list, then the missing songs download quietly.
  useEffect(() => {
    if (!id || !token) { setOwnedDownloads(null); return; }
    let live = true;
    (async () => {
      const kept = await AsyncStorage.getItem(keyOf(id)).then((raw) => (raw ? JSON.parse(raw) as string[] : null)).catch(() => null);
      if (kept && live) setOwnedDownloads(kept);
      if (!ready) return;
      await flushOutbox().catch(() => {}); // (one taken off with no connection doesn't come back)
      const r = await api<{ ids: number[] }>('/api/app/s/downloads', { token }).catch(() => null);
      if (!r || !live) return;
      let ids = r.ids;
      // The first account to sign in on this phone keeps the songs already downloaded on it.
      if (!ids.length && !(await AsyncStorage.getItem(CLAIMED).catch(() => null))) {
        await downloadsReady;
        const onPhone = new Set(downloadedNames());
        ids = catalog.tracks.filter((x) => x.audioUrl && onPhone.has(nameOfSong(x.audioUrl))).map((x) => x.id);
        if (ids.length) api('/api/app/s/downloads', { method: 'POST', body: { ids }, token }).catch(() => {});
      }
      AsyncStorage.setItem(CLAIMED, '1').catch(() => {});
      const urls = ids.map((x) => catalog.byId(x)?.audioUrl).filter((u): u is string => Boolean(u));
      setOwnedDownloads(urls.map(nameOfSong));
      AsyncStorage.setItem(keyOf(id), JSON.stringify(urls.map(nameOfSong))).catch(() => {});
      if (live) downloadSongs(urls, undefined, true);
    })();
    return () => { live = false; };
  }, [id, token, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  // Songs of the list that did not finish (no network, app closed mid-way): tried again when the
  // network comes back and each time the app opens.
  useEffect(() => {
    if (!id || !token || !ready) return;
    const retry = () => {
      if (!isOnline()) return;
      const names = new Set(ownedNames());
      const urls = tracksRef.current.filter((x) => x.audioUrl && names.has(nameOfSong(x.audioUrl)) && !hasFile(x.audioUrl)).map((x) => x.audioUrl);
      if (urls.length) downloadSongs(urls, undefined, true);
    };
    const first = setTimeout(retry, 6000);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') setTimeout(retry, 3000); });
    return () => { clearTimeout(first); sub.remove(); };
  }, [id, token, ready, online]);
  return null;
}
