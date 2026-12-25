// LuKa Top 50: the songs most phones played in the app over the last 7 days, refreshed every 10 minutes.
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Cover, GlassIcon, Icon, Press, T } from '../components/ui';
import { useTrackMenu } from '../components/TrackMenu';
import { arrive, reflow } from '../lib/motion';
import { api, peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';
import { ink } from '../lib/themes';

type Place = { id: number; listeners: number; was?: number | null; best?: number; days?: number };

/** Up, down, new or the same since the day before. */
function Move({ was, now }: { was?: number | null; now: number }) {
  const { t, colors } = useSettings();
  if (was === undefined) return null;
  if (was === null) return <T weight="bold" size={9} style={{ color: ink(colors, '#3d8bff') }}>{t('chartNew')}</T>;
  if (was === now) return <View style={{ width: 8, height: 2, borderRadius: 1, marginVertical: 5, backgroundColor: colors.faint }} />;
  const up = was > now;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Icon name={up ? 'caret-up' : 'caret-down'} size={10} color={up ? ink(colors, '#1db954') : colors.red} />
      <T size={10} style={{ color: up ? ink(colors, '#1db954') : colors.red }}>{Math.abs(was - now)}</T>
    </View>
  );
}

export default function Top() {
  const { t, colors, rtl } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const menu = useTrackMenu();
  const [rows, setRows] = useState<Place[] | null>(peek<{ tracks: Place[] }>('/api/app/charts/top')?.tracks || null);
  useEffect(() => { api<{ tracks: Place[] }>('/api/app/charts/top').then((r) => setRows(r.tracks || [])).catch(() => setRows((r) => r || [])); }, []);
  useFresh(() => { api<{ tracks: Place[] }>('/api/app/charts/top').then((r) => setRows(r.tracks || [])).catch(() => setRows((r) => r || [])); }, { every: 60 });
  const list = useMemo(() => (rows || []).map((x) => ({ ...x, track: catalog.byId(x.id) })).filter((x): x is Place & { track: Track } => Boolean(x.track)).slice(0, 50), [rows, catalog.tracks]);
  const tracks = list.map((x) => x.track);
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 120, paddingHorizontal: 16, gap: 6 }}>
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
        {list.map(({ track, listeners, was, best, days }, i) => (
          <Animated.View key={track.id} entering={arrive(i, 12)} layout={reflow}>
          <Press onPress={() => player.playList(tracks, track.id)} onLongPress={() => menu.open(track)} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 6 }}>
            <View style={{ width: 30, alignItems: 'center', gap: 1 }}>
              <T weight="bold" size={i < 3 ? 20 : 16} style={{ textAlign: 'center', color: i < 3 ? colors.text : colors.muted }}>{i + 1}</T>
              <Move was={was} now={i + 1} />
            </View>
            <Cover uri={track.cover} ratio={track.coverRatio} size={50} radius={4} />
            <View style={{ flex: 1, gap: 2 }}>
              <T weight="medium" size={15} numberOfLines={1} style={{ color: player.current?.id === track.id ? colors.text : undefined }}>{track.title}</T>
              <T muted size={13} numberOfLines={1}>{catalog.artistOf(track).name}{days && days > 6 && best ? ' · ' + t('chartBest', { n: best }) : ''}</T>
            </View>
            {listeners > 0 ? <T muted size={12}>{listeners}</T> : null}
          </Press>
          </Animated.View>
        ))}
      </ScrollView>
    </View>
  );
}
