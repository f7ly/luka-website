// LuKa Top 50: the songs most phones played in the app over the last 7 days, refreshed every 10 minutes.
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { listTop } from '../components/ListHeader';
import { Names, SIDE } from '../components/MusicParts';
import { Page } from '../components/Page';
import { Cover, Icon, Press, T, useRow } from '../components/ui';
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
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const row = useRow();
  const menu = useTrackMenu();
  const [rows, setRows] = useState<Place[] | null>(peek<{ tracks: Place[] }>('/api/app/charts/top')?.tracks || null);
  useEffect(() => { api<{ tracks: Place[] }>('/api/app/charts/top').then((r) => setRows(r.tracks || [])).catch(() => setRows((r) => r || [])); }, []);
  useFresh(() => { api<{ tracks: Place[] }>('/api/app/charts/top').then((r) => setRows(r.tracks || [])).catch(() => setRows((r) => r || [])); }, { every: 60 });
  const list = useMemo(() => (rows || []).map((x) => ({ ...x, track: catalog.byId(x.id) })).filter((x): x is Place & { track: Track } => Boolean(x.track)).slice(0, 50), [rows, catalog.tracks]);
  const tracks = list.map((x) => x.track);
  return (
    <Page inTabs={false} wave={listTop({ title: t('topFifty'), subtitle: t('top50Hint'), cover: tracks[0]?.cover, ratio: tracks[0]?.coverRatio, list: tracks })}>
      <View style={{ height: 15 }} />
      {rows === null ? <ActivityIndicator color={colors.muted} /> : !list.length ? <T muted size={14} style={{ textAlign: 'center', padding: 24 }}>{t('top50Empty')}</T> : null}
      {list.map(({ track, listeners, was, best, days }, i) => (
        <Animated.View key={track.id} entering={arrive(i, 12)} layout={reflow}>
          <Press onPress={() => player.playList(tracks, track.id)} onLongPress={() => menu.open(track)} scaleTo={0.98} style={[row, { alignItems: 'center', gap: 14, paddingVertical: 6, paddingHorizontal: SIDE }]}>
            <View style={{ width: i < 9 ? 34 : 38, alignItems: 'center' }}>
              <T weight="bold" size={i < 9 ? 36 : 26} style={{ lineHeight: i < 9 ? 40 : 32, letterSpacing: -2 }}>{i + 1}</T>
              <Move was={was} now={i + 1} />
            </View>
            <Cover square uri={track.cover} ratio={track.coverRatio} size={56} radius={14} />
            <Names title={track.title} under={'\u2068' + catalog.artistOf(track).name + '\u2069' + (days && days > 6 && best ? ' · ' + t('chartBest', { n: best }) : '')} />
            {listeners > 0 ? <T muted size={13}>{listeners}</T> : null}
            <Press onPress={() => menu.open(track)} hitSlop={12} accessibilityLabel={t('more')}><Icon name="w-t-dots" size={23} /></Press>
          </Press>
        </Animated.View>
      ))}
    </Page>
  );
}
