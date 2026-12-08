// On Home: the song of the day and the moods the artists tagged their songs with.
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { MOODS, moodEmoji } from '../lib/extras';
import { usePlayer } from '../lib/player';
import { useOnline } from '../lib/online';
import { useSettings } from '../lib/settings';
import { Cover, Icon, Press, T, useRow } from './ui';

let lastDay: { key: string; id: number | null } | null = null;

export function HomeExtras() {
  const { t, colors, rtl } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const player = usePlayer();
  const row = useRow();
  const online = useOnline();
  const key = new Date().toISOString().slice(0, 10) + ':' + (account.token || '');
  const [dayId, setDayId] = useState<number | null>(lastDay?.key === key ? lastDay.id : null);
  useEffect(() => {
    // Today's pick is kept on the phone: it shows the moment Home opens, and is asked for once a day.
    const saved = 'luka.day.' + key.slice(-24);
    let live = true;
    if (lastDay?.key === key) return;
    AsyncStorage.getItem(saved).then((v) => {
      if (!live) return;
      if (v) { const id = Number(v) || null; lastDay = { key, id }; setDayId(id); return; }
      api<{ trackId: number | null }>('/api/app/x/day', { token: account.token }).then((r) => {
        lastDay = { key, id: r.trackId };
        if (live) setDayId(r.trackId);
        if (r.trackId) AsyncStorage.setItem(saved, String(r.trackId)).catch(() => {});
      }).catch(() => {});
    }).catch(() => {});
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const day = dayId ? catalog.byId(dayId) : undefined;
  const moods = MOODS.filter((m) => catalog.tracks.filter((x) => x.mood === m).length >= 3);
  if (!day && !moods.length && online) return null;
  return (
    <View style={{ gap: 18, marginTop: 22 }}>
      {/* No internet: the downloads are one tap away. */}
      {!online ? (
        <Press onPress={() => router.push({ pathname: '/shelf', params: { kind: 'downloads' } })} scaleTo={0.98} style={[row, { marginHorizontal: 16, gap: 12, alignItems: 'center', padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.line }]}>
          <Icon name="cloud-offline-outline" size={22} />
          <T size={14} style={{ flex: 1 }}>{t('offlineBanner')}</T>
          <T weight="bold" size={14}>{t('downloads')}</T>
        </Press>
      ) : null}
      {day && day.audioUrl ? (
        <Press onPress={() => player.playList([day], day.id)} scaleTo={0.98} style={[row, { marginHorizontal: 16, gap: 14, alignItems: 'center', padding: 12, borderRadius: 16, backgroundColor: colors.raised }]}>
          <Cover uri={day.cover} ratio={day.coverRatio} size={72} radius={8} />
          <View style={{ flex: 1, gap: 3 }}>
            <T muted size={12}>{t('songOfDay')}</T>
            <T weight="bold" size={17} numberOfLines={1}>{day.title}</T>
            <T muted size={13} numberOfLines={1}>{catalog.artistOf(day).name}</T>
          </View>
          <Icon name={player.current?.id === day.id && player.playing ? 'pause-circle' : 'play-circle'} size={40} />
        </Press>
      ) : null}
      {moods.length ? (
        <View style={{ gap: 10 }}>
          <T weight="bold" size={21} style={{ paddingHorizontal: 16 }}>{t('moods')}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, flexDirection: rtl ? 'row-reverse' : 'row' }}>
            {moods.map((m) => (
              <Press key={m} onPress={() => router.push({ pathname: '/shelf', params: { kind: 'mood', m } })} scaleTo={0.95}
                style={{ width: 120, height: 72, borderRadius: 12, padding: 10, justifyContent: 'space-between', backgroundColor: colors.raised }}>
                <T size={22}>{moodEmoji[m]}</T>
                <T weight="bold" size={14}>{t(('mood_' + m) as any)}</T>
              </Press>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}
