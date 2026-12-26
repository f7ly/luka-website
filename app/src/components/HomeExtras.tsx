// On Home: the song of the day and the moods the artists tagged their songs with.
import { RowScroll } from './WaveSheets';
import { router } from 'expo-router';
import AsyncStorage from '../lib/storage';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { MOODS, moodEmoji } from '../lib/extras';
import { useOnline } from '../lib/online';
import { useSettings } from '../lib/settings';
import { PartTitle } from './MusicParts';
import { Icon, Press, T, useRow } from './ui';

let lastDay: { key: string; id: number | null } | null = null;

/** Today's song. `settled`: it's known whether there's one. */
export function useDaySong() {
  const catalog = useCatalog(); const account = useAccount();
  const key = new Date().toISOString().slice(0, 10) + ':' + (account.token || '');
  const [dayId, setDayId] = useState<number | null>(lastDay?.key === key ? lastDay.id : null); const [settled, setSettled] = useState(lastDay?.key === key);
  useEffect(() => {
    // Today's pick is kept on the phone: it shows the moment Home opens, and is asked for once a day.
    // (Kept with its day, so tomorrow asks again.)
    const saved = 'luka.day.' + (account.token || '').slice(-24); const date = key.slice(0, 10);
    let live = true;
    if (lastDay?.key === key) { setSettled(true); return; }
    AsyncStorage.getItem(saved).then((v) => {
      if (!live) return;
      const [on, kept] = (v || '').split(' ');
      if (on === date && Number(kept)) { const id = Number(kept); lastDay = { key, id }; setDayId(id); setSettled(true); return; }
      api<{ trackId: number | null }>('/api/app/x/day', { token: account.token }).then((r) => {
        lastDay = { key, id: r.trackId };
        if (live) { setDayId(r.trackId); setSettled(true); }
        if (r.trackId) AsyncStorage.setItem(saved, date + ' ' + r.trackId).catch(() => {});
      }).catch(() => { if (live) setSettled(true); });
    }).catch(() => {});
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const day = dayId ? catalog.byId(dayId) : undefined;
  return { day: day?.audioUrl ? day : undefined, settled };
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
