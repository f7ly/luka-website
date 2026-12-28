// What was made in the chat's camera, opened like a story: it rises from the bottom, a line on top for each one, whose it
// is, and under it a place to answer or react. They play one after another and it closes after the last; a kept one
// opened in its chat plays round.
import { ClockOver } from '../lib/clock';
import { useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Modal, Platform, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useQuietAway } from '../lib/awake';
import { useCatalog } from '../lib/catalog';
import { cachedFile, forgetFile } from '../lib/mediaCache';
import { aheadOf, bringAhead, openShot, shotClosed } from '../lib/momentAhead';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { ago, type Msg } from '../lib/social';
import { apart } from '../lib/words';
import { SHADE } from './EditorSheets';
import { KeyboardSpace } from './KeyboardSpace';
import { SharpImage } from './SharpImage';
import { placedBox, StoryBackdrop, storyFrame } from './StoryLayers';
import { FilterTint } from './WaveLook';
import { toast, ToastHost } from './WaveSheets';
import { Avatar, Glass, Icon, Press, T } from './ui';

export type Made = Pick<NonNullable<Msg['media']>, 'kind' | 'url' | 'poster' | 'w' | 'h' | 'seconds' | 'over' | 'filter' | 'layout' | 'track' | 'muted'>;
type Who = { id: number; name: string; avatar?: string | null };
/** `made` left out: it can be looked at once, and is asked for when its turn comes. */
type Shot = { id: number; at?: string; once?: boolean; made?: Made };
export type Run = { /** Who made them; none: nothing to answer. */ person?: Who | null; shots: Shot[]; /** Plays round instead of ending. */ round?: boolean };
/** Needs this viewer: there's more to it than the file. */
export const isMade = (m: Msg['media']) => Boolean(m && (m.over || m.filter || m.layout || m.track || m.muted));

const BAR = 44; const FIRST = ['❤️', '😂', '😮']; const MORE = ['😍', '😢', '🔥', '👏', '👍', '🎉', '💯'];
const FILL = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };

export function MomentView({ run, onClose, onCamera }: { run: Run | null; onClose: () => void; /** Answer with a picture. */ onCamera?: (p: Who) => void }) {
  if (!run) return null;
  return <Modal visible transparent animationType="none" onRequestClose={onClose}><ClockOver dark /><GestureHandlerRootView style={{ flex: 1 }}><Player run={run} onClose={onClose} onCamera={onCamera} /></GestureHandlerRootView></Modal>;
}

