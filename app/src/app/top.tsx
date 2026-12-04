// LuKa Top 50: the songs most phones played in the app over the last 7 days, refreshed every 10 minutes.
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Cover, GlassIcon, Press, T } from '../components/ui';
import { api } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';

export default function Top() {
  const { t, colors, rtl } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<{ id: number; listeners: number }[] | null>(null);
  useEffect(() => { api<{ tracks: { id: number; listeners: number }[] }>('/api/app/charts/top').then((r) => setRows(r.tracks || [])).catch(() => setRows([])); }, []);
  const list = useMemo(() => (rows || []).map((x) => ({ track: catalog.byId(x.id), listeners: x.listeners })).filter((x): x is { track: Track; listeners: number } => Boolean(x.track)).slice(0, 50), [rows, catalog.tracks]);
  const tracks = list.map((x) => x.track);
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 120, paddingHorizontal: 16, gap: 6 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        </View>
        <T weight="bold" size={32}>{t('top50')}</T>
        <T muted size={14} style={{ marginBottom: 12 }}>{t('top50Hint')}</T>
        {tracks.length ? (
          <Press onPress={() => player.playList(tracks, tracks[0].id)} scaleTo={0.96} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', height: 44, paddingHorizontal: 24, borderRadius: 22, backgroundColor: colors.accent, justifyContent: 'center', marginBottom: 10 }}>
            <T weight="bold" size={15} style={{ color: colors.accentText }}>{t('play')}</T>
          </Press>
        ) : null}
        {rows === null ? <ActivityIndicator color={colors.muted} /> : !list.length ? <T muted size={14}>{t('top50Empty')}</T> : null}
        {list.map(({ track, listeners }, i) => (
          <Press key={track.id} onPress={() => player.playList(tracks, track.id)} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 6 }}>
            <T weight="bold" size={16} style={{ width: 28, textAlign: 'center', color: i < 3 ? colors.text : colors.muted }}>{i + 1}</T>
            <Cover uri={track.cover} ratio={track.coverRatio} size={50} radius={4} />
            <View style={{ flex: 1, gap: 2 }}>
              <T weight="medium" size={15} numberOfLines={1} style={{ color: player.current?.id === track.id ? colors.text : undefined }}>{track.title}</T>
              <T muted size={13} numberOfLines={1}>{catalog.artistOf(track).name}</T>
            </View>
            {listeners > 0 ? <T muted size={12}>{listeners}</T> : null}
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
