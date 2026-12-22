// Radio, like Spotify's: from an artist or a song, a long mix of theirs and of the artists their
// followers also follow. Three round pictures on the cover's colour, the title, who is in it,
// then the songs.
import { PlayIcon } from '../components/Moving';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page, useGrowing } from '../components/Page';
import { shade } from '../components/ShareSheet';
import { useTrackMenu } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { Cover, GlassIcon, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { relatedArtists } from '../lib/radio';
import { forYou } from '../lib/forYou';
import { heardSongs } from '../lib/listens';
import { arrive } from '../lib/motion';
import { artistTaste } from '../lib/taste';
import Animated from 'react-native-reanimated';
import { RadioCard } from '../components/RadioCard';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';

const mixUp = <X,>(arr: X[]) => arr.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

export default function Radio() {
  const { artist, track, mix } = useLocalSearchParams<{ artist?: string; track?: string; mix?: string }>();
  // Opened with nothing chosen (Library › Stations): every station, yours first.
  return artist || track || mix ? <Station /> : <Stations />;
}

/** All the stations: the artists you follow and listen to, then everyone else. */
function Stations() {
  const { t } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const row = useRow();
  const { width } = useWindowDimensions();
  const size = Math.floor((width - 32 - 14) / 2);
  const { mine, others } = useMemo(() => {
    const has = new Set(catalog.tracks.map((x) => x.artistId));
    const all = catalog.artists.filter((a) => has.has(a.id) && (a.avatar || a.cover));
    const likes = new Set(account.likes); const follows = new Set(account.follows);
    const taste = artistTaste(heardSongs(account.listener?.id || 0), likes, follows, catalog.byId);
    const sorted = [...all].sort((a, b) => (taste.get(b.id) || 0) - (taste.get(a.id) || 0) || b.subscribers - a.subscribers);
    return { mine: sorted.filter((a) => (taste.get(a.id) || 0) > 0.5), others: sorted.filter((a) => (taste.get(a.id) || 0) <= 0.5) };
  }, [catalog.tracks, catalog.artists]); // eslint-disable-line react-hooks/exhaustive-deps
  const grid = (title: string, list: typeof mine) => (list.length ? (
    <View style={{ marginTop: 20, gap: 12 }}>
      <T weight="bold" size={20} style={{ paddingHorizontal: 16 }}>{title}</T>
      <View style={[row, { flexWrap: 'wrap', gap: 14, rowGap: 20, paddingHorizontal: 16, alignItems: 'flex-start' }]}>
        {list.map((a, i) => <Animated.View key={a.id} entering={arrive(i)}><RadioCard artist={a} size={size} onPress={() => router.push({ pathname: '/radio', params: { artist: String(a.id) } })} /></Animated.View>)}
      </View>
    </View>
  ) : null);
  return (
    <Page inTabs={false}>
      <View style={[row, { paddingHorizontal: 12, gap: 10 }]}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={24} style={{ flex: 1 }}>{t('stations')}</T>
      </View>
      {grid(t('stationsForYou'), mine)}
      {grid(mine.length ? t('popularRadio') : t('stations'), others)}
    </Page>
  );
}

function Station() {
  const { artist: artistParam, track: trackParam, mix: mixParam } = useLocalSearchParams<{ artist?: string; track?: string; mix?: string }>();
  const { t, colors, rtl } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const account = useAccount();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const row = useRow();
  const seedTrack = trackParam ? catalog.byId(Number(trackParam)) : undefined;
  const artistId = Number(artistParam) || Number(mixParam) || seedTrack?.artistId || 0;
  const [mixIds, setMixIds] = useState<number[] | null>(null);
  const artist = catalog.artists.find((a) => a.id === artistId);
  const [near, setNear] = useState<number[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!artistId) { setNear([]); return; }
    if (mixParam) {
      // The account's own mix: its order comes from the server (most played first).
      forYou(account.token).then((r) => { const m = r.mixes.find((x) => x.artist_id === artistId); setMixIds(m?.tracks || []); setNear(m?.close || []); });
      return;
    }
    relatedArtists(artistId).then(setNear);
  }, [artistId]);

  // Built once when the related artists arrive: two of theirs, then one from someone close.
  const list = useMemo(() => {
    if (near === null) return [];
    if (mixParam) return (mixIds || []).map((x) => catalog.byId(x)).filter((x): x is Track => Boolean(x));
    const own = mixUp(catalog.tracks.filter((x) => x.artistId === artistId && x.id !== seedTrack?.id));
    const others = mixUp(catalog.tracks.filter((x) => near.includes(x.artistId ?? -1)));
    const out: Track[] = seedTrack ? [seedTrack] : [];
    for (let i = 0, j = 0; out.length < 80 && (i < own.length || j < others.length);) {
      if (i < own.length) out.push(own[i++]);
      if (i < own.length && out.length < 80) out.push(own[i++]);
      if (j < others.length && out.length < 80) out.push(others[j++]);
    }
    return out;
  }, [near, mixIds, catalog.tracks.length, artistId]); // eslint-disable-line react-hooks/exhaustive-deps

  const grow = useGrowing(list.length, 25);

  // The English half of names like "LuKa | لوكا", so the title stays short.
  const name = seedTrack?.title || (artist?.name || '').split('|')[0].trim() || artist?.name || '';
  const title = mixParam ? t('mixTitle', { name }) : t('radioTitle', { name });
  const nearArtists = (near || []).map((id) => catalog.artists.find((a) => a.id === id)).filter(Boolean) as typeof catalog.artists;
  const inIt = [artist, ...nearArtists].filter(Boolean).slice(0, 3).map((a) => a!.name);
  const tint = seedTrack?.color || list.find((x) => x.color)?.color || '#9a6a52';
  // Whole circles inside the screen: the middle one in front, the two close artists half behind it.
  const mid = Math.min(width * 0.5, 260);
  const side = mid * 0.62;
  const sideX = width / 2 - mid / 2 - side * 0.15 - side / 2;
  const playingHere = list.some((x) => x.id === player.current?.id);

  const save = async () => {
    if (!account.listener) { router.push('/account'); return; }
    setSaving(true);
    try {
      const made = await account.createPlaylist(title);
      for (const x of list.slice(0, 50)) await account.addToPlaylist(made.id, x.id);
      Alert.alert(title, t('savedRadio'));
    } catch { /* offline */ } finally { setSaving(false); }
  };

  return (
    <Page inTabs={false} top={false} pullColor={shade(tint, 0.05, '#ffffff')} onNearEnd={grow.more}>
      <LinearGradient colors={[shade(tint, 0.05, '#ffffff'), shade(tint, 0.35), colors.bg]} locations={[0, 0.7, 1]} style={{ paddingTop: insets.top + 8, paddingBottom: 18 }}>
        <View style={{ paddingHorizontal: 16, position: 'absolute', top: insets.top + 8, zIndex: 2, [rtl ? 'right' : 'left']: 0 }}>
          <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        </View>
        {/* Three round pictures: the song (or the artist) in the middle, artists close to it on the sides. */}
        <View style={{ height: mid + 12, marginTop: 56, alignItems: 'center', justifyContent: 'center' }}>
          {nearArtists[0] ? <Image source={{ uri: nearArtists[0].avatar || nearArtists[0].cover }} style={{ position: 'absolute', left: sideX, width: side, height: side, borderRadius: side / 2, opacity: 0.9 }} contentFit="cover" /> : null}
          {nearArtists[1] ? <Image source={{ uri: nearArtists[1].avatar || nearArtists[1].cover }} style={{ position: 'absolute', right: sideX, width: side, height: side, borderRadius: side / 2, opacity: 0.9 }} contentFit="cover" /> : null}
          <View style={{ width: mid, height: mid, borderRadius: mid / 2, overflow: 'hidden', borderWidth: 6, borderColor: shade(tint, 0.05, '#ffffff') }}>
            <Image source={{ uri: seedTrack?.cover || artist?.avatar || artist?.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          </View>
        </View>
        <T weight="bold" size={Math.max(30, Math.min(54, Math.floor((width * 1.6) / Math.max(8, title.length))))} numberOfLines={2} style={{ color: '#fff', paddingHorizontal: 16, marginTop: 18, letterSpacing: -1 }}>{title}</T>
      </LinearGradient>

      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        {inIt.length ? <T muted size={15}>{t('radioWith', { names: inIt.join(rtl ? '، ' : ', ') })}</T> : null}
        <View style={[row, { gap: 10 }]}>
          <Image source={require('../../assets/icon.png')} style={{ width: 26, height: 26, borderRadius: 13 }} />
          <T muted size={14}>{t('madeForYou')}</T>
        </View>
        <View style={[row, { gap: 22, marginTop: 4 }]}>
          {list[0] ? <Cover uri={list[0].cover} ratio={list[0].coverRatio} size={38} radius={6} /> : null}
          <Press haptic onPress={save} disabled={saving} hitSlop={10} scaleTo={0.85} accessibilityLabel={t('addToPlaylist')}><Icon name={saving ? 'hourglass-outline' : 'add-circle-outline'} size={30} color={colors.muted} /></Press>
          <View style={{ flex: 1 }} />
          <Press haptic onPress={() => list.length && player.playList(mixUp(list))} hitSlop={10} scaleTo={0.85}><Icon name="shuffle" size={28} color={colors.muted} /></Press>
          <Press haptic onPress={() => (playingHere ? player.toggle() : list.length && player.playList(list))} scaleTo={0.9}
            style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <PlayIcon playing={Boolean(playingHere && player.playing)} size={28} color={colors.accentText} />
          </Press>
        </View>
      </View>
      <View style={{ marginTop: 10 }}>
        {list.slice(0, grow.shown).map((x) => <TrackRow key={x.id} track={x} list={list} onMenu={(item) => menu.open(item)} />)}
      </View>
    </Page>
  );
}
