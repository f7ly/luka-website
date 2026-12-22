// The Search tab, like Spotify: the search box (opens the search screen) and tiles to browse.
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useMemo } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { arrive } from '../../lib/motion';
import { Page } from '../../components/Page';
import { Icon, Press, T, useRow } from '../../components/ui';
import { useCatalog } from '../../lib/catalog';
import { useSettings } from '../../lib/settings';

export default function Search() {
  const { t, rtl } = useSettings();
  const catalog = useCatalog();
  const row = useRow();

  // Browse: only what actually has something in it, then one tile per artist in their cover's colour.
  const tints = useMemo(() => { const m = new Map<number, string>(); for (const x of catalog.tracks) if (x.color && x.artistId && !m.has(x.artistId)) m.set(x.artistId, x.color); return m; }, [catalog.tracks]);
  const paint = (c: string): [string, string] => [c, '#111214'];
  const tiles: { label: string; colors: [string, string]; go: () => void; picture?: string }[] = [
    { label: t('frequencies'), colors: ['#3a3d44', '#15161a'] as [string, string], go: () => router.push({ pathname: '/collection', params: { kind: 'frequency' } }) },
    ...(catalog.tracks.some((x) => x.fromRelease) ? [{ label: t('releases'), colors: ['#5a5f69', '#1d1f24'] as [string, string], go: () => router.push({ pathname: '/collection', params: { kind: 'release' } }) }] : []),
    ...(catalog.videos.length ? [{ label: t('exclusives'), colors: ['#2a2c31', '#000000'] as [string, string], go: () => router.push('/exclusives') }] : []),
    ...catalog.artists.map((a) => ({
      label: a.name,
      picture: a.avatar || a.cover,
      colors: paint(tints.get(a.id) || '#4a4d55'),
      go: () => router.push({ pathname: '/artist', params: { id: String(a.id) } }),
    })),
  ];

  return (
    <Page>
      <T weight="bold" size={28} style={{ paddingHorizontal: 16, marginBottom: 14 }}>{t('search')}</T>
      {/* Like Spotify: the box opens the search screen with the keyboard up. */}
      <Press onPress={() => router.push('/find')} scaleTo={0.98} style={[row, { gap: 10, marginHorizontal: 16, paddingHorizontal: 14, height: 48, borderRadius: 10, backgroundColor: '#ffffff' }]}>
        <Icon name="search-outline" size={22} color="#111" />
        <T weight="medium" size={15} style={{ color: 'rgba(17,17,17,0.6)', flex: 1 }}>{t('searchPrompt')}</T>
      </Press>

      {/* Browse: categories that have something, then one tile per artist. */}
      <>
          <T weight="bold" size={17} style={{ paddingHorizontal: 16, marginTop: 26, marginBottom: 12 }}>{t('browse')}</T>
          <View style={[row, { flexWrap: 'wrap', gap: 12, paddingHorizontal: 16 }]}>
            {tiles.map((tile, i) => (
              <Animated.View key={tile.label} entering={arrive(i, 10)} style={{ width: '47.8%' }}>
              <Press onPress={tile.go} scaleTo={0.96} style={{ height: 100, borderRadius: 10, overflow: 'hidden' }}>
                <LinearGradient colors={tile.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, padding: 12 }}>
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
