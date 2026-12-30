// A trdd's sound page: its cover fills the top and fades into the page under its name, then the artist with play beside them,
// Save and Playlist, how many waves use it and its length, those waves (the artist's pick first), Full trdd and Use sound.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { PlayButton } from '../components/Moving';
import { shareTrack } from '../components/ShareSheet';
import { useTrackMenu } from '../components/TrackMenu';
import { usedAndLong } from '../components/ArtistMusic';
import { MainButton } from '../components/kit';
import { Avatar, Icon, Press, T, tight, VerifiedBadge } from '../components/ui';
import { WaveTiles } from '../components/WaveGrid';
import { useAccount } from '../lib/account';
import { ApiError, peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useFresh } from '../lib/fresh';
import { useHear } from '../lib/hear';
import { originalOf, originalTrack } from '../lib/originals';
import { useCoverSize } from '../lib/coverSize';
import { usePlayer, warmTrack } from '../lib/player';
import { clear } from '../lib/themes';
import { useSettings } from '../lib/settings';
import { startWave } from '../lib/waveDraft';
import { listOf, saveSound, soundsList, type SoundWaves, type Sounds } from '../lib/waves';

const GAP = 2;

export default function SoundPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SoundView id={id} onBack={goBack} />;
}
/** The page itself: a page of the app's, or over the story whose song it is. */
export function SoundView({ id, onBack }: { id: string; onBack: () => void }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
  const hear = useHear();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const own = Number(id) < 0;
  const path = own ? `/api/app/w/original/${-Number(id)}` : `/api/app/w/sound/${Number(id)}`;
  const [data, setData] = useState<SoundWaves | null>(peek<SoundWaves>(path, account.token) || null);
  const [saved, setSaved] = useState(Boolean(peek<Sounds>('/api/app/w/sounds', account.token)?.saved.includes(Number(id))));
  const load = () => listOf('sound', Number(id), account.token).then(setData);
  // No answer yet: asked again by itself.
  useEffect(() => {
    let on = true; let timer: any;
    const ask = () => load().catch((e) => { if (!on) return; if (e instanceof ApiError && e.status === 404) setData((d) => d || { waves: [], count: 0 } as SoundWaves); else timer = setTimeout(ask, 4000); });
    if (Number(id)) ask(); else setData({ waves: [], count: 0 } as SoundWaves);
    if (account.token) soundsList(account.token).then((r) => { if (on) setSaved(r.saved.includes(Number(id))); }).catch(() => {});
    return () => { on = false; clearTimeout(timer); };
  }, [id, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(() => { if (Number(id)) load().catch(() => {}); });
  const waves = data?.waves || [];
  // An original sound opened from a link: known once its waves have come.
  const original = own ? waves.find((w) => w.original?.waveId === -Number(id))?.original || originalOf(Number(id)) : undefined;
  const track = catalog.byId(Number(id)) || (own ? originalTrack(original) : undefined);
  useEffect(() => { if (track && track.id > 0) warmTrack(track); }, [track?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const w = (width - GAP * 2) / 3; const cell = { width: w, height: w * 1.364, backgroundColor: colors.raised };
  const y = useSharedValue(0); const onScroll = useAnimatedScrollHandler((e) => { y.value = e.contentOffset.y; });
  // The cover's own shape, side to side: a video's is lower, an upright one stops at a square.
  const { shape } = useCoverSize(track || {}, { width, height: width }); const TALL = Math.min(width, Math.round(width / shape)); const top = insets.top + 4;
  const stretch = useAnimatedStyle(() => ({ transform: [{ translateY: Math.min(0, y.value) }, { scale: y.value < 0 ? 1 - y.value / TALL : 1 }] as any }));
  const bar = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [TALL * 0.55, TALL * 0.68], [0, 1], Extrapolation.CLAMP) }));
  const round = (icon: any, label: string, onPress: () => void, flip?: boolean) => <Press onPress={onPress} hitSlop={6} scaleTo={0.9} accessibilityLabel={label} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.veil, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={22} flip={flip} /></Press>;
  const back = round('w-back', t('back'), onBack, true);
  if (!track) return <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: top, paddingHorizontal: 14 }}><View style={{ flexDirection: dir }}>{back}</View>{data && !catalog.loading ? <T muted style={{ textAlign: 'center', marginTop: 120 }}>{t('noTrddsYet')}</T> : <ActivityIndicator color={colors.muted} style={{ marginTop: 120 }} />}</View>;
  const artist = catalog.artistOf(track); const title = own ? t('originalSound') : track.title;
  const state = hear.stateOf(track.id);
  const signed = (go: () => void) => () => (account.token ? go() : router.push('/account'));
  const toArtist = () => { if (!own) { if (track.artistId) router.push({ pathname: '/wave-profile', params: { kind: 'artist', id: String(track.artistId) } }); return; } if (original) router.push({ pathname: '/wave', params: { id: String(original.waveId) } }); };
  const pick = () => router.push({ pathname: '/featured-wave' as any, params: { artist: String(track.artistId), track: String(track.id) } });
  const adder = data?.mine && !data.featured ? (
    <Press onPress={pick} scaleTo={0.97} style={[cell, { alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 }]}><Icon name="w-plus-b" size={27} /><T weight="semi" size={13.5} style={{ textAlign: 'center' }}>{t('featuredAdd')}</T></Press>
  ) : null;
  const canUse = !own || Boolean(originalOf(track.id)?.open);
  // A long name takes smaller letters and a second line, never a cut in the middle of a word.
  const size = title.length <= 9 ? 62 : title.length <= 14 ? 46 : title.length <= 24 ? 38 : title.length <= 50 ? 30 : 23; const wide = TALL < width * 0.8;
  const blank = (k: number) => <View key={'b' + k} style={[cell, { opacity: 0.45 }]} />;
  const word = (icon: any, label: string, onPress: () => void) => <Press onPress={onPress} hitSlop={10} scaleTo={0.95} style={{ flexDirection: dir, alignItems: 'center', gap: 7 }}><Icon name={icon} size={22} /><T weight="semi" size={15}>{label}</T></Press>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: TALL, backgroundColor: colors.raised }, stretch]}>
          {track.cover ? <Image source={{ uri: track.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-song" size={90} color={colors.faint} /></View>}
          <LinearGradient colors={[colors.dark ? 'rgba(0,0,0,0.38)' : 'rgba(255,255,255,0.35)', clear(colors.bg, 0)]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: TALL * 0.26 }} />
          <LinearGradient colors={[clear(colors.bg, 0), clear(colors.bg, 0.72), colors.bg]} locations={[0, 0.6, 1]} style={{ position: 'absolute', top: TALL * (wide ? 0.62 : 0.44), left: 0, right: 0, bottom: -1 }} />
        </Animated.View>
        <View style={{ minHeight: wide ? TALL + 46 : TALL - 54, paddingTop: top + 60, justifyContent: 'flex-end', paddingHorizontal: 17 }}>
          <T weight="bold" size={size} numberOfLines={size > 40 ? 1 : size > 25 ? 2 : 3} adjustsFontSizeToFit={size > 40} minimumFontScale={0.6} accessibilityRole="header" style={{ lineHeight: Math.round(size * (/[\u0600-\u06ff]/.test(title) ? 1.35 : size > 30 ? 1.06 : 1.16)), textAlign: rtl ? 'right' : 'left', letterSpacing: tight(title, -size * 0.055) }}>{title}</T>
        </View>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingHorizontal: 17, marginTop: 7 }}>
          <Press onPress={toArtist} scaleTo={0.99} style={{ flex: 1, minWidth: 0, flexDirection: dir, alignItems: 'center', gap: 7 }}>
            <Avatar name={own ? track.title : artist.name} uri={(own ? '' : artist.avatar) || undefined} size={24} /><T weight="semi" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{own ? track.title : artist.name}</T>{!own && artist.verified ? <VerifiedBadge page={artist} tone={artist.verified} size={17} owner={artist.owner} /> : null}
          </Press>
          <PlayButton playing={Boolean(state) && state !== 'paused'} size={31} color={colors.solidText} onPress={() => hear.toggle(track)} style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }} />
        </View>
        <View style={{ flexDirection: dir, flexWrap: 'wrap', alignItems: 'center', columnGap: 21, rowGap: 10, paddingHorizontal: 17, marginTop: 17, minHeight: 23 }}>
          {word(saved ? 'w-save-on' : 'w-save', t(saved ? 'soundSaved' : 'saveShort'), signed(() => { setSaved(!saved); saveSound(track.id, !saved, account.token); }))}
          {own ? null : word('w-playlist-add', t('playlistShort'), signed(() => menu.open(track, { picking: true })))}
          <T muted weight="semi" size={15}>{data ? usedAndLong(data.count, data.seconds || 0, t) : ' '}</T>
        </View>
        <View style={{ marginTop: 26 }}>
          {!data ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>{Array.from({ length: 6 }, (_, i) => <View key={i} style={[cell, { opacity: 0.7 }]} />)}</View>
            : waves.length ? <WaveTiles waves={waves} list={`sound:${track.id}`} width={width} gap={GAP} first={adder} tag={data.featured ? { id: data.featured, label: t('labelArtist'), onEdit: data.mine ? pick : undefined } : undefined} />
            : adder ? <View style={{ flexDirection: dir, gap: GAP }}>{adder}{blank(1)}{blank(2)}</View>
            : <T muted style={{ textAlign: 'center', marginTop: 30, paddingHorizontal: 30 }}>{t('beFirstWave')}</T>}
        </View>
      </Animated.ScrollView>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: top + 50, paddingTop: top, paddingHorizontal: 118, backgroundColor: colors.bg, justifyContent: 'center' }, bar]}><T weight="bold" size={17} numberOfLines={1} style={{ textAlign: 'center' }}>{title}</T></Animated.View>
      <View pointerEvents="box-none" style={{ position: 'absolute', top, left: 14, right: 14, flexDirection: dir, alignItems: 'center', gap: 9 }}>
        {back}<View pointerEvents="none" style={{ flex: 1 }} />
        {round('w-search', t('search'), () => router.push({ pathname: '/wave-search', params: { q: own ? track.title : `${track.title} ${artist.name}` } }))}
        {own ? null : round('w-share-on', t('share'), () => shareTrack(track), true)}
      </View>
      {own && !canUse ? null : <View style={{ position: 'absolute', left: 14, right: 14, bottom: insets.bottom + 6, flexDirection: dir, gap: 9 }}>
        {own ? null : <View style={{ flex: 1 }}><MainButton icon="w-headphones" label={t('fullTrdd')} onPress={() => { hear.stop(); player.playList([track], track.id); router.push('/player'); }} style={{ height: 56, borderRadius: 28, paddingHorizontal: 10 }} /></View>}
        <View style={{ flex: 1 }}><MainButton icon="w-video" label={t('useSoundWord')} onPress={signed(() => startWave(router.push, { sound: String(track.id) }))} style={{ height: 56, borderRadius: 28, paddingHorizontal: 10 }} /></View>
      </View>}
    </View>
  );
}
