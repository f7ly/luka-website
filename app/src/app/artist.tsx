// The artist page: big picture with the name, play button, popular songs, bio and accounts.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Linking, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { shareArtist } from '../components/ShareSheet';
import { TrackRow } from '../components/TrackRow';
import { Shelf } from '../components/Shelf';
import { Cover, Glass, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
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
  // Like Spotify: popular songs from the channel, and the artist's releases (YouTube Music / Topic) in their own row.
  const releases = songs.filter((item) => item.fromRelease);
  const channelSongs = songs.filter((item) => !item.fromRelease);
  const popular = channelSongs.length ? channelSongs : songs;
  // Shown a page at a time: artists with hundreds of songs would freeze the screen if drawn all at once.
  const [shown, setShown] = useState(5);
  // Like music apps: the artist's own photo fills the top; the channel banner only when there is no photo.
  const picture = artist.avatar || artist.cover;
  const screen = useWindowDimensions();
  useEffect(() => { if (artist.id) player.visitArtist(artist.id); }, [artist.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const playingHere = player.current && songs.some((item) => item.id === player.current?.id);

  return (
    <Page inTabs={false} top={false}>
      {/* Square, as wide as the screen: YouTube channel photos are square, so the whole photo shows, nothing cut. */}
      <View style={{ width: screen.width, height: Math.min(screen.width, 520), overflow: 'hidden', backgroundColor: '#1c1d21' }}>
        {picture ? <Image source={{ uri: picture }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" contentPosition="top" transition={250} /> : null}
        <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0)']} locations={[0, 0.3]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <Press onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + 8, left: 14 }} hitSlop={10}>
          <Glass radius={19} style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" size={22} color="#fff" /></Glass>
        </Press>
        <Press haptic onPress={() => shareArtist(artist)} style={{ position: 'absolute', top: insets.top + 8, right: 14 }} hitSlop={10} accessibilityLabel={t('share')}>
          <Glass radius={19} style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}><Icon name="share-outline" size={20} color="#fff" /></Glass>
        </Press>
      </View>

      {/* The name sits under the photo, never on it, so neither one covers the other. */}
      <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 6 }}>
        <T weight="bold" size={34} numberOfLines={2} style={{ lineHeight: 46, paddingTop: 2 }}>{artist.name}</T>
        {artist.verified || artist.owner ? (
          <View style={[row, { gap: 8 }]}>
            <VerifiedBadge size={18} owner={artist.owner} />
            <T weight="bold" size={14}>{artist.owner ? 'Owner' : t('verifiedArtist')}</T>
          </View>
        ) : null}
      </View>

      {/* Nothing to count or play until their first file is ready. */}
      {songs.length ? <View style={[row, { justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 10 }]}>
        <T muted size={14}>{t('tracks', { n: songs.length })}</T>
        <Press onPress={() => (playingHere ? player.toggle() : player.playList(songs))} scaleTo={0.9}
          style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={playingHere && player.playing ? 'pause' : 'play'} size={26} color={colors.accentText} />
        </Press>
      </View> : null}

      {songs.length ? <T weight="bold" size={21} style={{ paddingHorizontal: 16, marginTop: 16, marginBottom: 8 }}>{t('popular')}</T> : null}
      {popular.slice(0, shown).map((track, i) => <TrackRow key={track.id} track={track} list={popular} number={i + 1} onMenu={menu.open} />)}
      {popular.length > 5 ? (
        <Press onPress={() => setShown(shown >= popular.length ? 5 : shown + 20)} scaleTo={0.95} style={{ alignSelf: 'flex-start', marginStart: 16, marginTop: 8, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: colors.faint }}>
          <T weight="bold" size={13}>{shown >= popular.length ? t('showLess') : t('seeMore')}</T>
        </Press>
      ) : null}

      {releases.length ? (
        <Shelf title={t('releases')}>
          {releases.slice(0, 30).map((item) => (
            <Press key={item.id} onPress={() => player.playList(releases, item.id)} scaleTo={0.95} style={{ width: 150, gap: 6 }}>
              <Cover uri={item.cover} ratio={item.coverRatio} size={150} radius={4} />
              <T weight="bold" size={14} numberOfLines={1}>{item.title}</T>
              <T muted size={13} numberOfLines={1}>{[item.createdAt ? new Date(item.createdAt).getFullYear() : '', t('single')].filter(Boolean).join(' • ')}</T>
            </Press>
          ))}
        </Shelf>
      ) : null}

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
