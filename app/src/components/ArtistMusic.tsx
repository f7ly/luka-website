// The ♫ tab on an artist's Waves profile: the trdds' covers with their records, one large and the next beside it, then the
// fans' waves the artist picked, then the other trdds with how many waves use each and its length.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, runOnJS, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { PlayButton, PlayIcon } from './Moving';
import { api, keepAnswer, peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { useHear } from '../lib/hear';
import { clock, warmTrack } from '../lib/player';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';
import { startWave } from '../lib/waveDraft';
import { handWaves, short, type Wave } from '../lib/waves';
import { useTrackMenu } from './TrackMenu';
import { Avatar, Icon, Press, RowPlace, T, tight, WholeCover } from './ui';
import { placeOf, useCoverSize } from '../lib/coverSize';
import { toast } from './WaveSheets';
import { WavePicture } from './VideoStill';

export type ArtistMusicData = { mine: boolean; pinned: number[]; fans: Wave[]; uses: Record<string, number>; made: number[]; /** Yours only: the trdds with a featured wave. */ featured?: number[]; seconds: Record<string, number> };
export const musicPath = (id: number) => '/api/app/w/music/' + id;
const NONE: ArtistMusicData = { mine: false, pinned: [], fans: [], uses: {}, made: [], seconds: {} };
const NEW_DAYS = 30;

/** "1 wave · 4:46" */
export const usedAndLong = (n: number, seconds: number, t: (k: any, v?: any) => string) => [n === 1 ? t('oneWaveWord') : t('nWavesWord', { n: short(n) }), seconds ? clock(seconds) : ''].filter(Boolean).join(' · ');
const isNew = (x: Track) => Date.now() - Date.parse(x.createdAt) < NEW_DAYS * 864e5;

const FRONT = 212, SMALL = 170 / FRONT, STEP = 289, PEEK = 59, DISC = FRONT * 0.94, SHELF = 12;
/** The front cover's room: whole whatever its shape, a video's wider than a square one is. */
const ROOM = { width: 256, height: FRONT };
/** A cover with its record half out of it; the record turns while it's heard. The next one waits smaller and dimmer beside it. */
function Sleeve({ track, i, at, state, rtl, onPress, onLongPress }: { track: Track; i: number; at: SharedValue<number>; state: string; rtl: boolean; onPress: () => void; onLongPress: () => void }) {
  const { t, colors } = useSettings(); const calm = useReducedMotion(); const way = rtl ? -1 : 1; const on = state === 'playing';
  const { width, height } = useCoverSize(track, ROOM); const k = height / FRONT;
  // The record is as high as its cover, and the same part of it looks out of any shape.
  const rest = width - DISC * k + PEEK * k - (DISC * (1 - k)) / 2;
  const turn = useSharedValue(0); const out = useSharedValue(0);
  useEffect(() => {
    out.value = withTiming(on ? 14 : 0, { duration: 420, easing: Easing.out(Easing.cubic) });
    if (on && !calm) turn.value = withRepeat(withTiming(turn.value + 360, { duration: 7000, easing: Easing.linear }), -1, false); else cancelAnimation(turn);
    return () => cancelAnimation(turn);
  }, [on, calm]); // eslint-disable-line react-hooks/exhaustive-deps
  const place = useAnimatedStyle(() => {
    const d = i - at.value; const far = Math.min(1, Math.abs(d));
    return { opacity: 1 - 0.45 * far, zIndex: far < 0.5 ? 2 : 1, transform: [{ translateX: way * d * (d < 0 ? STEP + 40 : STEP) }, { scale: 1 - (1 - SMALL) * far }] as any };
  });
  const disc = useAnimatedStyle(() => ({ transform: [{ translateX: way * (rest + out.value) }, { scale: k }, { rotate: turn.value % 360 + 'deg' }] as any }));
  const edge = rtl ? 'right' as const : 'left' as const;
  return (
    <Animated.View style={[{ position: 'absolute', top: 18, [edge]: 22, width, height: FRONT, justifyContent: 'center' }, place]}>
      <Animated.View style={[{ position: 'absolute', [edge]: 0, top: (FRONT - DISC) / 2, width: DISC, height: DISC, borderRadius: DISC / 2, backgroundColor: '#0c0c0d', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, disc]}>
        {RINGS.map((r) => <View key={r} style={{ position: 'absolute', width: r, height: r, borderRadius: r / 2, borderWidth: 1.4, borderColor: '#1d1d20' }} />)}
        <Image source={{ uri: track.cover }} style={{ width: 80, height: 80, borderRadius: 40 }} contentFit="cover" />
      </Animated.View>
      <Press onPress={onPress} onLongPress={onLongPress} scaleTo={0.98} accessibilityLabel={track.title + ', ' + t(state && state !== 'paused' ? 'pause' : 'play')} style={{ borderRadius: 24, boxShadow: colors.dark ? `${way * 8}px 0px 22px rgba(0,0,0,0.6)` : `${way * 3}px 3px 16px rgba(0,0,0,0.22)` } as any}>
        <WholeCover track={track} room={ROOM} radius={24} />
      </Press>
    </Animated.View>
  );
}
const RINGS = Array.from({ length: 16 }, (_, k) => DISC - 8 - k * 7);

function Song({ track, data, state, onHear, onMore }: { track: Track; data: ArtistMusicData; state: string; onHear: () => void; onMore: () => void }) {
  const { t, colors, rtl } = useSettings();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const n = data.uses[track.id] || 0; const { width, height } = useCoverSize(track, placeOf(58));
  return (
    <View style={{ flexDirection: dir, alignItems: 'center', gap: 13, minHeight: 76, paddingHorizontal: 14, paddingVertical: 6 }}>
      <Press song onPressIn={() => warmTrack(track)} onPress={onHear} accessibilityLabel={track.title + ', ' + t(state && state !== 'paused' ? 'pause' : 'play')}>
        <RowPlace><WholeCover track={track} room={placeOf(58)} radius={14} />
          <View style={{ position: 'absolute', width, height, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.12)' }}><PlayIcon playing={Boolean(state) && state !== 'paused'} size={21} color="#fff" /></View></RowPlace>
      </Press>
      <Press onPress={() => router.push({ pathname: '/sound', params: { id: String(track.id) } })} onLongPress={onMore} scaleTo={0.99} style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T weight="semi" size={17} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{track.title}</T>
        <T muted size={14} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{data.pinned.includes(track.id) ? <T weight="bold" size={14}>{t('pinnedWord')}{'  '}</T> : null}{isNew(track) ? <T weight="bold" size={14}>{t('newWord')}{'  '}</T> : null}{usedAndLong(n, data.seconds[track.id] || 0, t)}</T>
      </Press>
      <Press onPress={onMore} hitSlop={12} accessibilityLabel={t('more')}><Icon name="w-more" size={24} color={colors.muted} /></Press>
    </View>
  );
}

export function ArtistMusic({ id, rows }: { id: number; /** How many trdds are drawn; the page asks for more as you near its end. */ rows: number }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const path = musicPath(id);
  const hear = useHear();
  const [data, setData] = useState<ArtistMusicData | null>(peek<ArtistMusicData>(path, account.token) || null);
  const [open, setOpen] = useState(false);
  const menu = useTrackMenu();
  const load = useCallback(() => { api<ArtistMusicData>(path, { token: account.token }).then(setData).catch(() => {}); }, [path, account.token]);
  // The trdds are in the phone already: no answer for a while (no network), and they show without the rest.
  const [late, setLate] = useState(false);
  useEffect(() => { const x = setTimeout(() => setLate(true), 3000); return () => clearTimeout(x); }, []);
  useEffect(load, [load]);
  useFresh(load);
  const d = data || NONE;
  const songs = useMemo(() => {
    const at = (x: Track) => { const i = d.pinned.indexOf(x.id); return i < 0 ? 99 : i; };
    return [...catalog.songsOf(id)].sort((a, b) => at(a) - at(b) || String(b.createdAt).localeCompare(String(a.createdAt)) || b.id - a.id);
  }, [catalog, id, d.pinned]);
  // The first ones are ready before they're tapped.
  useEffect(() => { const x = setTimeout(() => songs.slice(0, 5).forEach(warmTrack), 600); return () => clearTimeout(x); }, [id, songs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const pin = async (track: number, on: boolean) => {
    if (!data) return;
    const next = { ...data, pinned: on ? [track, ...data.pinned] : data.pinned.filter((x) => x !== track) };
    if (on && data.pinned.length >= 3) { toast(t('pinThree')); return; }
    setData(next); keepAnswer(path, account.token, next);
    try { await api(path + '/pin', { method: 'PUT', token: account.token, body: { trackId: track, on } }); } catch (e: any) { toast(e?.message || t('somethingWrong')); load(); }
  };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const pick = () => router.push({ pathname: '/fan-spotlight' as any, params: { id: String(id) } });
  // Which one stands in front: kept by its own number, so a pin moving the others doesn't change it.
  const shelf = songs.slice(0, SHELF); const [frontId, setFront] = useState(0); const front = Math.max(0, shelf.findIndex((x) => x.id === frontId)); const now = shelf[front];
  const at = useSharedValue(front); const from = useSharedValue(0);
  useEffect(() => { if (Math.round(at.value) !== front) at.value = front; }, [front]); // eslint-disable-line react-hooks/exhaustive-deps
  const arrive = (i: number) => { const to = shelf[i]; if (!to || to.id === now?.id) return; setFront(to.id); const was = hear.stateOf(now.id); if (was && was !== 'paused') hear.toggle(to); };
  const arriveRef = useRef(arrive); arriveRef.current = arrive; const last = shelf.length - 1;
  const goTo = (i: number) => { at.value = withTiming(i, { duration: 320, easing: Easing.out(Easing.cubic) }); arrive(i); };
  const swipe = useMemo(() => {
    const land = (i: number) => arriveRef.current(i); const way = rtl ? 1 : -1;
    // Past the first or the last cover the swipe is the page's own.
    const right = rtl ? front < last : front > 0, left = rtl ? front > 0 : front < last;
    return Gesture.Pan().enabled(right || left).activeOffsetX([left ? -10 : -9999, right ? 10 : 9999]).failOffsetX([left ? -9999 : -10, right ? 9999 : 10]).failOffsetY([-14, 14])
      .onStart(() => { from.value = at.value; })
      .onUpdate((e) => { const v = from.value + (way * e.translationX) / STEP; at.value = v < 0 ? v * 0.3 : v > last ? last + (v - last) * 0.3 : v; })
      .onEnd((e) => { const to = Math.max(0, Math.min(last, Math.round(at.value + (way * e.velocityX) / 1400))); at.value = withTiming(to, { duration: 300, easing: Easing.out(Easing.cubic) }); runOnJS(land)(to); });
  }, [rtl, last, front]); // eslint-disable-line react-hooks/exhaustive-deps
  const signed = (go: () => void) => () => (account.token ? go() : router.push('/account'));
  // No featured wave on its sound page yet: the artist adds one from here.
  const missing = (x: Track) => d.mine && !(d.featured || []).includes(x.id);
  const itsWaves = (x: Track) => (missing(x) ? router.push({ pathname: '/featured-wave' as any, params: { artist: String(x.artistId), track: String(x.id) } }) : router.push({ pathname: '/sound', params: { id: String(x.id) } }));
  const more = (x: Track) => { const pinned = d.pinned.includes(x.id); menu.open(x, { first: [
    { icon: 'videocam-outline', label: t('useSoundWord'), onPress: signed(() => startWave(router.push, { sound: String(x.id) })) },
    { icon: 'w-clip', label: t(missing(x) ? 'featuredAdd' : 'seeItsWaves'), onPress: () => itsWaves(x) },
    ...(d.mine ? [{ icon: pinned ? 'w-pin-on' : 'w-pin', label: t(pinned ? 'unpinTrdd' : 'pinTrdd'), onPress: () => { pin(x.id, !pinned); } }] : []),
  ] }); };
  // A long name takes smaller letters and a second line, never ones too small to read.
  const long = now?.title.length || 0; const size = long <= 11 ? 31 : long <= 15 ? 26 : 19;
  const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  // The first time: nothing half there.
  if (!data && !late) return <ActivityIndicator color={colors.muted} style={{ marginTop: 90 }} />;
  if (!now) return catalog.loading ? <ActivityIndicator color={colors.muted} style={{ marginTop: 90 }} /> : <T muted style={{ textAlign: 'center', marginTop: 90 }}>{t('noTrddsYet')}</T>;
  const state = hear.stateOf(now.id); const pinned = d.pinned.includes(now.id);
  return (
    <View style={{ paddingTop: 14 }}>
      <GestureDetector gesture={swipe} touchAction="pan-y">
        <View collapsable={false} style={{ height: FRONT + 44, marginTop: -18, marginBottom: -26, paddingTop: 18, overflow: 'hidden' }}>
          {shelf.map((x, i) => (Math.abs(i - front) > 2 ? null : <Sleeve key={x.id} track={x} i={i} at={at} state={hear.stateOf(x.id)} rtl={rtl} onPress={() => (i === front ? hear.toggle(x) : goTo(i))} onLongPress={() => more(x)} />))}
        </View>
      </GestureDetector>
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 19, paddingTop: 15, paddingHorizontal: 18 }}>
        <Press onPress={() => router.push({ pathname: '/sound', params: { id: String(now.id) } })} scaleTo={0.99} style={{ flex: 1, minWidth: 0 }}>
          <T weight="bold" size={size} numberOfLines={size > 25 ? 1 : 2} style={{ lineHeight: Math.round(size * 1.25), ...side, letterSpacing: tight(now.title, -size * 0.045) }}>{now.title}</T>
          <T muted size={14.5} numberOfLines={1} style={side}>{pinned ? <T weight="bold" size={14.5}>{t('pinnedWord')}{'  '}</T> : null}{isNew(now) ? <T weight="bold" size={14.5}>{t('newWord')}{'  '}</T> : null}{usedAndLong(d.uses[now.id] || 0, d.seconds[now.id] || 0, t)}</T>
        </Press>
        <Press onPress={() => itsWaves(now)} hitSlop={9} accessibilityLabel={t(missing(now) ? 'featuredAdd' : 'seeItsWaves')}><Icon name="w-clip" size={25} />
          {missing(now) ? <View style={{ position: 'absolute', right: -4, bottom: -3, width: 14, height: 14, borderRadius: 7, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-plus-b" size={10} color={colors.solidText} /></View> : null}
        </Press>
        {d.mine ? <Press onPress={() => pin(now.id, !pinned)} hitSlop={9} accessibilityLabel={t(pinned ? 'unpinTrdd' : 'pinTrdd')}><Icon name={pinned ? 'w-pin-on' : 'w-pin'} size={25} /></Press>
          : <Press onPress={() => more(now)} hitSlop={9} accessibilityLabel={t('more')}><Icon name="w-more" size={25} /></Press>}
        <PlayButton playing={Boolean(state) && state !== 'paused'} size={29} color={colors.solidText} onPress={() => hear.toggle(now)} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }} />
      </View>
      {d.mine || d.fans.length ? (
        <View style={{ marginTop: 16, marginHorizontal: 14, marginBottom: 5, borderRadius: 21, backgroundColor: colors.raised, overflow: 'hidden' }}>
          <Press onPress={() => (d.mine && !d.fans.length ? pick() : setOpen(!open))} scaleTo={0.985} accessibilityLabel={t('fanSpotlight')} accessibilityState={{ expanded: open }} style={{ height: 58, paddingHorizontal: 15, gap: 11, flexDirection: dir, alignItems: 'center' }}>
            {d.fans.length ? <View style={{ flexDirection: dir }}>{[...new Map(d.fans.map((w) => [w.author.id, w.author])).values()].slice(0, 3).map((p, k) => <View key={p.id} style={{ borderRadius: 18, borderWidth: 2.5, borderColor: colors.raised, ...(k ? { [rtl ? 'marginRight' : 'marginLeft']: -11 } : {}) }}><Avatar name={p.name} uri={p.avatar || undefined} size={27} /></View>)}</View> : <Icon name="w-plus" size={22} />}
            <T weight="semi" size={16.5} numberOfLines={1} style={{ flex: 1, ...side }}>{t('fanSpotlight')}</T>
            <View style={{ transform: [{ rotate: open ? (rtl ? '-90deg' : '90deg') : '0deg' }] }}><Icon name="w-next" flip size={19} color={colors.muted} /></View>
          </Press>
          {open ? <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8, paddingHorizontal: 14, paddingBottom: 14 }}>
            {d.fans.map((w) => (
              <Press key={w.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id), list: 'hand:' + handWaves(d.fans) } })} style={{ width: 72, height: 96, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.bg }}>
                <WavePicture wave={w} fade={150} />
                <View style={{ position: 'absolute', left: 6, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 2 }}><Icon name="w-play-line" size={11} color="#fff" /><T weight="bold" size={11} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{short(w.views)}</T></View>
              </Press>
            ))}
            {d.mine ? <Press onPress={pick} accessibilityLabel={t('fanSpotlight')} style={{ width: 72, height: 96, borderRadius: 14, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-plus" size={26} color={colors.muted} /></Press> : null}
          </View> : null}
        </View>
      ) : <View style={{ height: 14 }} />}
      {songs.slice(1, rows).map((x) => <Song key={x.id} track={x} data={d} state={hear.stateOf(x.id)} onHear={() => hear.toggle(x)} onMore={() => more(x)} />)}
    </View>
  );
}
