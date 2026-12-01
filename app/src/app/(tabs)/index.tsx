// Home: greeting, the newest release, then shelves of frequencies, songs, history and exclusives.
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { View } from 'react-native';
import { Page } from '../../components/Page';
import { Shelf } from '../../components/Shelf';
import { Cover, Glass, Icon, Press, T, useRow } from '../../components/ui';
import { useCatalog } from '../../lib/catalog';
import { usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';

export default function Home() {
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const row = useRow();
  const hour = new Date().getHours();
  const newest = [...catalog.tracks].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const recent = player.history.map((id) => catalog.byId(id)).filter((item): item is NonNullable<typeof item> => Boolean(item && item.kind !== 'video')).slice(0, 10);
  const frequencies = catalog.tracks.filter((item) => item.kind === 'frequency');
  const songs = catalog.tracks.filter((item) => item.kind === 'audio');

  return (
    <Page>
      <View style={[row, { justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 4 }]}>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={26}>{t(hour < 12 ? 'greetingMorning' : 'greetingEvening')}</T>
          <T muted size={14}>{t('tagline')}</T>
        </View>
        <Press onPress={() => router.push('/account')} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.raised }}>
          <Image source={{ uri: catalog.artist.avatar }} style={{ width: 40, height: 40 }} />
        </Press>
      </View>

      {catalog.error && !catalog.tracks.length ? (
        <T muted style={{ padding: 24, textAlign: 'center' }}>{t('offline')}</T>
      ) : null}

      {newest && (
        <Press onPress={() => player.playList(catalog.tracks, newest.id)} scaleTo={0.97} style={{ marginHorizontal: 16, marginTop: 18 }}>
          <View style={{ borderRadius: 22, overflow: 'hidden', height: 240, backgroundColor: colors.raised }}>
            {newest.cover ? <Image source={{ uri: newest.cover }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" blurRadius={28} /> : null}
            <LinearGradient colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.75)']} style={{ position: 'absolute', width: '100%', height: '100%' }} />
            <View style={[row, { flex: 1, padding: 18, gap: 16, alignItems: 'flex-end' }]}>
              <Cover uri={newest.cover} size={124} radius={10} />
              <View style={{ flex: 1, gap: 4 }}>
                <T size={13} style={{ color: 'rgba(255,255,255,0.75)' }}>{t('latest')}</T>
                <T weight="bold" size={22} numberOfLines={2} style={{ color: '#fff' }}>{newest.title}</T>
                <T size={13} style={{ color: 'rgba(255,255,255,0.75)' }}>LuKa</T>
              </View>
              <Glass radius={26} style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={player.current?.id === newest.id && player.playing ? 'pause' : 'play'} size={24} color="#fff" />
              </Glass>
            </View>
          </View>
        </Press>
      )}

      <Shelf title={t('keepListening')} items={recent} size={120} />
      <Shelf title={t('frequencies')} items={frequencies} />
      <Shelf title={t('songs')} items={songs} />
      <Shelf title={t('exclusives')} items={catalog.videos} size={200} onOpen={(item) => router.push({ pathname: '/exclusives', params: { id: String(item.id) } })} />

      <Press onPress={() => router.push('/artist')} scaleTo={0.98} style={[row, { gap: 14, margin: 16, marginTop: 30, padding: 14, borderRadius: 18, backgroundColor: colors.raised }]}>
        <Image source={{ uri: catalog.artist.avatar }} style={{ width: 56, height: 56, borderRadius: 28 }} />
        <View style={{ flex: 1 }}>
          <T weight="bold" size={17}>{catalog.artist.name}</T>
          <T muted size={13}>{t('allTracks')}</T>
        </View>
        <Icon name="chevron-forward" size={20} color={colors.muted} flip />
      </Press>
      <T faint size={12} style={{ textAlign: 'center', marginTop: 8 }}>{t('madeBy')}</T>
    </Page>
  );
}
