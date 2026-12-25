// The Search tab, like Spotify: the search box (opens the search screen) and tiles to browse.
import { RowScroll } from '../../components/WaveSheets';
import { router, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { arrive } from '../../lib/motion';
import { Page } from '../../components/Page';
import { Avatar, Cover, Icon, Press, T, useRow } from '../../components/ui';
import { useTrackMenu } from '../../components/TrackMenu';
import { wavesOn } from '../../components/TabBar';
import { api, peek } from '../../lib/api';
import { useCatalog, type Artist, type Track } from '../../lib/catalog';
import { MOODS, moodEmoji } from '../../lib/extras';
import { usePlayer } from '../../lib/player';
import { readMine } from '../../lib/mine';
import { useSettings } from '../../lib/settings';
import { useFresh } from '../../lib/fresh';
import { ink, mix } from '../../lib/themes';

type Place = { id: number; listeners: number; was?: number | null };
type Looked = { type: 'artist' | 'track'; id: number };

export default function Search() {
  const { t, rtl, colors } = useSettings();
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
  // What you looked for last, one tap away.
  const [looked, setLooked] = useState<Looked[]>([]);
  useFocusEffect(useCallback(() => { readMine<Looked>('luka.recentSearches').then((l) => setLooked(l.slice(0, 12))); }, []));
  const recent = useMemo(() => looked.map((r) => (r.type === 'track' ? { track: catalog.byId(r.id) } : { artist: catalog.artists.find((a) => a.id === r.id) }) as { track?: Track; artist?: Artist }).filter((x) => x.track || x.artist), [looked, catalog.tracks, catalog.artists]); // eslint-disable-line react-hooks/exhaustive-deps

  // Browse: only what actually has something in it, then one tile per artist in their cover's colour.
  const tints = useMemo(() => { const m = new Map<number, string>(); for (const x of catalog.tracks) if (x.color && x.artistId && !m.has(x.artistId)) m.set(x.artistId, x.color); return m; }, [catalog.tracks]);
  const paint = (c: string): [string, string] => [c, '#111214'];
  const tiles: { label: string; colors: [string, string]; go: () => void; picture?: string }[] = [
    ...(songs.length ? [{ label: t('top50'), picture: songs[0].cover, colors: [songs[0].color || '#6b4a2b', '#15161a'] as [string, string], go: () => router.push('/top') }] : []),
    { label: t('frequencies'), colors: ['#3a3d44', '#15161a'] as [string, string], go: () => router.push({ pathname: '/collection', params: { kind: 'frequency' } }) },
    ...(catalog.tracks.some((x) => x.fromRelease) ? [{ label: t('releases'), colors: ['#5a5f69', '#1d1f24'] as [string, string], go: () => router.push({ pathname: '/collection', params: { kind: 'release' } }) }] : []),
    ...(catalog.videos.length ? [{ label: t('exclusives'), colors: ['#2a2c31', '#000000'] as [string, string], go: () => router.push('/exclusives') }] : []),
    { label: t('stations'), colors: ['#31474a', '#111214'] as [string, string], go: () => router.push('/radio') },
    ...(wavesOn ? [{ label: 'Waves', colors: ['#44303a', '#111214'] as [string, string], go: () => router.push('/wave-search' as any) }] : []),
    ...MOODS.filter((m) => (catalog.moods.get(m) || 0) >= 3).map((m) => ({ label: moodEmoji[m] + ' ' + t(('mood_' + m) as any), colors: ['#3b3f52', '#14151a'] as [string, string], go: () => router.push({ pathname: '/shelf', params: { kind: 'mood', m } }) })),
    ...catalog.artists.map((a) => ({
      label: a.name,
      picture: a.avatar || a.cover,
      colors: paint(tints.get(a.id) || '#4a4d55'),
      go: () => router.push({ pathname: '/artist', params: { id: String(a.id) } }),
    })),
  ];

  const strip = (title: string, list: { track: Track; up?: number }[], all: () => void) => (
    <View style={{ marginTop: 24 }}>
      <Press onPress={all} style={[row, { alignItems: 'center', paddingHorizontal: 16, marginBottom: 12, gap: 4 }]}>
        <T weight="bold" size={17}>{title}</T><Icon name="chevron-forward" size={16} color={colors.muted} flip />
      </Press>
      <RowScroll contentContainerStyle={[row, { gap: 12, paddingHorizontal: 16 }]}>
        {list.map(({ track, up }, i) => (
          <Animated.View key={track.id} entering={arrive(i, 6)} style={{ width: 118 }}>
            <Press onPress={() => play(list.map((x) => x.track), track.id)} onLongPress={() => menu.open(track)} scaleTo={0.95} style={{ gap: 6 }}>
              <Cover uri={track.cover} ratio={track.coverRatio} size={118} radius={8} />
              <View style={[row, { alignItems: 'center', gap: 4 }]}>
                <T weight="bold" size={13} numberOfLines={1} style={{ flex: 1 }}>{track.title}</T>
                {up ? <View style={{ flexDirection: 'row', alignItems: 'center' }}><Icon name="caret-up" size={11} color={ink(colors, '#1db954')} /><T weight="bold" size={11} style={{ color: '#1db954' }}>{up}</T></View> : null}
              </View>
              <T muted size={12} numberOfLines={1}>{catalog.artistOf(track).name}</T>
            </Press>
          </Animated.View>
        ))}
      </RowScroll>
    </View>
  );

  return (
    <Page>
      <T weight="bold" size={28} style={{ paddingHorizontal: 16, marginBottom: 14 }}>{t('search')}</T>
      {/* Like Spotify: the box opens the search screen with the keyboard up. */}
      <Press onPress={() => router.push('/find')} scaleTo={0.98} style={[row, { gap: 10, marginHorizontal: 16, paddingHorizontal: 14, height: 48, borderRadius: 24, backgroundColor: colors.theme ? colors.surface : '#ffffff' }]}>
        <Icon name="search-outline" size={22} color={colors.theme ? colors.text : '#111'} />
        <T weight="medium" size={15} style={{ color: colors.theme ? colors.muted : 'rgba(17,17,17,0.6)', flex: 1 }}>{t('searchPrompt')}</T>
      </Press>

      {recent.length ? (
        <RowScroll style={{ marginTop: 16 }} contentContainerStyle={[row, { gap: 8, paddingHorizontal: 16 }]}>
          {recent.map((x, i) => (
            <Animated.View key={x.track ? 't' + x.track.id : 'a' + x.artist!.id} entering={arrive(i, 6)}>
              <Press onPress={() => (x.track ? play([x.track], x.track.id) : router.push({ pathname: '/artist', params: { id: String(x.artist!.id) } }))} scaleTo={0.95}
                style={[row, { alignItems: 'center', gap: 8, height: 40, borderRadius: 20, paddingHorizontal: 5, backgroundColor: colors.raised, maxWidth: 210 }]}>
                {x.track ? <Cover uri={x.track.cover} size={30} radius={15} /> : <Avatar name={x.artist!.name} uri={x.artist!.avatar || x.artist!.cover} size={30} />}
                <T weight="medium" size={13} numberOfLines={1} style={{ flexShrink: 1, paddingEnd: 8 }}>{x.track ? x.track.title : x.artist!.name}</T>
              </Press>
            </Animated.View>
          ))}
        </RowScroll>
      ) : null}

      {songs.length >= 4 ? strip(t('trendingSongs'), songs.map((track) => ({ track })), () => router.push('/top')) : null}
      {climbing.length >= 3 ? strip(t('climbing'), climbing, () => router.push('/top')) : null}

      {/* Browse: categories that have something, then one tile per artist. */}
      <>
          <T weight="bold" size={17} style={{ paddingHorizontal: 16, marginTop: 26, marginBottom: 12 }}>{t('browse')}</T>
          <View style={[row, { flexWrap: 'wrap', gap: 12, paddingHorizontal: 16 }]}>
            {tiles.map((tile, i) => (
              <Animated.View key={tile.label} entering={arrive(i, 10)} style={{ width: '47.8%' }}>
              <Press onPress={tile.go} scaleTo={0.96} style={{ height: 100, borderRadius: 10, overflow: 'hidden' }}>
                <LinearGradient colors={colors.theme ? [colors.brand, mix(colors.brand, '#000000', 0.5)] : tile.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, padding: 12 }}>
                  <T weight="bold" size={17} numberOfLines={2} style={{ color: '#fff', maxWidth: tile.picture ? '66%' : '100%', alignSelf: rtl ? 'flex-end' : 'flex-start' }}>{tile.label}</T>
                  {/* The artist's picture leaning out of the corner, like Spotify's tiles. */}
                  {tile.picture ? <Image source={{ uri: tile.picture }} style={{ position: 'absolute', bottom: -8, [rtl ? 'left' : 'right']: -14, width: 74, height: 74, borderRadius: 6, transform: [{ rotate: rtl ? '-22deg' : '22deg' }] } as any} contentFit="cover" transition={200} /> : null}
                </LinearGradient>
              </Press>
              </Animated.View>
            ))}
          </View>
      </>
    </Page>
  );
}
