// Home, laid out like Spotify's: chips, quick tiles, favourite artists, today's picks, recents.
import { RowScroll } from '../../components/WaveSheets';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { part } from '../../lib/motion';
import { HomeRows } from '../../components/HomeRows';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Card } from '../../components/Card';
import { Page } from '../../components/Page';
import { SideMenu } from '../../components/SideMenu';
import { Shelf } from '../../components/Shelf';
import { RadioCard } from '../../components/RadioCard';
import { MixCard } from '../../components/MixCard';
import { HomeExtras } from '../../components/HomeExtras';
import { startUpload } from '../../lib/upload';
import { useUnread } from '../../lib/social';
import { forYou, type Mix } from '../../lib/forYou';
import { PostCard, type Post } from '../../components/Social';
import { api, peek } from '../../lib/api';
import { Avatar, Cover, Glass, GlassIcon, Icon, liquid, Press, T, useRow, VerifiedBadge } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { useCatalog, type SectionId, type Track } from '../../lib/catalog';
import { usePlayer, warmTrack } from '../../lib/player';
import { StoryTray } from '../../components/StoryTray';
import { useSettings } from '../../lib/settings';

type Chip = 'all' | 'artists' | 'frequency';

function todaysMix(list: Track[]) {
  const day = Math.floor(Date.now() / 86400000);
  return [...list].sort((a, b) => ((a.id * 9301 + day * 49297) % 233280) - ((b.id * 9301 + day * 49297) % 233280)).slice(0, 10);
}

// "Artists" and "Following" in one Apple glass capsule, like Spotify's Music | Following.
// Picking "Artists" opens the capsule and "Following" slides out of it; the filled part slides
// between the two; closing slides "Following" back into "Artists".
function ArtistsToggle({ open, following, onArtists, onFollowing }: { open: boolean; following: boolean; onArtists: () => void; onFollowing: () => void }) {
  const { t, colors, rtl } = useSettings();
  const [aW, setAW] = useState(76);
  const [fW, setFW] = useState(96);
  const p = useSharedValue(open ? 1 : 0);
  const q = useSharedValue(following ? 1 : 0);
  useEffect(() => { p.value = withTiming(open ? 1 : 0, { duration: 300, easing: Easing.out(Easing.cubic) }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { q.value = withSpring(following ? 1 : 0, { damping: 22, stiffness: 320 }); }, [following]); // eslint-disable-line react-hooks/exhaustive-deps
  const box = useAnimatedStyle(() => ({ width: aW + p.value * fW }));
  const thumb = useAnimatedStyle(() => {
    const x = q.value * aW;
    const w = aW + q.value * (fW - aW);
    return { width: w, opacity: Math.min(1, p.value * 1.6), ...(rtl ? { right: x } : { left: x }) };
  });
  const followLabel = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateX: (1 - p.value) * (rtl ? 24 : -24) }] }));
  const on = (active: boolean) => (active ? colors.accentText : colors.text);
  return (
    <Animated.View style={[{ height: 32, borderRadius: 16, overflow: 'hidden' }, box]}>
      <Glass radius={16} interactive style={{ flex: 1 }}>
        <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, borderRadius: 16, backgroundColor: colors.accent }, thumb]} />
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', height: 32 }}>
          <Press onPress={onArtists} scaleTo={0.94}>
            <View onLayout={(e) => setAW(Math.ceil(e.nativeEvent.layout.width))} style={{ height: 32, paddingHorizontal: 14, justifyContent: 'center' }}>
              <T weight="medium" size={13} numberOfLines={1} style={{ color: on(open && !following) }}>{t('artistsChip')}</T>
            </View>
          </Press>
          <Animated.View style={followLabel}>
            <Press onPress={onFollowing} scaleTo={0.94} disabled={!open}>
              <View onLayout={(e) => setFW(Math.ceil(e.nativeEvent.layout.width))} style={{ height: 32, paddingHorizontal: 14, justifyContent: 'center' }}>
                <T weight="medium" size={13} numberOfLines={1} style={{ color: on(open && following) }}>{t('following')}</T>
              </View>
            </Press>
          </Animated.View>
        </View>
      </Glass>
    </Animated.View>
  );
}

