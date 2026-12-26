// The Search tab: the box (it opens the search page), what everyone is playing, and everything there is to browse.
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Big, FieldBox, PartTitle, Round, SIDE, SmallTitle } from '../../components/MusicParts';
import { Page } from '../../components/Page';
import { wavesOn } from '../../components/TabBar';
import { useTrackMenu } from '../../components/TrackMenu';
import { Icon, Press, T, tight, useRow, WholeCover } from '../../components/ui';
import { shapeOf } from '../../lib/coverSize';
import { RowScroll } from '../../components/WaveSheets';
import { useAccount } from '../../lib/account';
import { api, peek } from '../../lib/api';
import { useCatalog, type Track } from '../../lib/catalog';
import { MOODS } from '../../lib/extras';
import { useFresh } from '../../lib/fresh';
import { arrive } from '../../lib/motion';
import { usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';
import { ink } from '../../lib/themes';

type Place = { id: number; listeners: number; was?: number | null };

export default function Search() {
  const { t, colors } = useSettings(); const { width } = useWindowDimensions(); const account = useAccount();
  const catalog = useCatalog();
  const row = useRow();
  const player = usePlayer();
  const menu = useTrackMenu();
  // A song chosen anywhere here opens its card.
  const play = (from: Track[], id: number) => { player.playList(from, id); router.push('/player'); };
  // What most phones play this week, and what is climbing since the day before.
  const [top, setTop] = useState<Place[]>(peek<{ tracks: Place[] }>('/api/app/charts/top')?.tracks || []);
  useEffect(() => { api<{ tracks: Place[] }>('/api/app/charts/top').then((r) => setTop(r.tracks || [])).catch(() => {}); }, []);
  useFresh(() => { api<{ tracks: Place[] }>('/api/app/charts/top').then((r) => setTop(r.tracks || [])).catch(() => {}); }, { every: 60 });
  const songs = useMemo(() => top.map((x) => catalog.byId(x.id)).filter((x): x is Track => Boolean(x)).slice(0, 12), [top, catalog.tracks]); // eslint-disable-line react-hooks/exhaustive-deps
  const climbing = useMemo(() => top.map((x, i) => ({ ...x, up: x.was ? x.was - i - 1 : 0 })).filter((x) => x.up > 0).sort((a, b) => b.up - a.up).map((x) => ({ up: x.up, track: catalog.byId(x.id) })).filter((x): x is { up: number; track: Track } => Boolean(x.track)).slice(0, 10), [top, catalog.tracks]); // eslint-disable-line react-hooks/exhaustive-deps
  const faces = useMemo(() => [...catalog.artists].filter((a) => a.avatar || a.cover).sort((a, b) => Number(account.follows.includes(b.id)) - Number(account.follows.includes(a.id)) || b.subscribers - a.subscribers).slice(0, 24), [catalog.artists, account.follows]);

  // Browse: only what actually has something in it.
  const words: [string, () => void][] = [
    ...(songs.length ? [[t('topFifty'), () => router.push('/top')] as [string, () => void]] : []),
    [t('frequencies'), () => router.push({ pathname: '/collection', params: { kind: 'frequency' } })],
    ...(catalog.tracks.some((x) => x.fromRelease) ? [[t('releases'), () => router.push({ pathname: '/collection', params: { kind: 'release' } })] as [string, () => void]] : []),
    [t('stations'), () => router.push('/radio')],
    ...(wavesOn ? [['Waves', () => router.push('/wave-search' as any)] as [string, () => void]] : []),
    [t('artistsChip'), () => router.push({ pathname: '/all', params: { kind: 'artists' } })],
    ...(catalog.videos.length ? [[t('exclusives'), () => router.push('/exclusives')] as [string, () => void]] : []),
    ...MOODS.filter((m) => (catalog.moods.get(m) || 0) >= 3).map((m) => [t(('mood_' + m) as any), () => router.push({ pathname: '/shelf', params: { kind: 'mood', m } })] as [string, () => void]),
  ];
  const half = Math.floor((width - SIDE * 2 - 9) / 2);

  const strip = (title: string, list: { track: Track; up?: number }[], all: () => void) => (
    <View style={{ marginBottom: 20 }}>
      <PartTitle title={title} onAll={all} />
      <RowScroll contentContainerStyle={[row, { gap: 12, paddingHorizontal: SIDE, paddingTop: 12, alignItems: 'flex-start' }]}>
        {list.map(({ track, up }, i) => (
          <Animated.View key={track.id} entering={arrive(i, 6)} style={{ width: Math.round(118 * shapeOf(track)) }}>
            <Press onPress={() => play(list.map((x) => x.track), track.id)} onLongPress={() => menu.open(track)} scaleTo={0.95}>
              <WholeCover track={track} room={{ width: 236, height: 118 }} radius={20} />
              <View style={[row, { alignItems: 'center', gap: 4, marginTop: 10 }]}>
                <T weight="semi" size={15} numberOfLines={1} style={{ flex: 1, letterSpacing: tight(track.title, -0.37) }}>{track.title}</T>
                {up ? <View style={{ flexDirection: 'row', alignItems: 'center' }}><Icon name="caret-up" size={11} color={ink(colors, '#1db954')} /><T weight="bold" size={11} style={{ color: ink(colors, '#1db954') }}>{up}</T></View> : null}
              </View>
              <T muted size={12.5} numberOfLines={1} style={{ marginTop: 1 }}>{catalog.artistOf(track).name}</T>
            </Press>
          </Animated.View>
        ))}
      </RowScroll>
    </View>
  );

  return (
    <Page wave={{ crest: 60, title: <SmallTitle>{t('search')}</SmallTitle>, end: <Press onPress={() => router.push('/find')} hitSlop={12} accessibilityLabel={t('search')}><Icon name="search-outline" size={24} /></Press>, top: (
      <View style={{ paddingHorizontal: SIDE, paddingBottom: 15, paddingTop: 2 }}>
        <Big most={42}>{t('search')}</Big>
        {/* The box opens the search page with the keyboard up. */}
        <FieldBox onPress={() => router.push('/find')} style={{ marginTop: 14 }}><T muted size={16} numberOfLines={1} style={{ flex: 1 }}>{t('searchPrompt')}</T></FieldBox>
      </View>
    ) }}>
      <View style={{ height: 17 }} />
      {songs.length ? strip(t('trendingSongs'), songs.map((track) => ({ track })), () => router.push('/top')) : null}
      {climbing.length >= 3 ? strip(t('climbing'), climbing, () => router.push('/top')) : null}
      <PartTitle title={t('browse')} />
      <View style={[row, { flexWrap: 'wrap', columnGap: 9, paddingHorizontal: SIDE, paddingVertical: 6 }]}>
        {words.map(([word, go]) => (
          <Press key={word} onPress={go} scaleTo={0.96} style={{ width: half, minHeight: 47, justifyContent: 'center' }}>
            <T weight="bold" size={26} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ letterSpacing: tight(word, -1.3) }}>{word}</T>
          </Press>
        ))}
      </View>
      <RowScroll style={{ marginTop: 10 }} contentContainerStyle={[row, { gap: 14, paddingHorizontal: SIDE, alignItems: 'flex-start' }]}>
        {faces.map((a) => <Round key={a.id} size={70} name={a.name} uri={a.avatar || a.cover} onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} />)}
      </RowScroll>
    </Page>
  );
}
