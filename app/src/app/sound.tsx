// A sound: its cover in a circle with who made it, its name, how many waves use it, Playlist and Save, those waves (the artist's
// pick first), and at the foot Post to Story and Use sound. A page of the app's, or a sheet over the wave it's heard in.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { Extrapolation, FadeOut, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { PlayButton } from '../components/Moving';
import { shareTrack } from '../components/ShareSheet';
import { useTrackMenu } from '../components/TrackMenu';
import { openSaved } from '../components/WaveActions';
import { Avatar, Icon, Press, T, tight, VerifiedBadge } from '../components/ui';
import { WaveTiles } from '../components/WaveGrid';
import { useAccount } from '../lib/account';
import { ApiError, peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { useFresh } from '../lib/fresh';
import { useHear } from '../lib/hear';
import { originalOf, originalTrack } from '../lib/originals';
import { usePlayer, warmTrack } from '../lib/player';
import { useSettings } from '../lib/settings';
import { startWave } from '../lib/waveDraft';
import { listOf, saveSound, short, soundsList, type SoundWaves, type Sounds } from '../lib/waves';

/** How tall a tile is for its width, and the line between two. */
const SHAPE = 1.323, GAP = 1;
const FACE = 93;

export default function SoundPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SoundView id={id} onBack={goBack} />;
}

