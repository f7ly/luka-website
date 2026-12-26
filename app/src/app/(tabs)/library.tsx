// Library: your lists, albums, artists, stations and downloads, each behind its own word. What you heard stays under your lists.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { View } from 'react-native';
import { ListButtons } from '../../components/ListHeader';
import { Big, FaceTile, IconTile, PartTitle, PlaceRow, Round, SIDE, SmallTitle, Tabs } from '../../components/MusicParts';
import { Page, useGrowing } from '../../components/Page';
import { PlaylistArt } from '../../components/PlaylistArt';
import { Shelf } from '../../components/Shelf';
import { SideMenu } from '../../components/SideMenu';
import { Card } from '../../components/Card';
import { TrackRow } from '../../components/TrackRow';
import { useTrackMenu } from '../../components/TrackMenu';
import { Avatar, Icon, Press, RowPlace, T, useRow, VerifiedBadge, WholeCover } from '../../components/ui';
import { MenuSheet, type MenuItem } from '../../components/WaveSheets';
import { placeOf } from '../../lib/coverSize';
import { useAccount } from '../../lib/account';
import { api, peek } from '../../lib/api';
import { toTrack, useCatalog, type Artist, type Track } from '../../lib/catalog';
import { useLists } from '../../lib/extras';
import { usePlayer } from '../../lib/player';
import { usePlaylistMenu } from '../../lib/playlistMenu';
import { useSettings } from '../../lib/settings';
import { downloadsVersion, isDownloaded, subscribeDownloads } from '../../lib/songCache';
import { useStations } from '../../lib/stations';
import { startUpload } from '../../lib/upload';

type Tab = 'playlists' | 'albums' | 'artists' | 'stations' | 'downloads';
type Mixed = { person: { id: number; name: string; avatar: string }; state: 'on' | 'asked' | 'asks' };

/** Asked for each time the library is seen; what was known shows at once. */
function useKept<X>(path: string, empty: X): X {
  const { token } = useAccount(); const [data, setData] = useState<X>(() => (token ? peek<X>(path, token) : null) || empty);
  useFocusEffect(useCallback(() => {
    if (!token) { setData(empty); return; }
    setData((d) => peek<X>(path, token) || d);
    let live = true; api<X>(path, { token }).then((r) => { if (live) setData(r); }).catch(() => {});
    return () => { live = false; };
  }, [path, token])); // eslint-disable-line react-hooks/exhaustive-deps
  return data;
}
const NO_SONGS: { tracks: any[] } = { tracks: [] }; const NO_MIXES: { blends: Mixed[] } = { blends: [] };

