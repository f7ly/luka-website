// The artist page: their name, bio and buttons beside their picture above the waves, then their songs, releases, posts and accounts.
import { useMark } from '../components/VerifiedSheet';
import { goBack } from '../lib/goBack';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { PostCard, type Post } from '../components/Social';
import { Linking, useWindowDimensions, View } from 'react-native';
import { Page } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { useFullMenu, useIsOfficial, type Full } from '../components/FullMenu';
import { MenuSheet } from '../components/WaveSheets';
import { shareArtist } from '../components/ShareSheet';
import { TrackRow } from '../components/TrackRow';
import { ArtistBottom, ArtistTop, useArtistExtras } from '../components/ArtistExtras';
import { Shelf } from '../components/Shelf';
import { faceTop, MyButtons, Pill, SongCard, TracksHead } from '../components/FaceTop';
import { SIDE } from '../components/MusicParts';
import { Band } from '../components/Wave';
import { Pills } from '../components/kit';
import { CompanyAbout, hasAbout, hasRights, pageLinks } from '../components/CompanyAbout';
import { HandleLine, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { useCatalog } from '../lib/catalog';
import { usePlayer, warmTrack } from '../lib/player';
import { useSettings } from '../lib/settings';
import { namesOf, singerOf, singersOf, songOf } from '../lib/singers';

export default function Artist() {
  const { t, colors, rtl } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
  const row = useRow();
  const { id } = useLocalSearchParams<{ id?: string }>();
  // A listener's uploads page is that listener: their profile opens instead (like SoundCloud).
  const uploader = catalog.artistOf({ artistId: Number(id) } as any);
  useEffect(() => {
    if (uploader.listenerPage && uploader.id === Number(id) && uploader.personId) router.replace({ pathname: '/person', params: { id: String(uploader.personId) } });
  }, [uploader.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const artist = catalog.artists.find((a) => String(a.id) === id) ?? catalog.artist;
  const songs = useMemo(() => (artist === catalog.artist ? catalog.tracks.filter((item) => item.artistId === artist.id || !item.artistId) : catalog.songsOf(artist.id)), [catalog.tracks, artist.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Like Spotify: popular songs from the channel, and the artist's releases (YouTube Music / Topic) in their own row.
  const releases = songs.filter((item) => item.fromRelease);
  const channelSongs = songs.filter((item) => !item.fromRelease);
  // The list under Popular: the channel's songs first, then every release, so adding a few
  // frequencies to an artist who only had releases never hides the rest.
  const whole = channelSongs.length ? [...channelSongs, ...releases] : songs;
  // A company's page has many singers: their names are in a row, and one picked shows only their songs.
  const singers = useMemo(() => (artist.verified === 'music' ? singersOf(songs) : []), [songs, artist.verified]);
  const [picked, setPicked] = useState(''); const singer = singers.includes(picked) ? picked : '';
  const popular = singer ? whole.filter((item) => namesOf(item.title).includes(singer)) : whole;
  // The first songs on the page get ready at once, so a tap starts in a moment.
  useEffect(() => { const id = setTimeout(() => popular.slice(0, 5).forEach(warmTrack), 600); return () => clearTimeout(id); }, [artist.id, popular.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Shown a page at a time: artists with hundreds of songs would freeze the screen if drawn all at once.
  const [shown, setShown] = useState(5);
  const [posts, setPosts] = useState<Post[]>([]);
  const extras = useArtistExtras(artist.id);
  const account = useAccount();
  useEffect(() => { api<{ posts: Post[] }>(`/api/app/posts?artist=${artist.id}`, { token: account.token }).then((r) => setPosts(r.posts || [])).catch(() => {}); }, [artist.id, account.token]);
  const screen = useWindowDimensions();
  useEffect(() => { if (artist.id) player.visitArtist(artist.id); }, [artist.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const playingHere = player.current && popular.some((item) => item.id === player.current?.id);
  const following = account.isFollowing(artist.id);
  // Like Spotify's "monthly listeners": YouTube subscribers for channel artists (refreshed on every
  // sync), listeners in the app for YouTube Music / Topic artists.
  const short = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K' : String(n));
  // Read again every minute while the page is open, so a new subscriber shows up without reopening the app.
  const [live, setLive] = useState<{ subscribers: number; listeners: number } | null>(null);
  useEffect(() => {
    setLive(null);
    if (!artist.id) return;
    let on = true;
    const read = () => api<{ subscribers: number; listeners: number }>(`/api/app/artists/${artist.id}/audience`).then((x) => on && setLive(x)).catch(() => {});
    read(); const timer = setInterval(read, 60000);
    return () => { on = false; clearInterval(timer); };
  }, [artist.id]);
  // The app's own account: what it can do to this page, in the three dots.
  const official = useIsOfficial();
  const [dots, setDots] = useState(false); const [full, setFull] = useState<Full | null>(null);
  useEffect(() => { let on = true; setFull(null); if (official && artist.id) api<{ full: Full }>(`/api/app/w/full/artist/${artist.id}`, { token: account.token }).then((r) => on && setFull(r.full)).catch(() => {}); return () => { on = false; }; }, [official, artist.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const fullMenu = useFullMenu({ kind: 'artist', id: artist.id, name: artist.name, done: (gone, now) => { setFull(now); if (gone) { goBack(); } } });
  const subscribers = Math.max(live?.subscribers || 0, artist.subscribers || 0);
  const listeners = live?.listeners ?? artist.listeners;
  const audience = [
    subscribers > 0 ? t('subscribersCount', { n: short(subscribers) }) : listeners > 0 ? t('monthlyListeners', { n: short(listeners) }) : '',
    songs.length ? t('frequenciesCount', { n: songs.length }) : '',
  ].filter(Boolean);
  const shuffleAll = () => { const mixed = [...(singer ? popular : songs)].sort(() => Math.random() - 0.5); player.playList(mixed); };
  const startRadio = () => router.push({ pathname: '/radio', params: { artist: String(artist.id) } });

  const mark = useMark(); const mine = Boolean(account.listener && (Number(account.listener.artist?.id) === artist.id || (artist.personId && artist.personId === Number(account.listener.id))));
  const signed = (go: () => void) => (account.listener ? go() : router.push('/account'));
  const badge = (size: number) => (artist.verified || artist.owner ? <Press onPress={() => mark.open(artist.personId)} disabled={!artist.personId} hitSlop={10} scaleTo={0.9}><VerifiedBadge page={artist} tone={artist.verified} size={size} owner={artist.owner} /></Press> : null);
  const links = pageLinks(artist, t('website'));
  const more = full ? <Pill icon="w-t-dots" words={t('more')} onPress={() => setDots(true)} /> : null;

  return (
    <Page inTabs={false} wave={faceTop({
      banner: artist.verified === 'music' ? artist.cover : '', name: artist.name, picture: artist.avatar || artist.cover, badge: badge(24), smallBadge: badge(18), bio: artist.bio,
      // A company's page says so, as its profile does.
      handle: artist.verified === 'music' ? <HandleLine username={artist.username} labels={['company']} size={14.5} strong /> : artist.username || artist.verified || artist.owner ? (
        <View style={[row, { flexWrap: 'wrap', columnGap: 5 }]}>
          {artist.username ? <T muted size={14.5} style={{ writingDirection: 'ltr' }}>@{artist.username}</T> : null}
          {artist.username && (artist.verified || artist.owner) ? <T muted size={14.5}>·</T> : null}
          {artist.verified || artist.owner ? <T muted size={14.5}>{artist.owner ? t('ownerLabel') : t('verifiedByLuka')}</T> : null}
        </View>
      ) : null,
      // Each part on its own, so Arabic and numbers never swap places.
      counts: audience.length ? <View style={[row, { flexWrap: 'wrap', columnGap: 12, rowGap: 2 }]}>{audience.map((part) => <T key={part} muted size={15}>{part}</T>)}</View> : null,
      buttons: mine ? <MyButtons onEdit={() => router.push('/studio')} onShare={() => shareArtist(artist)}>{more}</MyButtons> : (
        <>
          <Pill full={!following} words={following ? t('following') : t('followArtist')} onPress={() => signed(() => account.toggleFollow(artist.id))} />
          {/* Message the artist (pages run from an account), like SoundCloud's send button. */}
          {artist.personId && !artist.listenerPage ? <Pill words={t('message')} onPress={() => signed(() => router.push({ pathname: '/chat', params: { id: String(artist.personId) } }))} /> : null}
          <Pill icon="share-outline" words={t('share')} onPress={() => shareArtist(artist)} />
          {more}
        </>
      ),
    })}>
      <View style={{ height: 15 }} />
      <ArtistTop artistId={artist.id} extras={extras} />
      {songs.length ? <TracksHead title={t('popular')} onRadio={startRadio} onShuffle={shuffleAll} playing={Boolean(playingHere && player.playing)} onPlay={() => (playingHere ? player.toggle() : player.playList(singer ? popular : songs))} /> : null}
      {singers.length ? <Pills items={[{ key: '', label: t('all') }, ...singers.map((name) => ({ key: name, label: name }))]} value={singer} onPick={(name) => { setPicked(name); setShown(5); }} pad={SIDE} style={{ marginBottom: 10 }} /> : null}
      {popular.slice(0, shown).map((track) => <TrackRow key={track.id} track={track} list={popular} title={singer && singerOf(track.title) === singer ? songOf(track.title) : undefined} onMenu={menu.open} />)}
      {popular.length > 5 ? (
        <Press onPress={() => setShown(shown >= popular.length ? 5 : shown + 20)} scaleTo={0.95} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', marginHorizontal: SIDE, marginTop: 8, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: colors.faint }}>
          <T weight="bold" size={13}>{shown >= popular.length ? t('showLess') : t('seeMore')}</T>
        </Press>
      ) : null}


      {releases.length ? (
        <Shelf title={t('releases')} gap={12}>
          {releases.slice(0, 30).map((item) => <SongCard key={item.id} track={item} under={[item.createdAt ? new Date(item.createdAt).getFullYear() : '', t('single')].filter(Boolean).join(' • ')} onPress={() => player.playList(releases, item.id)} onHold={() => menu.open(item)} />)}
        </Shelf>
      ) : null}

      {/* The artist's posts (Community). */}
      {posts.length ? (
        <Band><Shelf title={t('posts')}>{posts.map((p) => <PostCard key={p.id} post={p} width={Math.min(320, screen.width - 48)} />)}</Shelf></Band>
      ) : null}
      <ArtistBottom artistId={artist.id} extras={extras} questions={!hasAbout(artist)} />
      {hasRights(artist) ? <CompanyAbout artist={artist} /> : null}

      {links.length ? (
        <View style={{ paddingHorizontal: SIDE, marginTop: 24, gap: 4 }}>
          <T weight="bold" size={22} style={{ marginBottom: 4 }}>{t('follow')}</T>
          {links.map((link) => (
            <Press key={link.url} onPress={() => Linking.openURL(link.url)} scaleTo={0.98} style={[row, { justifyContent: 'space-between', paddingVertical: 12 }]}>
              <T weight="medium" size={16}>{link.label}</T>
              <Icon name="arrow-up-outline" size={18} color={colors.muted} />
            </Press>
          ))}
        </View>
      ) : null}
      {mark.sheet}
      <MenuSheet open={dots} onClose={() => setDots(false)} title={artist.name} items={[{ icon: 'share-outline', label: t('share'), onPress: () => shareArtist(artist) }, ...fullMenu.items(full)]} />
      {fullMenu.sheet}
    </Page>
  );
}