/** What a sound shows, for its page and its sheet. `given`: what the wave it was opened from already knows of it. */
export function useSound(id: number, { given, face, sheet, cover }: { given?: Track; face?: string; sheet?: boolean; /** What stands over its cover, and what a tap there does. */ cover?: { over: React.ReactNode; onPress: () => void; label: string } } = {}) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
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
  const track = catalog.byId(Number(id)) || (own ? originalTrack(original) : undefined) || given;
  useEffect(() => { if (track && track.id > 0) warmTrack(track); }, [track?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const cell = { width: (width - GAP * 2) / 3, height: (width - GAP * 2) / 3 * SHAPE, backgroundColor: sheet ? colors.inSheet : colors.raised };
  // Saved just now: where they all are, for a moment under the button.
  const [tip, setTip] = useState(false); const hides = useRef<any>(null); useEffect(() => () => clearTimeout(hides.current), []);
  const back = sheet ? colors.sheet : colors.page; const pill = sheet ? colors.inSheet : colors.raised;
  const artist = track ? catalog.artistOf(track) : null; const title = !track ? '' : own ? t('soundOf', { name: track.title }) : track.title;
  const signed = (go: () => void) => () => (account.token ? go() : router.push('/account'));
  const toArtist = () => { if (!own) { if (track?.artistId) router.push({ pathname: '/wave-profile', params: { kind: 'artist', id: String(track.artistId) } }); return; } if (original) router.push({ pathname: '/wave', params: { id: String(original.waveId) } }); };
  const pick = () => router.push({ pathname: '/featured-wave' as any, params: { artist: String(track?.artistId), track: String(id) } });
  // (Waves quiets the music while it's the page you're on.)
  const whole = () => { if (!track) return; router.push('/player'); setTimeout(() => player.playList([track], track.id), 350); };
  const save = signed(() => { const to = !saved; setSaved(to); saveSound(Number(id), to, account.token); clearTimeout(hides.current); setTip(to); if (to) hides.current = setTimeout(() => setTip(false), 2200); });
  const action = (icon: any, label: string, onPress: () => void) => (
    <Press haptic onPress={onPress} scaleTo={0.97} accessibilityLabel={label} style={{ flex: 1, height: 36, borderRadius: 18, paddingHorizontal: 10, backgroundColor: pill, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 6 }}><Icon name={icon} size={18} /><T weight="medium" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{label}</T></Press>
  );
  const picture = track?.cover || face || ''; const count = data ? (data.count === 1 ? t('oneWaveWord') : t('nWavesWord', { n: short(data.count) })) : '';
  const head = !track ? null : (
    <View style={{ zIndex: 2, paddingBottom: 20 }}>
      <View style={{ width: FACE, height: FACE, alignSelf: 'center' }}>
        <Press song onPress={cover ? cover.onPress : whole} scaleTo={0.97} accessibilityLabel={cover?.label || t('fullTrdd')} style={{ width: FACE, height: FACE, borderRadius: FACE / 2, overflow: 'hidden', backgroundColor: pill, alignItems: 'center', justifyContent: 'center' }}>
          {picture ? <Image source={{ uri: picture }} style={{ position: 'absolute', width: FACE, height: FACE }} contentFit="cover" transition={150} /> : <Icon name="w-song" size={38} color={colors.muted} />}
          {cover?.over}
        </Press>
        {!own && artist ? <Press onPress={toArtist} hitSlop={6} scaleTo={0.9} accessibilityLabel={artist.name} style={{ position: 'absolute', right: 2, bottom: 2, padding: 1.5, borderRadius: 14, backgroundColor: back }}><Avatar name={artist.name} uri={artist.avatar || undefined} size={22} /></Press> : null}
      </View>
      <Press onPress={own ? toArtist : whole} scaleTo={0.99} accessibilityLabel={own ? title : title + ', ' + t('fullTrdd')} style={{ marginTop: 12, paddingHorizontal: 44 }}><T weight="bold" size={20} numberOfLines={2} accessibilityRole="header" style={{ textAlign: 'center', lineHeight: 27, letterSpacing: tight(title, -0.4) }}>{title}</T></Press>
      <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'center', height: 20, marginTop: 2, paddingHorizontal: 24 }}>
        {!own && artist ? <Press onPress={toArtist} hitSlop={8} scaleTo={0.98} accessibilityLabel={artist.name} style={{ flexShrink: 1, flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="medium" size={13.5} numberOfLines={1} style={{ flexShrink: 1, color: colors.muted }}>{artist.name}</T>{artist.verified ? <VerifiedBadge page={artist} tone={artist.verified} size={13} owner={artist.owner} /> : null}</Press> : null}
        {!own && artist?.name && count ? <View style={{ width: 1, height: 10, marginHorizontal: 8, backgroundColor: colors.muted, opacity: 0.6 }} /> : null}
        <T weight="medium" size={13.5} style={{ color: colors.muted }}>{count || ' '}</T>
      </View>
      <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 16, marginTop: 10 }}>
        {own ? null : action('w-playlist-add', t('addToPlaylist'), signed(() => menu.open(track, { picking: true })))}
        {action(saved ? 'w-save-on' : 'w-save', t(saved ? 'soundSaved' : 'saveShort'), save)}
      </View>
      {tip ? (
        <Animated.View entering={ZoomIn.duration(170)} exiting={FadeOut.duration(150)} style={{ position: 'absolute', bottom: -30, height: 40, zIndex: 3, left: 12, right: 12, alignItems: own ? 'center' : rtl ? 'flex-start' : 'flex-end' } as any} pointerEvents="box-none">
          <View style={{ position: 'absolute', top: -5, width: 12, height: 12, borderRadius: 2, backgroundColor: colors.solid, transform: [{ rotate: '45deg' }], ...(own ? {} : { [rtl ? 'left' : 'right']: (width - 40) / 4 + 16 - 12 - 6 }) } as any} />
          <Press onPress={() => { setTip(false); openSaved(account.listener, 'sounds'); }} accessibilityLabel={t('viewSavedSounds')} style={{ height: 40, borderRadius: 8, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', gap: 5, backgroundColor: colors.solid }}><T weight="semi" size={14} numberOfLines={1} style={{ color: colors.solidText }}>{t('viewSavedSounds')}</T><Icon name="chevron-forward" size={13} flip color={colors.solidText} /></Press>
        </Animated.View>
      ) : null}
    </View>
  );
  const adder = data?.mine && !data.featured ? (
    <Press onPress={pick} scaleTo={0.97} style={[cell, { alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 }]}><Icon name="w-plus-b" size={27} /><T weight="semi" size={13.5} style={{ textAlign: 'center' }}>{t('featuredAdd')}</T></Press>
  ) : null;
  const label = data?.featured ? { id: data.featured, label: t('labelArtist'), onEdit: data.mine ? pick : undefined } : own ? { id: -Number(id), label: t('originalTag') } : undefined;
  const grid = !data ? <ActivityIndicator color={colors.muted} style={{ marginTop: 60 }} />
    : waves.length || adder ? <WaveTiles waves={waves} list={`sound:${id}`} width={width} gap={GAP} shape={SHAPE} plain first={adder} tag={label} />
    : <T muted style={{ textAlign: 'center', marginTop: 40, paddingHorizontal: 30 }}>{t('beFirstWave')}</T>;
  const canUse = !own || Boolean(originalOf(Number(id))?.open);
  const big = (main: boolean, label: string, onPress: () => void, before: React.ReactNode) => (
    <Press haptic onPress={onPress} scaleTo={0.97} accessibilityLabel={label} style={{ flex: 1, height: 52, borderRadius: 26, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: main ? colors.solid : pill }}>{before}<T weight="semi" size={17} numberOfLines={1} style={{ flexShrink: 1, color: main ? colors.solidText : colors.text }}>{label}</T></Press>
  );
  const me = account.listener;
  const foot = !track || !canUse ? null : (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 6, flexDirection: dir, gap: 8 }}>
      {own ? null : big(false, t('postToStory'), signed(() => router.push({ pathname: '/story-create', params: { song: String(id) } })), me ? <View style={{ borderWidth: 1.5, borderColor: colors.text, borderRadius: 14, padding: 1.5 }}><Avatar name={me.name} uri={me.avatar || undefined} size={20} /></View> : <Icon name="w-plus-b" size={19} />)}
      {big(true, t('useSoundWord'), signed(() => startWave(router.push, { sound: String(id) })), <Icon name="w-video" size={21} color={colors.solidText} />)}
    </View>
  );
  /** Under the last row: clear of the buttons. */ const under = insets.bottom + 6 + 52 + 14;
  const share = own || !track ? null : () => shareTrack(track);
  return { track, own, title, known: Boolean(data), head, grid, foot, under, share };
}