function Player({ run, onClose, onCamera }: { run: Run; onClose: () => void; onCamera?: (p: Who) => void }) {
  const insets = useSafeAreaInsets(); const win = useWindowDimensions(); const frame = storyFrame(win.width, win.height, insets); const below = win.height - frame.top - frame.h;
  const { t, rtl, font, colors } = useSettings(); const { token } = useAccount(); const music = usePlayer(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [i, setI] = useState(0); const shot = run.shots[i]; const [got, setGot] = useState<Record<number, Made>>({}); const made = shot.made || got[shot.id] || aheadOf(shot.id);
  const [held, setHeld] = useState(false); const [typing, setTyping] = useState(false); const [more, setMore] = useState(false); const [words, setWords] = useState('');
  const [flying, setFlying] = useState<{ e: string; n: number } | null>(null);
  const part = useSharedValue(0); const y = useSharedValue(win.height); const leaving = useRef(false); const here = useRef(true);
  const leave = (then?: () => void) => {
    if (leaving.current) return; leaving.current = true; Keyboard.dismiss();
    const over = () => { onClose(); if (then) setTimeout(then, 320); };
    y.value = withTiming(win.height, { duration: 220, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(over)(); });
  };
  const go = (n: number) => { if (n >= run.shots.length) { leave(); return; } cancelAnimation(part); part.value = 0; setMore(false); setI(n); };
  useEffect(() => { if (music.playing) music.hush(); y.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) }); return () => { here.current = false; run.shots.forEach((x) => { if (x.once) shotClosed(x.id); }); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // One that can be looked at once: here at once when it was brought ahead, and whose it is is told it's being looked at.
  const asked = useRef(new Set<number>()); const now = useRef(i); now.current = i;
  useEffect(() => {
    if (!run.person) return;
    // The next ones come while this one plays.
    bringAhead(run.person.id, run.shots.slice(i + 1, i + 3).map((x) => ({ id: x.id, media: x.made })), token).catch(() => {});
    if (shot.made || asked.current.has(shot.id)) return;
    asked.current.add(shot.id); const ahead = aheadOf(shot.id);
    openShot(run.person.id, shot.id, token).then((r) => { const x = ahead || r; if (here.current && x) setGot((l) => ({ ...l, [shot.id]: x })); })
      .catch((e: any) => { if (!here.current || now.current !== i) return; if (run.shots.length > 1 && i + 1 < run.shots.length) go(i + 1); else { toast(e?.message || t('somethingWrong')); setTimeout(() => { if (here.current) leave(); }, 1200); } });
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  // The one before, unless it was to be looked at once.
  const back = () => { if (i > 0 && !run.shots[i - 1].once) go(i - 1); };
  const tap = (x: number) => { if (typing || more) { Keyboard.dismiss(); setMore(false); return; } if (run.round) return; if (rtl ? x > win.width * 0.67 : x < win.width * 0.33) back(); else go(i + 1); };
  const pull = Gesture.Pan().enabled(!typing).activeOffsetY(14).failOffsetX([-24, 24])
    .onUpdate((e) => { y.value = Math.max(0, e.translationY); })
    .onEnd((e) => { if (e.translationY > 130 || e.velocityY > 900) runOnJS(leave)(); else y.value = withTiming(0, { duration: 180 }); });
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const ground = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, win.height], [1, 0], 'clamp') }));

  const who = run.person;
  const react = (e: string) => {
    if (!who) return; setMore(false); if (Platform.OS !== 'web') require('../lib/haptics').impactAsync().catch(() => {}); setFlying({ e, n: Date.now() });
    api(`/api/app/s/message/${shot.id}/react`, { method: 'POST', body: { emoji: e }, token }).catch((x: any) => toast(x?.message || t('somethingWrong')));
  };
  const send = () => {
    const body = words.trim(); if (!body || !who) return; setWords(''); Keyboard.dismiss();
    api(`/api/app/s/messages/${who.id}`, { method: 'POST', body: { body, reply_to: shot.id }, token }).then(() => toast(t('sentWord'))).catch((x: any) => { setWords((w) => w || body); toast(x?.message || t('somethingWrong')); });
  };
  const track = useCatalog().byId(made?.track || 0); const quiet = held && !typing;
  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={[FILL, { backgroundColor: '#000' }, ground]} />
      <Animated.View style={[{ flex: 1 }, rise]}>
        <GestureDetector gesture={pull}>
          <View style={{ position: 'absolute', top: frame.top, left: 0, width: frame.w, height: frame.h, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111' }}>
            {made ? <Moment key={shot.id} made={made} w={frame.w} h={frame.h} part={part} still={held || typing || more} round={run.round} onEnd={() => go(i + 1)} /> : <View style={[FILL, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color="#fff" /></View>}
            {typing || more ? <View pointerEvents="none" style={[FILL, { backgroundColor: 'rgba(0,0,0,0.5)' }]} /> : null}
            <Pressable accessibilityLabel={t('next')} onPress={(e) => tap(e.nativeEvent.pageX ?? win.width)} onLongPress={() => setHeld(true)} delayLongPress={180} onPressOut={() => setHeld(false)} style={FILL} />
            {quiet ? null : <>
              <View pointerEvents="none" style={{ position: 'absolute', top: 8, left: 8, right: 8, flexDirection: dir, gap: 4 }}>{run.shots.map((x, n) => <Line key={x.id} part={part} state={n < i ? 1 : n > i ? 0 : null} />)}</View>
              <View pointerEvents="box-none" style={{ position: 'absolute', top: 16, left: 12, right: 6, height: 40, flexDirection: dir, alignItems: 'center', gap: 9 }}>
                {who ? <Avatar name={who.name} uri={who.avatar || undefined} size={32} /> : null}
                <View pointerEvents="none" style={{ flex: 1, ...SHADE }}>
                  {who ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}><T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff', flexShrink: 1, writingDirection: rtl ? 'rtl' : 'ltr' }}>{t('toYouLine', { name: apart(who.name) })}</T>{shot.at ? <T size={14} style={{ color: 'rgba(255,255,255,0.7)' }}>{ago(shot.at)}</T> : null}</View> : null}
                  {track ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}><Icon name="musical-notes" size={12} color="#fff" /><T size={12} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{track.title}</T></View> : null}
                </View>
                <Press onPress={() => leave()} hitSlop={12} accessibilityLabel={t('closeWord')} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><View style={SHADE}><Icon name="close" size={30} color="#fff" /></View></Press>
              </View>
            </>}
          </View>
        </GestureDetector>
        {who ? (
          <KeyboardSpace pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
            {more ? <View style={{ alignItems: 'center', paddingBottom: 8 }}><Glass scheme="dark" radius={27} style={{ flexDirection: 'row', height: 54, paddingHorizontal: 8, alignItems: 'center' }}>{MORE.map((e) => <Emoji key={e} e={e} onPress={() => react(e)} />)}</Glass></View> : null}
            <View style={{ height: typing ? BAR + 16 : below, paddingTop: typing ? 8 : Math.min(11, Math.max(4, below - BAR - 4)), paddingHorizontal: 8, opacity: quiet ? 0 : 1 }}>
              <View style={{ height: BAR, borderRadius: BAR / 2, backgroundColor: '#26272b', flexDirection: dir, alignItems: 'center', paddingHorizontal: 4 }}>
                <Press onPress={() => { if (onCamera) leave(() => onCamera(who)); }} scaleTo={0.9} accessibilityLabel={t('cameraWord')} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.theme ? colors.solid : '#fff', alignItems: 'center', justifyContent: 'center' }}><Icon name="camera" size={19} color={colors.theme ? colors.solidText : '#000'} /></Press>
                <TextInput value={words} onChangeText={setWords} onFocus={() => { setMore(false); setTyping(true); }} onBlur={() => setTyping(false)} placeholder={t('sendMessageWord')} placeholderTextColor="rgba(255,255,255,0.75)" returnKeyType="send" onSubmitEditing={send} maxLength={1000}
                  style={[{ flex: 1, minWidth: 0, height: BAR, paddingHorizontal: 12, color: '#fff', ...font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left' }, Platform.OS === 'web' ? { outlineStyle: 'none' } as any : null]} />
                {words.trim() ? <Press onPress={send} hitSlop={8} accessibilityLabel={t('send')} style={{ paddingHorizontal: 12 }}><T weight="bold" size={15} style={{ color: '#fff' }}>{t('send')}</T></Press>
                  : <>{FIRST.map((e) => <Emoji key={e} e={e} onPress={() => react(e)} />)}<Press onPress={() => { Keyboard.dismiss(); setMore(!more); }} hitSlop={6} accessibilityLabel={t('more')} style={{ width: 36, height: 38, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={25} color="#fff" /></Press></>}
              </View>
            </View>
          </KeyboardSpace>
        ) : null}
        {flying ? <Flying key={flying.n} e={flying.e} from={below} /> : null}
      </Animated.View>
      <ToastHost />
    </View>
  );
}

function Emoji({ e, onPress }: { e: string; onPress: () => void }) {
  return <Press onPress={onPress} scaleTo={0.8} accessibilityLabel={e} style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}><T maxFontSizeMultiplier={1} style={{ fontSize: 23, lineHeight: 30 }}>{e}</T></Press>;
}
/** What you answered with goes up over it and away. */
function Flying({ e, from }: { e: string; from: number }) {
  const p = useSharedValue(0); useEffect(() => { p.value = withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0, 0.1, 0.7, 1], [0, 1, 1, 0]), transform: [{ translateY: -320 * p.value }, { scale: interpolate(p.value, [0, 0.35, 1], [0.4, 1.15, 1]) }] as any }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: from, alignItems: 'center' }, look]}><T maxFontSizeMultiplier={1} style={{ fontSize: 84, lineHeight: 104 }}>{e}</T></Animated.View>;
}
function Line({ part, state }: { part: SharedValue<number>; /** Null: the one playing. */ state: number | null }) {
  const look = useAnimatedStyle(() => ({ width: `${(state ?? part.value) * 100}%` }), [state]);
  return <View style={{ flex: 1, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' }}><Animated.View style={[{ height: 2, backgroundColor: '#fff' }, look]} /></View>;
}

/** The photo or video where its maker put it, with its look, what's written and drawn on it and its song. */
function Moment({ made, w, h, part, still, round, onEnd }: { made: Made; w: number; h: number; part: SharedValue<number>; /** Held, or something is over it. */ still: boolean; round?: boolean; onEnd: () => void }) {
  const catalog = useCatalog(); const film = made.kind === 'video'; const from = made.layout?.trim?.from || 0; const to = made.layout?.trim?.to || 0;
  const audio = (made.track ? catalog.byId(made.track) : undefined)?.audioUrl || null;
  // From the phone when it was brought ahead; if not, it plays while it's coming.
  const [src] = useState<any>(() => (!film ? null : cachedFile(made.url) || (Platform.OS !== 'web' && /^https?:/.test(made.url) ? { uri: made.url, useCaching: true } : made.url)));
  const video = useVideoPlayer(src, (p) => { p.loop = false; p.muted = Boolean(made.muted || audio); p.timeUpdateEventInterval = 0.1; if (!from) p.play(); });
  const song = useAudioPlayer(audio ? { uri: audio } : null); useQuietAway(song);
  const [seen, setSeen] = useState(false); const done = useRef(false); const end = useRef(onEnd); end.current = onEnd; const stop = useRef(still); stop.current = still;
  // Nothing of it on the screen yet: a small wheel, unless it comes right away. A photo that didn't come is asked for again.
  const [wait, setWait] = useState(false); const [again, setAgain] = useState(0); const later = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { const id = setTimeout(() => setWait(true), 350); return () => { clearTimeout(id); if (later.current) clearTimeout(later.current); }; }, []);
  const shown = () => { setSeen(true); if (!film) part.value = 1; };
  useEffect(() => { try { if (audio) { song.loop = true; if (!stop.current) song.play(); } } catch { /* not ready */ } return () => { try { song.pause(); } catch { /* gone */ } }; }, [audio]); // eslint-disable-line react-hooks/exhaustive-deps
  const was = useRef(still);
  useEffect(() => {
    if (was.current === still) return; was.current = still;
    try { if (film) { if (still) video.pause(); else video.play(); } if (audio) { if (still) song.pause(); else song.play(); } } catch { /* gone */ }
  }, [still]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!film) return;
    const over = () => { if (done.current) return; if (!round) { done.current = true; end.current(); return; } part.value = 0; try { video.currentTime = from; video.play(); if (audio) song.seekTo(0); } catch { /* gone */ } };
    const a = video.addListener('timeUpdate', (e: any) => { if (done.current) return; const last = to || video.duration || 0; if (last > from) part.value = withTiming(Math.min(1, Math.max(0, (e.currentTime - from) / (last - from))), { duration: 100, easing: Easing.linear }); if (to && e.currentTime >= to) over(); });
    const b = video.addListener('playToEnd', over);
    // Its part starts where it was chosen, once the file is there to be moved in.
    let ready = false; const begin = () => { if (ready) return; ready = true; try { if (from) video.currentTime = from; if (!stop.current) video.play(); } catch { /* gone */ } };
    // The phone's copy didn't play, or the network dropped: from its address, a few times.
    let tries = 0; const redo = () => { if (tries > 3) return; const own = typeof src === 'string' && tries === 0; tries += 1; if (own) forgetFile(made.url); later.current = setTimeout(() => { ready = false; try { video.replaceAsync(made.url).catch(() => {}); } catch { /* gone */ } }, own ? 0 : 1500 * tries); };
    const c = video.addListener('statusChange', (e: any) => { if (e.status === 'readyToPlay') begin(); else if (e.status === 'error') redo(); }); if (video.status === 'readyToPlay') begin();
    return () => { a.remove(); b.remove(); c.remove(); };
  }, [video]); // eslint-disable-line react-hooks/exhaustive-deps
  const box = made.layout ? placedBox(made.layout, w, h) : { position: 'absolute' as const, top: 0, left: 0, width: w, height: h };
  const fit = made.layout ? 'cover' : 'contain';
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {made.layout ? <StoryBackdrop layout={made.layout} still={made.poster || null} /> : null}
      <View style={box}>
        {film ? <><VideoView allowsVideoFrameAnalysis={false} player={video} style={{ flex: 1 }} contentFit={fit} nativeControls={false} allowsPictureInPicture={false} onFirstFrameRender={shown} />
          {made.poster && !seen ? <SharpImage zoom={Math.max(1, made.layout?.scale || 1)} source={{ uri: made.poster }} style={FILL} contentFit={fit} cachePolicy="memory-disk" /> : null}</>
          : <SharpImage zoom={Math.max(1, made.layout?.scale || 1)} key={again} source={{ uri: made.url }} style={{ flex: 1 }} contentFit={fit} cachePolicy="memory-disk" onLoad={shown} onError={() => { if (again < 4) later.current = setTimeout(() => setAgain(again + 1), 1500 * (again + 1)); }} />}
      </View>
      <FilterTint filter={made.filter} />
      {made.over ? <Image source={{ uri: made.over }} style={{ position: 'absolute', top: 0, left: 0, width: w, height: h }} contentFit="fill" cachePolicy="memory-disk" /> : null}
      {wait && !seen ? <View style={[FILL, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color="#fff" /></View> : null}
    </View>
  );
}
