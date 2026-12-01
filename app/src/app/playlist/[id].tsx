// A listener playlist, or "Liked songs" when the id is "liked".
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { ActionSheetIOS, Alert, Platform, View } from 'react-native';
import { ListHeader } from '../../components/ListHeader';
import { Page } from '../../components/Page';
import { askName, useTrackMenu } from '../../components/TrackMenu';
import { TrackRow } from '../../components/TrackRow';
import { Icon, Press, T } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { useCatalog, type Track } from '../../lib/catalog';
import { useSettings } from '../../lib/settings';

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const menu = useTrackMenu();
  const liked = id === 'liked';
  const playlist = liked ? null : account.playlists.find((list) => String(list.id) === id);
  const ids = liked ? account.likes : playlist?.items ?? [];
  const list = ids.map((x) => catalog.byId(x)).filter((item): item is Track => Boolean(item));

  const manage = () => {
    if (!playlist) return;
    const options = [t('rename'), t('delete'), t('cancel')];
    const pick = (i: number) => {
      if (i === 0) askName(t('rename'), playlist.name, (name) => account.renamePlaylist(playlist.id, name), t);
      if (i === 1) Alert.alert(t('delete'), playlist.name, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: async () => { await account.deletePlaylist(playlist.id); router.back(); } }]);
    };
    if (Platform.OS === 'ios') ActionSheetIOS.showActionSheetWithOptions({ options, destructiveButtonIndex: 1, cancelButtonIndex: 2 }, pick);
    else Alert.alert(playlist.name, undefined, [{ text: options[0], onPress: () => pick(0) }, { text: options[1], onPress: () => pick(1) }]);
  };

  return (
    <Page inTabs={false} top={false}>
      <ListHeader
        title={liked ? t('liked') : playlist?.name ?? ''}
        subtitle={t('tracks', { n: list.length })}
        cover={list[0]?.cover}
        list={list}
        art={liked ? (
          <LinearGradient colors={['#4a4d55', '#0d0e10']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 220, height: 220, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="heart" size={80} color="#fff" />
          </LinearGradient>
        ) : undefined}
        actions={playlist ? <Press onPress={manage} hitSlop={10}><Icon name="ellipsis-horizontal" size={24} color={colors.muted} /></Press> : null}
      />
      {list.length ? list.map((track) => <TrackRow key={track.id} track={track} list={list} onMenu={(item) => menu.open(item, { playlistId: playlist?.id })} />)
        : <View style={{ padding: 24 }}><T muted style={{ textAlign: 'center' }}>{t('emptyLibrary')}</T></View>}
    </Page>
  );
}
