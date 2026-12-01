// The artist page: big picture with the name, play button, popular songs, bio and accounts.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { Glass, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';

export default function Artist() {
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const artist = catalog.artists.find((a) => String(a.id) === id) ?? catalog.artist;
  const songs = catalog.tracks.filter((item) => item.artistId === artist.id || (!item.artistId && artist === catalog.artist));
  // Like music apps: the artist's own photo fills the top; the channel banner only when there is no photo.
  const picture = artist.avatar || artist.cover;
  useEffect(() => { if (artist.id) player.visitArtist(artist.id); }, [artist.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const playingHere = player.current && songs.some((item) => item.id === player.current?.id);

  return (
    <Page inTabs={false} top={false}>
      <View style={{ height: 380, justifyContent: 'flex-end', padding: 16 }}>
        {picture ? <Image source={{ uri: picture }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" /> : null}
        <LinearGradient colors={['rgba(0,0,0,0.3)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.5)', colors.bg]} locations={[0, 0.35, 0.78, 1]} style={{ position: 'absolute', width: '100%', height: '100%' }} />
        <Press onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + 8, left: 14 }} hitSlop={10}>
          <Glass radius={19} style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" size={22} color="#fff" /></Glass>
        </Press>
        <T weight="bold" size={46} numberOfLines={2} style={{ color: '#fff', lineHeight: 54 }}>{artist.name}</T>
        {artist.verified || artist.owner ? (
          <View style={[row, { gap: 8, marginTop: 6 }]}>
            <VerifiedBadge size={18} onImage owner={artist.owner} />
            <T weight="bold" size={14} style={{ color: '#fff' }}>{artist.owner ? 'Owner' : t('verifiedArtist')}</T>
          </View>
        ) : null}
      </View>

      <View style={[row, { justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 6 }]}>
        <T muted size={14}>{t('tracks', { n: songs.length })}</T>
        <Press onPress={() => (playingHere ? player.toggle() : player.playList(songs))} scaleTo={0.9}
          style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={playingHere && player.playing ? 'pause' : 'play'} size={26} color={colors.accentText} />
        </Press>
      </View>

      <T weight="bold" size={21} style={{ paddingHorizontal: 16, marginTop: 16, marginBottom: 8 }}>{t('popular')}</T>
      {songs.map((track, i) => <TrackRow key={track.id} track={track} list={songs} number={i + 1} onMenu={menu.open} />)}

      {artist.bio ? (
        <View style={{ margin: 16, marginTop: 28, padding: 18, borderRadius: 18, backgroundColor: colors.raised, gap: 8 }}>
          <T weight="bold" size={18}>{t('about')}</T>
          <T muted size={15} style={{ lineHeight: 23 }}>{artist.bio}</T>
        </View>
      ) : null}

      {artist.links.length ? (
        <View style={{ paddingHorizontal: 16, marginTop: 10, gap: 4 }}>
          <T weight="bold" size={18} style={{ marginBottom: 6 }}>{t('follow')}</T>
          {[...artist.links, { label: t('website'), url: 'https://lukahere.com' }].map((link) => (
            <Press key={link.url} onPress={() => Linking.openURL(link.url)} scaleTo={0.98} style={[row, { justifyContent: 'space-between', paddingVertical: 12 }]}>
              <T weight="medium" size={16}>{link.label}</T>
              <Icon name="arrow-up-outline" size={18} color={colors.muted} />
            </Press>
          ))}
        </View>
      ) : null}
    </Page>
  );
}
