// The music's first page: today's song above the waves, then what you were playing, radio, your artists, the Top 50 on its own band,
// your mixes, what's new, and the rest.
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Card } from '../../components/Card';
import { Moods, OfflineRow, useDaySong } from '../../components/HomeExtras';
import { HomeRows } from '../../components/HomeRows';
import { Big, MixTile, PartTitle, Round, SIDE, SmallTitle, SongRow } from '../../components/MusicParts';
import { PlayButton } from '../../components/Moving';
import { Page } from '../../components/Page';
import { Shelf } from '../../components/Shelf';
import { SideMenu } from '../../components/SideMenu';
import { PostCard, type Post } from '../../components/Social';
import { useTrackMenu } from '../../components/TrackMenu';
import { SUNG_TALL, SungName } from '../../components/SungName';
import { Avatar, Press, T, tight, useRow, WholeCover } from '../../components/ui';
import { Band } from '../../components/Wave';
import { useAccount } from '../../lib/account';
import { api, peek } from '../../lib/api';
import { useCatalog, type SectionId, type Track } from '../../lib/catalog';
import { forYou, type Mix } from '../../lib/forYou';
import { useFresh } from '../../lib/fresh';
import { part } from '../../lib/motion';
import { cardWidth, useCoverSize } from '../../lib/coverSize';
import { usePlayer, warmTrack } from '../../lib/player';
import { useSettings } from '../../lib/settings';
import { songName } from '../../lib/songName';
import { fameOf } from '../../lib/taste';

function todaysMix(list: Track[]) {
  const day = Math.floor(Date.now() / 86400000);
  const at = (x: Track) => ((x.id * 9301 + day * 49297) % 233280) / 233280 - fameOf(x) * 0.5;
  return [...list].sort((a, b) => at(a) - at(b)).slice(0, 10);
}

/** Above the waves: today's song. Before it's known its place is kept, so the page doesn't move when it comes. */
function DaySong() {
  const { t, colors, rtl, lang } = useSettings(); const row = useRow(); const player = usePlayer(); const catalog = useCatalog(); const { width } = useWindowDimensions();
  const { day } = useDaySong(); const wide = width - SIDE * 2 - 9;
  // A wide picture is wider and lower, so the name keeps its room.
  const room = { width: Math.min(188, wide * 0.53), height: 128 }; const across = useCoverSize({ cover: day?.cover, coverRatio: day?.coverRatio }, room).width;
  const { bigger } = useSettings(); const high = (20 + SUNG_TALL + 24) * bigger + 4;
  if (!day) return <View style={{ minHeight: high, justifyContent: 'center' }}>{!catalog.tracks.length && !catalog.loading ? <Big>{t('musicTitle')}</Big> : null}</View>;
  const on = player.current?.id === day.id; const play = () => (on ? player.toggle() : player.playList([day], day.id));
  return (
    <View style={[row, { [rtl ? 'paddingLeft' : 'paddingRight']: 9, gap: 16, minHeight: high, alignItems: 'center' }]}>
      <Press onPress={play} scaleTo={0.98} style={{ flex: 1 }}>
        <T weight="semi" muted size={14} style={{ lineHeight: 20 }}>{t('songOfDay')}</T>
        <SungName name={songName(day.title, catalog.artistOf(day).name, lang)} trackId={day.id} on={on} room={wide - across - 16} />
        <T muted size={15} numberOfLines={1} style={{ marginTop: 4, lineHeight: 24 }}>{catalog.artistOf(day).name}</T>
      </Press>
      <View>
        <Press song onPress={play}><WholeCover track={day} room={room} radius={24} /></Press>
        <PlayButton playing={on && player.playing} size={21} color={colors.solidText} onPress={play} hitSlop={6} style={{ position: 'absolute', [rtl ? 'left' : 'right']: -9, bottom: -9, width: 54, height: 54, borderRadius: 27, borderWidth: 4, borderColor: colors.bg, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }} />
      </View>
    </View>
  );
}