export default function Home() {
  const { t, colors, flags } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const unread = useUnread();
  const player = usePlayer();
  const row = useRow();
  const [chip, setChip] = useState<Chip>('all');
  // Like Spotify: picking "Artists" slides in a second chip, "Following".
  const [onlyFollowing, setOnlyFollowing] = useState(false);
  const [menu, setMenu] = useState(false);
  const { width } = useWindowDimensions();
  const artistSize = Math.floor((width - 32 - 28) / 3);
  const config = catalog.config;

  const pool = useMemo(() => (chip === 'all' ? catalog.tracks : catalog.tracks.filter((item) => item.kind === chip)), [chip, catalog.tracks]);
  const recent = player.history.map((id) => catalog.byId(id)).filter((item): item is Track => Boolean(item && item.kind !== 'video' && (chip === 'all' || item.kind === chip)));
  // Quick tiles: what was played last, topped up with the newest songs.
  // Sorted once per catalog change, not on every redraw.
  // Today's picks and the songs row, worked out once per catalog change (not on every redraw).
  const today = useMemo(() => todaysMix(pool), [pool]);
  const audioRow = useMemo(() => catalog.tracks.filter((x) => x.kind === 'audio').slice(0, 20), [catalog.tracks]);
  const newest = useMemo(() => [...pool].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30), [pool]);
  const newestFrequencies = useMemo(() => catalog.tracks.filter((x) => x.kind === 'frequency').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20), [catalog.tracks]);
  const quick = [...recent, ...newest.filter((x) => !recent.includes(x))].slice(0, 6);
  const play = (list: Track[], id: number) => player.playList(list, id);

  // Posts from the artists you follow, and LuKa Top 50 (most played this week in the app).
  const [posts, setPosts] = useState<Post[]>(peek<{ posts: Post[] }>('/api/app/posts/feed', account.token)?.posts || []);
  const [top, setTop] = useState<{ id: number; listeners: number }[]>(peek<any>('/api/app/charts/top')?.tracks || []);
  useEffect(() => {
    api<{ tracks: { id: number; listeners: number }[] }>('/api/app/charts/top').then((r) => setTop(r.tracks || [])).catch(() => {});
  }, []);
  useEffect(() => {
    if (!account.token) { setPosts([]); return; }
    api<{ posts: Post[] }>('/api/app/posts/feed', { token: account.token }).then((r) => setPosts(r.posts || [])).catch(() => {});
  }, [account.token, account.follows.length]);
  // Mixes made for this account from what it plays (learned with the account, on any phone).
  const [mixes, setMixes] = useState<Mix[]>(peek<any>('/api/app/for-you', account.token)?.mixes || []);
  useEffect(() => { forYou(account.token).then((r) => { if (r.mixes?.length) setMixes(r.mixes); }); }, [account.token]);
  // Radio stations: the artists this listener follows first, then the most followed on YouTube.
  const withSongs = useMemo(() => { const has = new Set(catalog.tracks.map((x) => x.artistId)); return catalog.artists.filter((a) => has.has(a.id) && (a.avatar || a.cover)); }, [catalog.artists, catalog.tracks]);
  const stations = useMemo(() => withSongs.filter((a) => account.follows.includes(a.id)).slice(0, 10), [withSongs, account.follows]);
  const popular = useMemo(() => withSongs.filter((a) => !stations.includes(a)).sort((a, b) => (b.subscribers || 0) - (a.subscribers || 0)).slice(0, 10), [withSongs, stations]);
  // A station opens its page (the songs, play, shuffle, save), like Spotify.
  const startRadio = (id: number) => router.push({ pathname: '/radio', params: { artist: String(id) } });
  const topTracks = useMemo(() => top.map((x) => catalog.byId(x.id)).filter((x): x is Track => Boolean(x)).slice(0, 50), [top, catalog.tracks]);
  // The songs most likely to be tapped get ready in the background (the nearest edge keeps them).
  useEffect(() => { const id = setTimeout(() => { topTracks.slice(0, 6).forEach(warmTrack); player.history.slice(0, 6).map((x) => catalog.byId(x)).forEach(warmTrack); }, 1500); return () => clearTimeout(id); }, [topTracks]); // eslint-disable-line react-hooks/exhaustive-deps

  const section = (id: SectionId) => {
    switch (id) {
      case 'artist': return (
        catalog.artists.length ? <Shelf key={id} title={t('favoriteArtists')}>
          {catalog.artists.map((a) => (
            <Press key={a.id} onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} scaleTo={0.95} style={{ width: 140, alignItems: 'center', gap: 8 }}>
              <Avatar name={a.name} uri={a.avatar || a.cover} size={140} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: 140 }}>
                <T weight="bold" size={14} numberOfLines={1} style={{ textAlign: 'center', flexShrink: 1 }}>{a.name}</T>
                {a.verified || a.owner ? <VerifiedBadge size={13} owner={a.owner} /> : null}
              </View>
            </Press>
          ))}
        </Shelf> : null
      );
      case 'today': return pool.length ? (
        <Shelf key={id} title={t('today')}>{today.map((item) => <Card key={item.id} track={item} onPress={() => play(today, item.id)} />)}</Shelf>
      ) : null;
      case 'recent': {
        // Like Spotify: songs and the artists you opened, newest first. Artists are round.
        // One artist only: whoever made the song playing now (or played last). It follows the music on its own.
        const lastTrack = player.current ?? (player.history.length ? catalog.byId(player.history[0]) : undefined);
        const nowArtist = lastTrack ? catalog.artists.find((x) => x.id === lastTrack.artistId) : undefined;
        const songs = player.history.map((hid) => catalog.byId(hid)).filter((x): x is Track => Boolean(x && x.kind !== 'video' && (chip === 'all' || x.kind === chip))).slice(0, 15);
        const items: any[] = [...(nowArtist ? [{ kind: 'artist', artist: nowArtist }] : []), ...songs.map((track) => ({ kind: 'track', track }))];
        if (!items.length) return null;
        return (
          <Shelf key={id} title={t('recents')} onShowAll={() => router.push({ pathname: '/collection', params: { kind: 'recent' } })}>
            {items.map((x) => x.kind === 'artist' ? (
              <Press key={'a' + x.artist.id} onPress={() => router.push({ pathname: '/artist', params: { id: String(x.artist.id) } })} scaleTo={0.95} style={{ width: 140, gap: 6 }}>
                <Avatar name={x.artist.name} uri={x.artist.avatar || x.artist.cover} size={140} />
                <View style={{ gap: 1 }}>
                  <T weight="bold" size={14} numberOfLines={1}>{x.artist.name}</T>
                  <T muted size={13} numberOfLines={1}>{t('artistLabel')}</T>
                </View>
              </Press>
            ) : (
              <Press key={'t' + x.track.id} onPress={() => play(recent, x.track.id)} scaleTo={0.95} style={{ width: 140, gap: 6 }}>
                <Cover uri={x.track.cover} ratio={x.track.coverRatio} size={140} radius={4} />
                <View style={{ gap: 1 }}>
                  <T weight="bold" size={14} numberOfLines={1}>{x.track.title}</T>
                  <T muted size={13} numberOfLines={1}>{(x.track.kind === 'frequency' ? t('frequencyLabel') : t('single')) + ' • ' + catalog.artistOf(x.track).name}</T>
                </View>
              </Press>
            ))}
          </Shelf>
        );
      }
      case 'frequency': {
        // The newest 20 on Home; the whole list is one tap away. Drawing every frequency froze the app.
        const list = newestFrequencies;
        return list.length ? (
          <Shelf key={id} title={t('frequencies')} onShowAll={() => router.push({ pathname: '/collection', params: { kind: 'frequency' } })}>
            {list.map((item) => <Card key={item.id} track={item} onPress={() => play(list, item.id)} />)}
          </Shelf>
        ) : null;
      }
      case 'audio': {
        const list = audioRow;
        return chip !== 'frequency' && list.length ? (
          <Shelf key={id} title={t('songs')} onShowAll={() => router.push({ pathname: '/collection', params: { kind: 'audio' } })}>
            {list.map((item) => <Card key={item.id} track={item} onPress={() => play(list, item.id)} />)}
          </Shelf>
        ) : null;
      }
      case 'exclusives': return chip === 'all' && flags.homeExclusives && catalog.videos.length ? (
        <Shelf key={id} title={t('exclusives')} onShowAll={() => router.push('/exclusives')}>
          {catalog.videos.slice(0, 20).map((item) => (
            <Press key={item.id} onPress={() => router.push({ pathname: '/exclusives', params: { id: String(item.id) } })} scaleTo={0.95} style={{ width: 150, gap: 8 }}>
              <Cover uri={item.cover} ratio={item.coverRatio} size={150} radius={4} />
              <T weight="bold" size={14} numberOfLines={1}>{item.title}</T>
            </Press>
          ))}
        </Shelf>
      ) : null;
      default: return null;
    }
  };

  const chips: [Chip, string][] = [['all', t('all')], ['artists', t('artistsChip')], ['frequency', t('frequencies')]];

  return (
    <Page bar={(
      <View style={[row, { gap: 8, paddingHorizontal: 16, }]}>
        <Press onPress={() => (account.listener ? setMenu(true) : router.push('/account'))} hitSlop={8} scaleTo={0.88}
          style={{ width: 32, height: 32, borderRadius: 16, overflow: 'hidden' }}>
          {account.listener
            ? (account.asArtist && account.listener.artist
              ? <Avatar name={account.listener.artist.name} uri={account.listener.artist.avatar || undefined} size={32} />
              : <Avatar name={account.listener.name} uri={account.listener.avatar} size={32} />)
            : <Image source={{ uri: catalog.artist.avatar }} style={{ width: 32, height: 32 }} />}
        </Press>
        <RowScroll style={{ flex: 1 }} contentContainerStyle={[row, { gap: 8 }]}>
          {chips.map(([key, label]) => key === 'artists' ? (
            <ArtistsToggle key={key} open={chip === 'artists'} following={onlyFollowing}
              onArtists={() => { if (chip !== 'artists') setChip('artists'); else if (onlyFollowing) setOnlyFollowing(false); else setChip('all'); }}
              onFollowing={() => setOnlyFollowing(!onlyFollowing)} />
          ) : (
            <Press key={key} onPress={() => { setChip(chip === key && key !== 'all' ? 'all' : key); setOnlyFollowing(false); }} scaleTo={0.92}>
              {/* Apple's glass for the chips, like Spotify on iOS 26; the chosen one is filled. */}
              {liquid ? (
                <Glass radius={16} interactive tint={chip === key ? colors.accent : undefined} style={{ paddingHorizontal: 14, height: 32, justifyContent: 'center' }}>
                  <T weight="medium" size={13} style={{ textAlign: 'center', color: chip === key ? colors.accentText : colors.text }}>{label}</T>
                </Glass>
              ) : (
                <View style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, justifyContent: 'center', backgroundColor: chip === key ? colors.accent : colors.raised }}>
                  <T weight="medium" size={13} style={{ textAlign: 'center', color: chip === key ? colors.accentText : colors.text }}>{label}</T>
                </View>
              )}
            </Press>
          ))}
        </RowScroll>
        {/* Like SoundCloud: upload a song, and your messages (a dot when something is unread). */}
        {account.listener ? (
          <>
            <GlassIcon icon="cloud-upload-outline" size={32} iconSize={17} onPress={() => startUpload(account as any, t)} label={t('uploadSong')} />
            <View>
              <GlassIcon icon="paper-plane-outline" size={32} iconSize={16} onPress={() => router.push('/messages')} label={t('messages')} />
              {unread ? <View pointerEvents="none" style={{ position: 'absolute', top: -1, right: -1, width: 10, height: 10, borderRadius: 5, backgroundColor: '#f5a04a', borderWidth: 1.5, borderColor: colors.bg }} /> : null}
            </View>
          </>
        ) : null}
      </View>
    )}>
      {config.notice ? (
        <View style={{ marginHorizontal: 16, marginTop: 8 }}>
          <Glass radius={10} style={{ padding: 12 }}><T weight="medium" size={13}>{config.notice}</T></Glass>
        </View>
      ) : null}

      {catalog.error && !catalog.tracks.length ? <T muted style={{ padding: 24, textAlign: 'center' }}>{t('offline')}</T> : null}

      {/* Stories from the people and artists you follow, like Instagram. */}
      {chip === 'all' ? <StoryTray /> : null}

      {chip === 'artists' ? (
        // Every artist, three to a row, round photos like Spotify's artist list.
        <Animated.View key={onlyFollowing ? 'following' : 'artists'} entering={part(0)} style={[row, { flexWrap: 'wrap', paddingHorizontal: 16, marginTop: 14, rowGap: 22, columnGap: 14 }]}>
          {onlyFollowing && !catalog.artists.some((a) => account.isFollowing(a.id)) ? (
            <T muted size={14} style={{ width: '100%', textAlign: 'center', paddingVertical: 40 }}>{t('noFollowsYet')}</T>
          ) : null}
          {(onlyFollowing ? catalog.artists.filter((a) => account.isFollowing(a.id)) : catalog.artists).map((a) => (
            <Press key={a.id} onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} scaleTo={0.95} style={{ width: artistSize, alignItems: 'center', gap: 8 }}>
              <Avatar name={a.name} uri={a.avatar || a.cover} size={artistSize} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: artistSize }}>
                <T weight="bold" size={13} numberOfLines={1} style={{ textAlign: 'center', flexShrink: 1 }}>{a.name}</T>
                {a.verified || a.owner ? <VerifiedBadge size={12} owner={a.owner} /> : null}
              </View>
            </Press>
          ))}
        </Animated.View>
      ) : null}

      {chip === 'artists' ? null : <>
      <Animated.View entering={part(0)} style={[row, { flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, marginTop: 8, justifyContent: 'space-between' }]}>
        {quick.map((item) => {
          const current = player.current?.id === item.id;
          return (
            <Press key={item.id} onPress={() => play(quick, item.id)} scaleTo={0.96}
              style={[row, { width: '48.5%', height: 56, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.raised, gap: 10 }]}>
              <Cover uri={item.cover} ratio={item.coverRatio} size={56} radius={0} style={{ backgroundColor: colors.dark ? '#2f3136' : '#d9dade' }} />
              <T weight="bold" size={13} numberOfLines={2} style={{ flex: 1, paddingEnd: 8 }}>{item.title}</T>
              {current && player.playing ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.text, marginEnd: 10 }} /> : null}
            </Press>
          );
        })}
      </Animated.View>

      <HomeExtras />

      {/* From your own listening, worked out on the phone. */}
      <HomeRows />

      {posts.length ? (
        <Shelf title={t('fromYourArtists')}>
          {posts.map((p) => <PostCard key={p.id} post={p} width={Math.min(320, width - 48)} />)}
        </Shelf>
      ) : null}
      {mixes.length ? (
        <Shelf title={t('yourMixes')}>
          {mixes.map((m) => { const a = catalog.artists.find((x) => x.id === m.artist_id); return a ? <MixCard key={m.artist_id} artist={a} close={m.close} onPress={() => router.push({ pathname: '/radio', params: { mix: String(m.artist_id) } })} /> : null; })}
        </Shelf>
      ) : null}
      {stations.length ? (
        <Shelf title={t('stationsForYou')}>
          {stations.map((a) => <RadioCard key={a.id} artist={a} onPress={() => startRadio(a.id)} />)}
        </Shelf>
      ) : null}
      {popular.length ? (
        <Shelf title={t('popularRadio')}>
          {popular.map((a) => <RadioCard key={a.id} artist={a} onPress={() => startRadio(a.id)} />)}
        </Shelf>
      ) : null}
      {topTracks.length >= 5 ? (
        <Shelf title={t('top50')} onShowAll={() => router.push('/top')}>
          {topTracks.slice(0, 20).map((item) => <Card key={item.id} track={item} onPress={() => play(topTracks, item.id)} />)}
        </Shelf>
      ) : null}

      {config.sections.filter((s) => s.on).map((s, i) => (
        <Animated.View key={s.id} entering={part(i)}>{section(s.id)}</Animated.View>
      ))}
      </>}
      <SideMenu open={menu} onClose={() => setMenu(false)} />
    </Page>
  );
}