export default function Library() {
  const { t, rtl } = useSettings();
  const account = useAccount(); const catalog = useCatalog(); const player = usePlayer(); const menu = useTrackMenu(); const lists = useLists(); const row = useRow();
  useSyncExternalStore(subscribeDownloads, downloadsVersion, downloadsVersion);
  const signedIn = Boolean(account.listener); const need = (go: () => void) => () => (signedIn ? go() : router.push('/account'));
  const [tab, setTab] = useState<Tab>('playlists'); const [side, setSide] = useState(false); const [adding, setAdding] = useState(false);
  // The menu of one row.
  const [about, setAbout] = useState<{ title: string; items: MenuItem[] } | null>(null); const [open, setOpen] = useState(false);
  const more = (title: string, items: MenuItem[]) => { setAbout({ title, items }); setOpen(true); };
  const playlistMenu = usePlaylistMenu(); const { all: stations } = useStations();
  const uploads = useKept('/api/app/s/uploads', NO_SONGS).tracks; const blends = useKept('/api/app/x/blends', NO_MIXES).blends || [];
  const marks = downloadsVersion();

  const pick = (ids: number[]) => ids.map((x) => catalog.byId(x)).filter((x): x is Track => Boolean(x));
  const liked = useMemo(() => pick(account.likes), [account.likes, catalog.tracks]); // eslint-disable-line react-hooks/exhaustive-deps
  const downloads = useMemo(() => (tab === 'downloads' ? catalog.tracks.filter((x) => isDownloaded(x.audioUrl)) : []), [tab, catalog.tracks, marks]); // eslint-disable-line react-hooks/exhaustive-deps
  const songs = tab === 'albums' ? liked.filter((x) => x.fromRelease) : tab === 'downloads' ? downloads : [];
  const followed = useMemo(() => catalog.artists.filter((a) => account.follows.includes(a.id)), [catalog.artists, account.follows]);
  const people = tab === 'artists' ? followed : tab === 'stations' ? stations : [];
  const grow = useGrowing(Math.max(songs.length, people.length));
  const recent = player.recents.slice(0, 12).map((r) => (r.type === 'track' ? { track: catalog.byId(r.id) } : { artist: catalog.artists.find((a) => a.id === r.id) }) as { track?: Track; artist?: Artist }).filter((r) => r.track || r.artist);
  const history = player.history.map((id) => catalog.byId(id)).filter((x): x is Track => Boolean(x)).slice(0, 4);

  const listMenu = (songsOf: () => Track[]): MenuItem[] => [
    { icon: 'play', label: t('play'), onPress: () => { const l = songsOf(); if (l.length) player.playList(l, undefined, { shuffle: false }); } },
    { icon: 'shuffle', label: t('shuffle'), onPress: () => { const l = songsOf(); if (l.length) player.playList(l, undefined, { shuffle: true }); } },
  ];
  const count = (n: number) => t('songsCount', { n }); const later = pick(lists.later); const mine = uploads.map((x) => toTrack(x)) as Track[];
  const shelf = (kind: string) => () => router.push({ pathname: '/shelf', params: { kind } });
  const place = (key: string, art: ReactNode, title: string, under: string, go: () => void, items: MenuItem[] | null) => <PlaceRow key={key} art={<RowPlace>{art}</RowPlace>} title={title} under={under || undefined} onPress={go} onMore={items?.length ? () => more(title, items) : undefined} />;
  const together = blends.filter((x) => x.state === 'on'); const asks = blends.filter((x) => x.state === 'asks').length;
  const comma = rtl ? '، ' : ', ';

  const me = account.listener ? (account.asArtist && account.listener.artist ? { name: account.listener.artist.name, uri: account.listener.artist.avatar || undefined } : { name: account.listener.name, uri: account.listener.avatar || undefined }) : { name: '?', uri: undefined };
  const face = (size: number) => <Press onPress={need(() => setSide(true))} hitSlop={8} scaleTo={0.88} accessibilityLabel={me.name} style={{ width: size, height: size }}><Avatar name={me.name} uri={me.uri} size={size} /></Press>;
  const add = (size: number) => <Press onPress={need(() => setAdding(true))} hitSlop={12} scaleTo={0.85} accessibilityLabel={t('create')}><Icon name="add" size={size} /></Press>;

  return (
    <Page onNearEnd={grow.more} wave={{ crest: 200, side: face(34), title: <SmallTitle>{t('library')}</SmallTitle>, end: add(28), top: (
      <View style={{ paddingBottom: 11 }}>
        <View style={[row, { paddingHorizontal: SIDE, height: 38, alignItems: 'center', justifyContent: 'space-between' }]}>{face(38)}{add(34)}</View>
        <View style={{ paddingHorizontal: SIDE, marginTop: 20, marginBottom: 19 }}><Big most={46}>{t('library')}</Big></View>
        <Tabs on={tab} onPick={(k) => setTab(k)} items={[['playlists', t('playlists')], ['albums', t('albums')], ['artists', t('artistsChip')], ['stations', t('stations')], ['downloads', t('downloads')]]} />
      </View>
    ) }}>
      <View style={{ height: 18 }} />
      {tab === 'playlists' ? (
        <>
          {place('liked', <IconTile full icon="w-t-heart-on" size={58} radius={14} />, t('liked'), count(liked.length), need(() => router.push({ pathname: '/playlist/[id]', params: { id: 'liked' } })), listMenu(() => liked))}
          {place('later', <IconTile icon="w-t-recent" size={58} radius={14} />, t('listenLater'), count(later.length), need(shelf('later')), listMenu(() => later))}
          {place('uploads', mine[0]?.cover ? <WholeCover track={mine[0]} room={placeOf(58)} radius={14} /> : <IconTile icon="w-t-upload" size={58} radius={14} />, t('yourUploads'), count(mine.length), need(() => router.push('/uploads')), [...(mine.length ? listMenu(() => mine) : []), { icon: 'cloud-upload-outline', label: t('uploadSong'), onPress: () => startUpload(account as any, t) }])}
          {account.playlists.map((p) => place('p' + p.id, <PlaylistArt items={p.items} />, p.name, count(p.items.length), () => router.push({ pathname: '/playlist/[id]', params: { id: String(p.id) } }), [...listMenu(() => pick(p.items)), ...playlistMenu(p)]))}
          {place('blends', together[0] ? <Avatar name={together[0].person.name} uri={together[0].person.avatar || undefined} size={58} /> : <IconTile icon="w-t-people" size={58} radius={14} />, t('blendsTitle'), asks ? t('blendAsksShort') : together.length ? t('withPeople', { names: together.slice(0, 3).map((x) => x.person.name).join(comma) }) : '', () => router.push('/blends' as any), null)}
          {place('insights', <IconTile icon="w-t-bars" size={58} radius={14} />, t('yourInsights'), '', need(() => router.push('/insights')), null)}
          {place('listening', <IconTile icon="headset-outline" size={58} radius={14} />, t('yourListening'), '', () => router.push('/listening' as any), null)}
          {!signedIn ? (
            <View style={{ paddingHorizontal: SIDE, marginTop: 14, gap: 12 }}>
              <T muted size={15}>{t('signInToSave')}</T><SignIn label={t('signIn')} />
            </View>
          ) : null}
          {recent.length ? (
            <View style={{ marginTop: 22 }}>
              <Shelf title={t('recentlyPlayed')} gap={13}>
                {recent.map((r) => (r.track ? <Card key={'t' + r.track.id} track={r.track} onPress={() => player.playList([r.track!], r.track!.id)} />
                  : <Round key={'a' + r.artist!.id} size={150} name={r.artist!.name} uri={r.artist!.avatar || r.artist!.cover} onPress={() => router.push({ pathname: '/artist', params: { id: String(r.artist!.id) } })} />))}
              </Shelf>
            </View>
          ) : null}
          {history.length ? (
            <View style={{ marginTop: recent.length ? 0 : 22 }}>
              <PartTitle title={t('history')} onAll={need(shelf('history'))} />
              <View style={{ height: 6 }} />
              {history.map((x) => <TrackRow key={x.id} track={x} list={history} onMenu={menu.open} />)}
            </View>
          ) : null}
        </>
      ) : null}

      {tab === 'albums' || tab === 'downloads' ? (
        songs.length ? <><ListButtons inset list={songs} />{songs.slice(0, grow.shown).map((x) => <TrackRow key={x.id} track={x} list={songs} onMenu={menu.open} />)}</> : <Nothing />
      ) : null}
      {tab === 'artists' ? (
        <>
          {signedIn ? <View style={{ marginTop: 4, marginBottom: 6 }}><PartTitle title={t('followingTitle')} onAll={() => router.push('/following')} /></View> : null}
          {followed.slice(0, grow.shown).map((a) => <PlaceRow key={a.id} art={<FaceTile name={a.name} uri={a.avatar || a.cover} />} title={a.name} under={t('artistLabel')} end={a.verified || a.owner ? <VerifiedBadge page={a} tone={a.verified} size={15} owner={a.owner} /> : null} onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} />)}
          {!followed.length ? <Nothing words={t('noFollowsYet')} /> : null}
        </>
      ) : null}
      {tab === 'stations' ? stations.slice(0, grow.shown).map((a) => <PlaceRow key={a.id} art={<FaceTile name={a.name} uri={a.avatar || a.cover} />} title={t('radioTitle', { name: a.name.split('|')[0].trim() })} under={a.name} onPress={() => router.push({ pathname: '/radio', params: { artist: String(a.id) } })} />) : null}

      <SideMenu open={side} onClose={() => setSide(false)} />
      <MenuSheet open={adding} onClose={() => setAdding(false)} items={[
        { icon: 'add', label: t('newPlaylist'), onPress: () => router.push('/new-playlist') },
        { icon: 'cloud-upload-outline', label: t('uploadSong'), onPress: () => startUpload(account as any, t) },
        { icon: 'download-outline', label: t('import'), onPress: () => router.push({ pathname: '/playlists', params: { import: '1' } }) },
      ]} />
      <MenuSheet open={open} onClose={() => setOpen(false)} title={about?.title} items={about?.items || []} />
    </Page>
  );
}

function Nothing({ words }: { words?: string }) { const { t } = useSettings(); return <T muted size={15} style={{ textAlign: 'center', padding: 40 }}>{words || t('nothingYet')}</T>; }
function SignIn({ label }: { label: string }) {
  const { colors, rtl } = useSettings();
  return <Press onPress={() => router.push('/account')} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', paddingHorizontal: 22, height: 44, borderRadius: 22, justifyContent: 'center', backgroundColor: colors.solid }}><T weight="bold" size={15} style={{ color: colors.solidText }}>{label}</T></Press>;
}