export default function Home() {
  const { t } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const player = usePlayer();
  const songMenu = useTrackMenu();
  const [menu, setMenu] = useState(false);
  const { width } = useWindowDimensions();
  const config = catalog.config;

  const recent = player.history.map((id) => catalog.byId(id)).filter((item): item is Track => Boolean(item && item.kind !== 'video'));
  // Worked out once per change of the catalog, not on every redraw.
  const today = useMemo(() => todaysMix(catalog.tracks), [catalog.tracks]);
  const songs = useMemo(() => catalog.tracks.filter((x) => x.kind === 'audio').slice(0, 20), [catalog.tracks]);
  const newest = useMemo(() => [...catalog.tracks].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30), [catalog.tracks]);
  const frequencies = useMemo(() => catalog.tracks.filter((x) => x.kind === 'frequency').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20), [catalog.tracks]);
  const play = (list: Track[], id: number) => player.playList(list, id);

  // Posts from the artists you follow, and the Top 50 (most played this week in the app).
  const [posts, setPosts] = useState<Post[]>(peek<{ posts: Post[] }>('/api/app/posts/feed', account.token)?.posts || []);
  const [top, setTop] = useState<{ id: number; listeners: number }[]>(peek<any>('/api/app/charts/top')?.tracks || []);
  useEffect(() => {
    api<{ tracks: { id: number; listeners: number }[] }>('/api/app/charts/top').then((r) => setTop(r.tracks || [])).catch(() => {});
  }, []);
  useEffect(() => {
    if (!account.token) { setPosts([]); return; }
    api<{ posts: Post[] }>('/api/app/posts/feed', { token: account.token }).then((r) => setPosts(r.posts || [])).catch(() => {});
  }, [account.token, account.follows.length]);
  useFresh(() => {
    api<{ tracks: { id: number; listeners: number }[] }>('/api/app/charts/top').then((r) => setTop(r.tracks || [])).catch(() => {});
    if (account.token) api<{ posts: Post[] }>('/api/app/posts/feed', { token: account.token }).then((r) => setPosts(r.posts || [])).catch(() => {});
  }, { every: 60, mine: false });
  // Mixes made for this account from what it plays (learned with the account, on any phone).
  const [mixes, setMixes] = useState<Mix[]>(peek<any>('/api/app/for-you', account.token)?.mixes || []);
  useEffect(() => { forYou(account.token).then((r) => { if (r.mixes?.length) setMixes(r.mixes); }); }, [account.token]);
  // Radio: the artists you follow first, then the most followed. Your artists: the same order, all of them.
  const withSongs = useMemo(() => { const has = new Set(catalog.tracks.map((x) => x.artistId)); return catalog.artists.filter((a) => has.has(a.id) && (a.avatar || a.cover)); }, [catalog.artists, catalog.tracks]);
  const stations = useMemo(() => { const mine = withSongs.filter((a) => account.follows.includes(a.id)).slice(0, 10); return [...mine, ...withSongs.filter((a) => !mine.includes(a)).sort((a, b) => (b.subscribers || 0) - (a.subscribers || 0)).slice(0, 10)]; }, [withSongs, account.follows]);
  const artists = useMemo(() => [...catalog.artists.filter((a) => account.follows.includes(a.id)), ...catalog.artists.filter((a) => !account.follows.includes(a.id))], [catalog.artists, account.follows]);
  const topTracks = useMemo(() => top.map((x) => catalog.byId(x.id)).filter((x): x is Track => Boolean(x)).slice(0, 50), [top, catalog.tracks]);
  // The songs most likely to be tapped get ready in the background (the nearest edge keeps them).
  useEffect(() => { const id = setTimeout(() => { topTracks.slice(0, 6).forEach(warmTrack); player.history.slice(0, 6).map((x) => catalog.byId(x)).forEach(warmTrack); }, 1500); return () => clearTimeout(id); }, [topTracks]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = (kind: string) => () => router.push({ pathname: '/collection', params: { kind } });
  const on = (id: SectionId) => config.sections.some((s) => s.id === id && s.on);
  const row = (key: string, title: string, list: Track[], onAll?: () => void) => (list.length ? <Shelf key={key} title={title} onShowAll={onAll}>{list.map((item) => <Card key={item.id} track={item} onPress={() => play(list, item.id)} />)}</Shelf> : null);
  // What the owner turned on, in the owner's order, after the page's own parts.
  const section = (id: SectionId) => {
    switch (id) {
      case 'today': return row(id, t('today'), today);
      case 'frequency': return row(id, t('frequencies'), frequencies, all('frequency'));
      case 'audio': return row(id, t('songs'), songs, all('audio'));
      case 'exclusives': return catalog.videos.length ? (
        <Shelf key={id} title={t('exclusives')} onShowAll={() => router.push('/exclusives')}>
          {catalog.videos.slice(0, 20).map((item) => (
            <Press key={item.id} onPress={() => router.push({ pathname: '/exclusives', params: { id: String(item.id) } })} scaleTo={0.95} style={{ width: cardWidth(item) }}>
              <WholeCover track={item} room={{ width: 300, height: 150 }} radius={22} />
              <T weight="semi" size={16} numberOfLines={1} style={{ marginTop: 10, letterSpacing: tight(item.title, -0.4) }}>{item.title}</T>
            </Press>
          ))}
        </Shelf>
      ) : null;
      default: return null;
    }
  };

  const me = account.listener ? (account.asArtist && account.listener.artist ? { name: account.listener.artist.name, uri: account.listener.artist.avatar || undefined } : { name: account.listener.name, uri: account.listener.avatar || undefined }) : { name: catalog.artist.name, uri: catalog.artist.avatar };
  const face = (size: number) => <Press onPress={() => (account.listener ? setMenu(true) : router.push('/account'))} hitSlop={8} scaleTo={0.88} accessibilityLabel={me.name} style={{ width: size, height: size }}><Avatar name={me.name} uri={me.uri} size={size} /></Press>;
  const line = useRow();
  const topThree = topTracks.slice(0, 3);

  return (
    <Page wave={{ side: face(34), title: <SmallTitle>{t('musicTitle')}</SmallTitle>, top: (
      <View style={{ paddingHorizontal: SIDE, paddingBottom: 2 }}>
        <View style={line}>{face(38)}</View>
        <View style={{ height: 22 }} />
        <DaySong />
      </View>
    ) }}>
      <View style={{ height: 21 }} />
      <OfflineRow />
      {config.notice ? <View style={{ marginHorizontal: SIDE, marginBottom: 20 }}><T weight="medium" size={14}>{config.notice}</T></View> : null}
      {catalog.error && !catalog.tracks.length ? <T muted style={{ padding: 24, textAlign: 'center' }}>{t('offline')}</T> : null}

      {on('recent') ? row('recent', t('keepOn'), recent.slice(0, 15), all('recent')) : null}
      {stations.length ? (
        <Shelf title={t('radio')} gap={14} onShowAll={() => router.push({ pathname: '/all', params: { kind: 'stations' } })}>
          {stations.map((a) => <Round key={a.id} name={a.name} uri={a.avatar || a.cover} onPress={() => router.push({ pathname: '/radio', params: { artist: String(a.id) } })} />)}
        </Shelf>
      ) : null}
      {on('artist') && artists.length ? (
        <Shelf title={t('yourArtists')} gap={14} onShowAll={() => router.push({ pathname: '/all', params: { kind: 'artists' } })}>
          {artists.slice(0, 20).map((a) => <Round key={a.id} name={a.name} uri={a.avatar || a.cover} size={86} onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} />)}
        </Shelf>
      ) : null}
      {topThree.length ? (
        <Band>
          <PartTitle title={t('topFifty')} onAll={() => router.push('/top')} />
          <View style={{ height: 4 }} />
          {topThree.map((x, i) => <SongRow key={x.id} track={x} list={topTracks} number={i + 1} onMenu={songMenu.open} />)}
        </Band>
      ) : null}
      <View style={{ height: 21 }} />
      {mixes.length ? (
        <Shelf title={t('yourMixes')} onShowAll={() => router.push({ pathname: '/all', params: { kind: 'mixes' } })}>
          {mixes.filter((m) => catalog.artists.some((a) => a.id === m.artist_id)).map((m) => <MixTile key={m.artist_id} mix={m} />)}
        </Shelf>
      ) : null}
      {newest.length ? (
        <View style={{ marginTop: 10, marginBottom: 26 }}>
          <PartTitle title={t('newWord')} onAll={all('new')} />
          <View style={{ height: 8 }} />
          {newest.slice(0, 5).map((x) => <SongRow key={x.id} track={x} list={newest} onMenu={songMenu.open} />)}
        </View>
      ) : null}

      {/* From your own listening, worked out on the phone. */}
      <HomeRows />
      {posts.length ? <Shelf title={t('fromYourArtists')}>{posts.map((p) => <PostCard key={p.id} post={p} width={Math.min(320, width - 48)} />)}</Shelf> : null}
      <Moods />
      {config.sections.filter((s) => s.on).map((s, i) => { const drawn = section(s.id); return drawn ? <Animated.View key={s.id} entering={part(i)}>{drawn}</Animated.View> : null; })}
      <SideMenu open={menu} onClose={() => setMenu(false)} />
    </Page>
  );
}
