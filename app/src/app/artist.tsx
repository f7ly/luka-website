// The artist page: big picture with the name, play button, popular songs, bio and accounts.
import { PlayIcon } from '../components/Moving';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Image } from 'expo-image';
import { PostCard, type Post } from '../components/Social';
import { LinearGradient } from 'expo-linear-gradient';
import { Linking, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { useFullMenu, useIsOfficial, type Full } from '../components/FullMenu';
import { MenuSheet } from '../components/WaveSheets';
import { shareArtist } from '../components/ShareSheet';
import { TrackRow } from '../components/TrackRow';
import { ArtistBottom, ArtistTop, useArtistExtras } from '../components/ArtistExtras';
import { Shelf } from '../components/Shelf';
import { Cover, Glass, GlassIcon, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { useCatalog } from '../lib/catalog';
import { usePlayer, warmTrack } from '../lib/player';
import { useSettings } from '../lib/settings';

export default function Artist() {
  const { t, colors, rtl } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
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
  const popular = channelSongs.length ? [...channelSongs, ...releases] : songs;
  // The first songs on the page get ready at once, so a tap starts in a moment.
  useEffect(() => { const id = setTimeout(() => popular.slice(0, 5).forEach(warmTrack), 600); return () => clearTimeout(id); }, [artist.id, popular.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Shown a page at a time: artists with hundreds of songs would freeze the screen if drawn all at once.
  const [shown, setShown] = useState(5);
  // Like music apps: the artist's own photo fills the top; the channel banner only when there is no photo.
  // A cover the artist put up in their Studio (any size, GIF too) leads the page in its own shape;
  // otherwise the square photo (YouTube channel banners stay out of it).
  const ownCover = /\/media\/(artists|waves)\//.test(artist.cover || '') ? artist.cover : '';
  const picture = ownCover || artist.avatar || artist.cover;
  const [coverShape, setCoverShape] = useState(1);
  const [posts, setPosts] = useState<Post[]>([]);
  const extras = useArtistExtras(artist.id);
  useEffect(() => { api<{ posts: Post[] }>(`/api/app/posts?artist=${artist.id}`).then((r) => setPosts(r.posts || [])).catch(() => {}); }, [artist.id]);
  const headerShape = ownCover ? Math.min(2.4, Math.max(0.75, coverShape)) : 1;
  const screen = useWindowDimensions();
  const headerHeight = Math.min(560, screen.width / headerShape);
  useEffect(() => { if (artist.id) player.visitArtist(artist.id); }, [artist.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const playingHere = player.current && songs.some((item) => item.id === player.current?.id);
  const account = useAccount();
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
  const fullMenu = useFullMenu({ kind: 'artist', id: artist.id, name: artist.name, done: (gone, now) => { setFull(now); if (gone) { if (router.canGoBack()) router.back(); else router.replace('/'); } } });
  const subscribers = Math.max(live?.subscribers || 0, artist.subscribers || 0);
  const listeners = live?.listeners ?? artist.listeners;
  const audience = [
    subscribers > 0 ? t('subscribersCount', { n: short(subscribers) }) : listeners > 0 ? t('monthlyListeners', { n: short(listeners) }) : '',
    songs.length ? t('frequenciesCount', { n: songs.length }) : '',
  ].filter(Boolean);
  // Smaller type for longer names, so the whole name fits on one line.
  const nameSize = Math.max(22, Math.min(42, Math.floor(((screen.width - 32) * 1.75) / Math.max(8, artist.name.length + (artist.verified || artist.owner ? 2 : 0)))));
  const shuffleAll = () => { const mixed = [...songs].sort(() => Math.random() - 0.5); player.playList(mixed); };
  const startRadio = () => router.push({ pathname: '/radio', params: { artist: String(artist.id) } });

  return (
    <Page inTabs={false} top={false} backdropHeight={headerHeight} backdrop={(
      // The photo sits behind the page: it scrolls with it, stretches when pulled down (no empty gap),
      // and the refresh spinner shows on top of it.
      <View style={{ flex: 1, backgroundColor: '#1c1d21' }}>
        {picture ? (
          <Image source={{ uri: picture }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" contentPosition="top" transition={250}
            onLoad={(e) => { if (ownCover && e.source?.width && e.source?.height) setCoverShape(e.source.width / e.source.height); }} />
        ) : null}
        <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.75)']} locations={[0, 0.3, 0.55, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      </View>
    )}>
      {/* Square, as wide as the screen: YouTube channel photos are square, so the whole photo shows, nothing cut. */}
      <View style={{ width: '100%', height: headerHeight }}>
        {/* Like Spotify: the name big on the photo, at the bottom, with the badge beside it. */}
        {/* Like Spotify: the name on one line (the text shrinks to fit a long name), and under it the
            badge with "Verified by LuKaWaves". */}
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 14, gap: 6 }}>
          {/* The name on one line, the badge beside it, centred on the name's height. */}
          <View style={[row, { alignItems: 'center', gap: Math.round(nameSize * 0.12) }]}>
            <T weight="bold" size={nameSize} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ flexShrink: 1, color: '#fff', lineHeight: Math.round(nameSize * 1.25), textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 12 }}>
              {artist.name}
            </T>
            {artist.verified || artist.owner ? <VerifiedBadge page={artist} tone={artist.verified} size={Math.round(nameSize * 0.7)} owner={artist.owner} /> : null}
          </View>
          {artist.username ? (
            <T weight="medium" size={14} style={{ color: 'rgba(255,255,255,0.8)', writingDirection: 'ltr', textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 8 }}>@{artist.username}</T>
          ) : null}
          {artist.verified || artist.owner ? (
            <T weight="bold" size={13} style={{ color: 'rgba(255,255,255,0.85)', textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 8 }}>{artist.owner ? t('ownerLabel') : t('verifiedByLuka')}</T>
          ) : null}
        </View>
        <Press onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + 8, ...(rtl ? { right: 14 } : { left: 14 }) }} hitSlop={10}>
          <Glass radius={22} interactive style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" size={22} color="#fff" flip /></Glass>
        </Press>
        <Press haptic onPress={() => shareArtist(artist)} style={{ position: 'absolute', top: insets.top + 8, ...(rtl ? { left: 14 } : { right: 14 }) }} hitSlop={10} accessibilityLabel={t('share')}>
          <Glass radius={22} interactive style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="share-outline" size={20} color="#fff" /></Glass>
        </Press>
      </View>

      {/* Each part on its own, so Arabic and numbers never swap places. */}
      {audience.length ? (
        <View style={[row, { flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 16, marginTop: 12, gap: 6 }]}>
          {audience.map((part, i) => (
            <View key={part} style={[row, { alignItems: 'center', gap: 6 }]}>
              {i ? <T muted size={14}>•</T> : null}
              <T muted size={14}>{part}</T>
            </View>
          ))}
        </View>
      ) : null}

      {/* Follow, more, shuffle and play, like Spotify. */}
      <View style={[row, { alignItems: 'center', paddingHorizontal: 16, marginTop: 12, gap: 14 }]}>
        <Press haptic onPress={() => (account.listener ? account.toggleFollow(artist.id) : router.push('/account'))} scaleTo={0.92}
          style={{ paddingHorizontal: 18, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: following ? colors.text : colors.muted, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={14}>{following ? t('following') : t('followArtist')}</T>
        </Press>
        {/* Message the artist (pages run from an account), like SoundCloud's send button. */}
        {artist.personId && !artist.listenerPage && artist.personId !== Number(account.listener?.id) ? (
          <GlassIcon icon="paper-plane-outline" size={36} iconSize={17} onPress={() => (account.listener ? router.push({ pathname: '/chat', params: { id: String(artist.personId) } }) : router.push('/account'))} label={t('message')} />
        ) : null}
        <Press onPress={() => (full ? setDots(true) : shareArtist(artist))} hitSlop={10} scaleTo={0.85} accessibilityLabel={t('more')}><Icon name="ellipsis-horizontal" size={24} color={colors.muted} /></Press>
        <View style={{ flex: 1 }} />
        {songs.length ? (
          <>
            <Press haptic onPress={startRadio} hitSlop={10} scaleTo={0.85} accessibilityLabel={t('radio')}><Icon name="radio-outline" size={26} color={colors.muted} /></Press>
            <Press haptic onPress={shuffleAll} hitSlop={10} scaleTo={0.85}><Icon name="shuffle" size={26} color={colors.muted} /></Press>
            <Press onPress={() => (playingHere ? player.toggle() : player.playList(songs))} scaleTo={0.9}
              style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <PlayIcon playing={Boolean(playingHere && player.playing)} size={26} color={colors.accentText} />
            </Press>
          </>
        ) : null}
      </View>

      <ArtistTop artistId={artist.id} extras={extras} />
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

      {/* The artist's posts (Community). */}
      {posts.length ? (
        <Shelf title={t('posts')}>
          {posts.map((p) => <PostCard key={p.id} post={p} width={Math.min(320, screen.width - 48)} />)}
        </Shelf>
      ) : null}
      <ArtistBottom artistId={artist.id} extras={extras} />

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
      <MenuSheet open={dots} onClose={() => setDots(false)} title={artist.name} items={[{ icon: 'share-outline', label: t('share'), onPress: () => shareArtist(artist) }, ...fullMenu.items(full)]} />
      {fullMenu.sheet}
    </Page>
  );
}