/** The page itself: a page of the app's, or over the story whose song it is. */
export function SoundView({ id, onBack }: { id: string; onBack: () => void }) {
  const { t, colors, rtl } = useSettings(); const insets = useSafeAreaInsets(); const catalog = useCatalog(); const hear = useHear();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const top = insets.top + 4;
  const state = hear.stateOf(Number(id)); const now = useRef<Track | undefined>(undefined);
  const heard = () => { if (now.current) hear.toggle(now.current); };
  const sound = useSound(Number(id), { cover: { onPress: heard, label: t(state && state !== 'paused' ? 'pause' : 'play'), over: <PlayButton playing={Boolean(state) && state !== 'paused'} size={20} color="#fff" onPress={heard} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }} /> } });
  now.current = sound.track;
  const y = useSharedValue(0); const onScroll = useAnimatedScrollHandler((e) => { y.value = e.contentOffset.y; });
  const bar = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [96, 128], [0, 1], Extrapolation.CLAMP) }));
  const round = (icon: any, label: string, onPress: () => void) => <Press onPress={onPress} hitSlop={8} scaleTo={0.9} accessibilityLabel={label} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={25} flip /></Press>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {sound.track ? (
        <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: top + 24, paddingBottom: sound.foot ? sound.under : insets.bottom }}>
          {sound.head}{sound.grid}
        </Animated.ScrollView>
      ) : sound.known && !catalog.loading ? <T muted style={{ textAlign: 'center', marginTop: top + 160 }}>{t('noTrddsYet')}</T> : <ActivityIndicator color={colors.muted} style={{ marginTop: top + 160 }} />}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: top + 44, paddingTop: top, paddingHorizontal: 62, backgroundColor: colors.page, justifyContent: 'center' }, bar]}><T weight="bold" size={17} numberOfLines={1} style={{ textAlign: 'center' }}>{sound.title}</T></Animated.View>
      <View pointerEvents="box-none" style={{ position: 'absolute', top, left: 8, right: 8, flexDirection: dir, justifyContent: 'space-between' }}>
        {round('w-back', t('back'), onBack)}{sound.share ? round('w-share', t('share'), sound.share) : null}
      </View>
      {sound.foot}
    </View>
  );
}
