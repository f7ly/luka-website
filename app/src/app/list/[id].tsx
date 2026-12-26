// A playlist a listener shows on their profile, open to everyone (like Spotify): its picture, name,
// who made it (tap for their profile), play and shuffle, then the songs.
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../../lib/goBack';
import { PlaylistArt } from '../../components/PlaylistArt';
import { TrackRow } from '../../components/TrackRow';
import { useTrackMenu } from '../../components/TrackMenu';
import { Avatar, GlassIcon, Icon, Press, T, useRow, VerifiedBadge } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { api } from '../../lib/api';
import { useCatalog, type Track } from '../../lib/catalog';
import { usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';
import { ground } from '../../lib/themes';

type Owner = { id: number; name: string; username: string; avatar: string; verified: boolean };
type List = { id: number; name: string; owner: Owner; items: number[] };

export default function PublicPlaylist() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [list, setList] = useState<List | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api<{ playlist: List }>(`/api/app/playlists/public/${Number(id)}`, { token: account.token })
      .then((data) => setList(data.playlist)).catch(() => setFailed(true));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const songs = (list?.items || []).map((x) => catalog.byId(x)).filter((x): x is Track => Boolean(x));
  const openOwner = () => { if (!list) return; if (list.owner.id === account.listener?.id) router.push('/profile'); else router.push({ pathname: '/person', params: { id: String(list.owner.id) } }); };

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}>
        <LinearGradient colors={[ground(colors, '#3d3f46', '#d6d7dc'), colors.bg]} style={{ paddingTop: insets.top + 60, paddingHorizontal: 16, paddingBottom: 14, alignItems: 'center' }}>
          {list ? <PlaylistArt items={list.items} size={230} /> : <View style={{ width: 230, height: 230 }} />}
        </LinearGradient>
        {!list && !failed ? <ActivityIndicator color={colors.muted} style={{ marginTop: 20 }} /> : null}
        {failed ? <T muted style={{ textAlign: 'center', marginTop: 20 }}>{t('somethingWrong')}</T> : null}
        {list ? (
          <View style={{ paddingHorizontal: 16, gap: 10 }}>
            <T weight="bold" size={26} numberOfLines={2}>{list.name}</T>
            <Press onPress={openOwner} scaleTo={0.97} style={[row, { gap: 8, alignSelf: 'flex-start' }]}>
              <Avatar name={list.owner.name} uri={list.owner.avatar} size={24} />
              <T weight="bold" size={14}>{list.owner.name}</T>
              {list.owner.verified ? <VerifiedBadge of={list.owner} tone={list.owner.verified} size={13} /> : null}
            </Press>
            <T muted size={13}>{t('songsCount', { n: songs.length })}</T>
            <View style={[row, { justifyContent: 'flex-end', gap: 18, alignItems: 'center' }]}>
              <Press haptic onPress={() => songs.length && player.playList(songs, undefined, { shuffle: true })} hitSlop={8}><Icon name="shuffle" size={26} color={colors.muted} /></Press>
              <Press haptic onPress={() => songs.length && player.playList(songs, undefined, { shuffle: false })} scaleTo={0.9}
                style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="play" size={26} color={colors.accentText} />
              </Press>
            </View>
          </View>
        ) : null}
        <View style={{ marginTop: 8 }}>
          {songs.map((track) => <TrackRow key={track.id} track={track} list={songs} onMenu={menu.open} />)}
        </View>
      </ScrollView>
      <View style={{ position: 'absolute', top: insets.top + 8, ...(rtl ? { right: 14 } : { left: 14 }) }}><GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} /></View>
    </View>
  );
}
