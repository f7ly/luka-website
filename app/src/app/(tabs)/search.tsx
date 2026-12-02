// Search across every song, frequency and video. Empty search shows the browse tiles.
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { TextInput, View } from 'react-native';
import { Page } from '../../components/Page';
import { useTrackMenu } from '../../components/TrackMenu';
import { TrackRow } from '../../components/TrackRow';
import { Avatar, Cover, Icon, Press, T, useRow, VerifiedBadge } from '../../components/ui';
import { useCatalog } from '../../lib/catalog';
import { useSettings } from '../../lib/settings';

const normal = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[ً-ٟـ]/g, '').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();

export default function Search() {
  const { t, colors, font, rtl } = useSettings();
  const catalog = useCatalog();
  const menu = useTrackMenu();
  const row = useRow();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = normal(query);
    if (!q) return [];
    // Only what can actually play, so a result never leads to nothing.
    return [...catalog.tracks, ...catalog.videos].filter((item) => normal(item.title).includes(q) || normal(item.description).includes(q) || normal(catalog.artistOf(item).name).includes(q));
  }, [query, catalog]);
  const people = useMemo(() => (query ? catalog.artists.filter((a) => normal(a.name).includes(normal(query))) : []), [query, catalog.artists]);
  const tracks = results.filter((item) => item.kind !== 'video');
  const videos = results.filter((item) => item.kind === 'video');

  // Browse: only what actually has something in it, then one tile per artist in their cover's colour.
  const paint = (c: string): [string, string] => [c, '#111214'];
  const tiles: { label: string; colors: [string, string]; go: () => void }[] = [
    { label: t('frequencies'), colors: ['#3a3d44', '#15161a'] as [string, string], go: () => router.push({ pathname: '/collection', params: { kind: 'frequency' } }) },
    ...(catalog.tracks.some((x) => x.fromRelease) ? [{ label: t('releases'), colors: ['#5a5f69', '#1d1f24'] as [string, string], go: () => router.push({ pathname: '/collection', params: { kind: 'release' } }) }] : []),
    ...(catalog.videos.length ? [{ label: t('exclusives'), colors: ['#2a2c31', '#000000'] as [string, string], go: () => router.push('/exclusives') }] : []),
    ...catalog.artists.map((a) => ({
      label: a.name,
      colors: paint(catalog.tracks.find((x) => x.artistId === a.id && x.color)?.color || '#4a4d55'),
      go: () => router.push({ pathname: '/artist', params: { id: String(a.id) } }),
    })),
  ];

  return (
    <Page>
      <T weight="bold" size={28} style={{ paddingHorizontal: 16, marginBottom: 14 }}>{t('search')}</T>
      <View style={[row, { gap: 10, marginHorizontal: 16, paddingHorizontal: 14, height: 48, borderRadius: 12, backgroundColor: colors.dark ? '#ffffff' : '#ffffff' }]}>
        <Icon name="search-outline" size={20} color="#111" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('searchHint')}
          placeholderTextColor="rgba(17,17,17,0.5)"
          style={{ flex: 1, fontFamily: font.medium, fontSize: 16, color: '#111', textAlign: rtl ? 'right' : 'left' }}
          returnKeyType="search"
          clearButtonMode="while-editing"
          autoCorrect={false}
        />
      </View>

      {!query ? (
        <>
          <T weight="bold" size={17} style={{ paddingHorizontal: 16, marginTop: 26, marginBottom: 12 }}>{t('browse')}</T>
          <View style={[row, { flexWrap: 'wrap', gap: 12, paddingHorizontal: 16 }]}>
            {tiles.map((tile) => (
              <Press key={tile.label} onPress={tile.go} scaleTo={0.96} style={{ width: '47%', height: 96, borderRadius: 10, overflow: 'hidden' }}>
                <LinearGradient colors={tile.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, padding: 12 }}>
                  <T weight="bold" size={17} style={{ color: '#fff' }}>{tile.label}</T>
                </LinearGradient>
              </Press>
            ))}
          </View>
        </>
      ) : !results.length && !people.length ? (
        <T muted style={{ padding: 24, textAlign: 'center' }}>{t('noResults')}</T>
      ) : (
        <View style={{ marginTop: 14 }}>
          {/* Like Spotify: the best-matching artist as a big "top result" card. */}
          {people[0] ? (
            <Animated.View key={'top' + people[0].id} entering={FadeInDown.duration(550)} style={{ marginHorizontal: 16, marginBottom: 12 }}>
              <T weight="bold" size={18} style={{ marginBottom: 10 }}>{t('topResult')}</T>
              <Press haptic onPress={() => router.push({ pathname: '/artist', params: { id: String(people[0].id) } })} scaleTo={0.97}
                style={{ padding: 16, borderRadius: 12, backgroundColor: colors.raised, gap: 12, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
                <Avatar name={people[0].name} uri={people[0].avatar || people[0].cover} size={96} />
                <View style={[row, { gap: 6 }]}>
                  <T weight="bold" size={24} numberOfLines={1} style={{ flexShrink: 1 }}>{people[0].name}</T>
                  {people[0].verified || people[0].owner ? <VerifiedBadge size={16} owner={people[0].owner} /> : null}
                </View>
                <T muted size={13}>{t('artistLabel')}</T>
              </Press>
            </Animated.View>
          ) : null}
          {people.slice(1).map((a) => (
            <Press key={'a' + a.id} onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} style={[row, { gap: 12, paddingVertical: 7, paddingHorizontal: 16 }]}>
              <Avatar name={a.name} uri={a.avatar || a.cover} size={50} />
              <View style={{ flex: 1 }}>
                <T weight="medium" size={16} numberOfLines={1}>{a.name}</T>
                <T muted size={13}>{t('artistLabel')}</T>
              </View>
            </Press>
          ))}
          {tracks.slice(0, 60).map((track) => <TrackRow key={track.id} track={track} list={tracks} onMenu={menu.open} />)}
          {videos.map((video) => (
            <Press key={video.id} onPress={() => router.push({ pathname: '/exclusives', params: { id: String(video.id) } })} style={[row, { gap: 12, paddingVertical: 7, paddingHorizontal: 16 }]}>
              <Cover uri={video.cover} ratio={video.coverRatio} size={50} radius={5} />
              <View style={{ flex: 1 }}>
                <T weight="medium" size={16} numberOfLines={1}>{video.title}</T>
                <T muted size={13}>{t('exclusives')}</T>
              </View>
            </Press>
          ))}
        </View>
      )}
    </Page>
  );
}
