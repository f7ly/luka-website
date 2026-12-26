// A playlist a listener shows on their profile, open to everyone (like Spotify): its picture, name,
// who made it (tap for their profile), play and shuffle, then the songs.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { listTop } from '../../components/ListHeader';
import { Page, useGrowing } from '../../components/Page';
import { PlaylistArt } from '../../components/PlaylistArt';
import { TrackRow } from '../../components/TrackRow';
import { useTrackMenu } from '../../components/TrackMenu';
import { Avatar, Press, T, useRow, VerifiedBadge } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { api } from '../../lib/api';
import { useCatalog, type Track } from '../../lib/catalog';
import { useSettings } from '../../lib/settings';

type Owner = { id: number; name: string; username: string; avatar: string; verified: boolean };
type List = { id: number; name: string; owner: Owner; items: number[] };

export default function PublicPlaylist() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const menu = useTrackMenu();
  const row = useRow();
  const [list, setList] = useState<List | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api<{ playlist: List }>(`/api/app/playlists/public/${Number(id)}`, { token: account.token })
      .then((data) => setList(data.playlist)).catch(() => setFailed(true));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const songs = (list?.items || []).map((x) => catalog.byId(x)).filter((x): x is Track => Boolean(x));
  const grow = useGrowing(songs.length);
  const openOwner = () => { if (!list) return; if (list.owner.id === account.listener?.id) router.push('/profile'); else router.push({ pathname: '/person', params: { id: String(list.owner.id) } }); };

  return (
    <Page inTabs={false} onNearEnd={grow.more} wave={listTop({
      title: list?.name || '', list: songs, art: list?.items.length ? <PlaylistArt items={list.items} size={128} radius={28} /> : null,
      subtitle: list ? (
        <View style={{ gap: 6 }}>
          <Press onPress={openOwner} scaleTo={0.97} style={[row, { gap: 7, alignItems: 'center', alignSelf: rtl ? 'flex-end' : 'flex-start' }]}>
            <Avatar name={list.owner.name} uri={list.owner.avatar} size={24} />
            <T weight="semi" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{list.owner.name}</T>
            {list.owner.verified ? <VerifiedBadge of={list.owner} tone={list.owner.verified} size={13} /> : null}
          </Press>
          <T muted size={15}>{t('songsCount', { n: songs.length })}</T>
        </View>
      ) : null,
    })}>
      <View style={{ height: 15 }} />
      {!list && !failed ? <ActivityIndicator color={colors.muted} style={{ marginTop: 20 }} /> : null}
      {failed ? <T muted style={{ textAlign: 'center', marginTop: 20 }}>{t('somethingWrong')}</T> : null}
      {songs.slice(0, grow.shown).map((track) => <TrackRow key={track.id} track={track} list={songs} onMenu={menu.open} />)}
    </Page>
  );
}
