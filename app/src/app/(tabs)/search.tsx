// Search across every song, frequency and video. Empty search shows the browse tiles.
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Page } from '../../components/Page';
import { useTrackMenu } from '../../components/TrackMenu';
import { TrackRow } from '../../components/TrackRow';
import { Avatar, Cover, Icon, Press, T, useRow } from '../../components/ui';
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
          {people.map((a) => (
            <Press key={'a' + a.id} onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} style={[row, { gap: 12, paddingVertical: 7, paddingHorizontal: 16 }]}>
              <Avatar name={a.name} uri={a.avatar || a.cover} size={50} />
              <View style={{ flex: 1 }}>
                <T weight="medium" size={16} numberOfLines={1}>{a.name}</T>
                <T muted size={13}>{t('artistLabel')}</T>
              </View>
            </Press>
          ))}
          {tracks.map((track) => <TrackRow key={track.id} track={track} list={tracks} onMenu={menu.open} />)}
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
