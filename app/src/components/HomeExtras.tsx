// On Home: the song of the day and the moods the artists tagged their songs with.
import { RowScroll } from './WaveSheets';
import { router } from 'expo-router';
import AsyncStorage from '../lib/storage';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { dayFor, playable } from '../lib/daySong';
import { MOODS, moodEmoji } from '../lib/extras';
import { useOnline } from '../lib/online';
import { useSettings } from '../lib/settings';
import { PartTitle } from './MusicParts';
import { Icon, Press, T, useRow } from './ui';

let lastDay: { key: string; id: number } | null = null;
const askedFor = new Set<string>();
const inTime = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('late')), ms))]);

/** Today's song: there's always one while there are songs. */
export function useDaySong() {
  const catalog = useCatalog(); const account = useAccount(); const now = useRef(catalog); now.current = catalog;
  const date = new Date().toISOString().slice(0, 10); const key = date + ':' + (account.token || '');
  const [, again] = useState(0); const [late, setLate] = useState(false);
  useEffect(() => { const id = setTimeout(() => setLate(true), 4000); return () => clearTimeout(id); }, []);
  const loaded = catalog.tracks.length > 0 && (!catalog.loading || late); const ready = useRef(loaded); ready.current = loaded;
  const known = lastDay?.key === key ? catalog.byId(lastDay.id) : undefined; const day = playable(known) ? known : undefined;
  const missing = !day;
  useEffect(() => {
    // Today's pick is kept on the phone: it shows the moment Home opens. One that isn't there any more is let go of, and another asked for.
    if (!missing) return undefined;
    const saved = 'luka.day2.' + (account.token || '').slice(-24); let live = true;
    (async () => {
      const [on, id] = ((await AsyncStorage.getItem(saved).catch(() => null)) || '').split(' ');
      const kept = on === date ? Number(id) || 0 : 0;
      const got = await dayFor({
        kept, seed: key, loaded: () => ready.current, find: (n) => now.current.byId(n), list: () => now.current.tracks,
        ask: async (not) => (await inTime(api<{ trackId: number | null }>('/api/app/x/day' + (not ? '?not=' + not : ''), { token: account.token }), 3500)).trackId || 0,
      });
      if (!live) return;
      if (got.keep !== kept) (got.keep ? AsyncStorage.setItem(saved, date + ' ' + got.keep) : AsyncStorage.removeItem(saved)).catch(() => {});
      if (got.id) { lastDay = { key, id: got.id }; again((n) => n + 1); }
    })();
    return () => { live = false; };
  }, [key, loaded, missing]); // eslint-disable-line react-hooks/exhaustive-deps
  // One may have been set for this account since: asked once each time the app opens, and it takes the kept one's place.
  useEffect(() => {
    if (!account.token || !loaded || askedFor.has(key)) return;
    askedFor.add(key);
    api<{ trackId: number | null; set?: boolean }>('/api/app/x/day', { token: account.token }).then(({ trackId, set }) => {
      if (!set || !trackId || (lastDay?.key === key && lastDay.id === trackId) || !playable(now.current.byId(trackId))) return;
      lastDay = { key, id: trackId }; AsyncStorage.setItem('luka.day2.' + (account.token || '').slice(-24), date + ' ' + trackId).catch(() => {}); again((n) => n + 1);
    }).catch(() => askedFor.delete(key));
  }, [key, loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  return { day };
}

/** No internet: the downloads are one tap away. */
export function OfflineRow() {
  const { t, colors } = useSettings(); const row = useRow(); const online = useOnline();
  return online ? null : (
        <Press onPress={() => router.push({ pathname: '/shelf', params: { kind: 'downloads' } })} scaleTo={0.98} style={[row, { marginHorizontal: 20, marginBottom: 20, gap: 12, alignItems: 'center', padding: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.line }]}>
          <Icon name="cloud-offline-outline" size={22} />
          <T size={14} style={{ flex: 1 }}>{t('offlineBanner')}</T>
          <T weight="bold" size={14}>{t('downloads')}</T>
        </Press>
  );
}

export function Moods() {
  const { t, colors, rtl } = useSettings(); const catalog = useCatalog();
  const moods = MOODS.filter((m) => (catalog.moods.get(m) || 0) >= 3);
  return moods.length ? (
        <View style={{ marginBottom: 8 }}>
          <PartTitle title={t('moods')} />
          <RowScroll contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 14, gap: 13, flexDirection: rtl ? 'row-reverse' : 'row' }}>
            {moods.map((m) => (
              <Press key={m} onPress={() => router.push({ pathname: '/shelf', params: { kind: 'mood', m } })} scaleTo={0.95}
                style={{ width: 120, height: 80, borderRadius: 22, padding: 14, justifyContent: 'space-between', backgroundColor: colors.raised }}>
                <T size={22}>{moodEmoji[m]}</T>
                <T weight="bold" size={14}>{t(('mood_' + m) as any)}</T>
              </Press>
            ))}
          </RowScroll>
        </View>
  ) : null;
}
