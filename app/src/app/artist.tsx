// The artist page: big picture with the name, play button, popular songs, bio and accounts.
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { Glass, Icon, Press, T, useRow } from '../components/ui';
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
  const picture = catalog.artist.cover || catalog.artist.avatar;
  const playingHere = player.current && catalog.tracks.some((item) => item.id === player.current?.id);

  return (
    <Page inTabs={false} top={false}>
      <View style={{ height: 360, justifyContent: 'flex-end', padding: 16 }}>
        {picture ? <Image source={{ uri: picture }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" /> : null}
        <LinearGradient colors={['rgba(0,0,0,0.25)', 'rgba(0,0,0,0)', colors.bg]} locations={[0, 0.45, 1]} style={{ position: 'absolute', width: '100%', height: '100%' }} />
        <Press onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + 8, left: 14 }} hitSlop={10}>
          <Glass radius={19} style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" size={22} color="#fff" /></Glass>
        </Press>
        <T weight="bold" size={52} style={{ color: '#fff' }}>{catalog.artist.name}</T>
      </View>

      <View style={[row, { justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 6 }]}>
        <T muted size={14}>{t('tracks', { n: catalog.tracks.length })}</T>
        <Press onPress={() => (playingHere ? player.toggle() : player.playList(catalog.tracks))} scaleTo={0.9}
          style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={playingHere && player.playing ? 'pause' : 'play'} size={26} color={colors.accentText} />
        </Press>
      </View>

      <T weight="bold" size={21} style={{ paddingHorizontal: 16, marginTop: 16, marginBottom: 8 }}>{t('popular')}</T>
      {catalog.tracks.map((track, i) => <TrackRow key={track.id} track={track} list={catalog.tracks} number={i + 1} onMenu={menu.open} />)}

      {catalog.artist.bio ? (
        <View style={{ margin: 16, marginTop: 28, padding: 18, borderRadius: 18, backgroundColor: colors.raised, gap: 8 }}>
          <T weight="bold" size={18}>{t('about')}</T>
          <T muted size={15} style={{ lineHeight: 23 }}>{catalog.artist.bio}</T>
        </View>
      ) : null}

      {catalog.artist.links.length ? (
        <View style={{ paddingHorizontal: 16, marginTop: 10, gap: 4 }}>
          <T weight="bold" size={18} style={{ marginBottom: 6 }}>{t('follow')}</T>
          {[...catalog.artist.links, { label: t('website'), url: 'https://lukahere.com' }].map((link) => (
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
