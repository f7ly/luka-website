// Make a wave: the song on top, the tools down the side with their names (the arrow shows the rest), a big round
// button with the looks on both sides of it, and under the picture the gallery and the length (60s / 15s / Photo / Text). A layout takes several photos into one picture, and the
// prompter runs your words by while you film. Phones without the camera part yet go straight to the photo library.
// The chosen sound plays while you film (so you can move to it), pinch zooms, and a double tap flips
// the camera, like TikTok. Videos are filmed at a size that goes up quickly.
import { goBack } from '../lib/goBack';
import { useQuietAway } from '../lib/awake';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, runOnJS, useAnimatedStyle, useSharedValue, withRepeat, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Main, Round, SideTool, TrddPill } from '../components/EditorParts';
import { SHADE } from '../components/EditorSheets';
import { LooksRow } from '../components/LooksRow';
import { Prompter } from '../components/Prompter';
import { SoundPicker } from '../components/SoundPicker';
import { LAYOUTS } from './wave-layout';
import { Icon, Press, T } from '../components/ui';
import { FilterTint } from '../components/WaveLook';
import { MenuSheet } from '../components/WaveSheets';
import { usePlayer } from '../lib/player';
import { readPhotos } from '../lib/phonePhotos';
import { Night, useSettings } from '../lib/settings';
import { cameraReady, handOver, hasHandOver, type Media } from '../lib/waveDraft';
import { useCatalog, type Track } from '../lib/catalog';
import { filmLimit } from '../lib/waveEdit';


type Mode = '60' | '15' | 'photo';

/** As sharp as a video this long can be and still go up (48 MB). */
const sharpest = (seconds: number) => Math.min(12_000_000, Math.max(5_500_000, Math.floor((44 * 1024 * 1024 * 8) / Math.max(1, seconds)) - 128_000));

export default function WaveCreate() {
  const { t } = useSettings();
  useEffect(() => { if (!cameraReady) router.replace({ pathname: '/wave-post', params: { pick: '1' } }); }, []);
  if (!cameraReady) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  return <Night><Camera t={t} /></Night>;
}

function Camera({ t }: { t: (k: any, v?: any) => string }) {
  const { colors, rtl } = useSettings(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const end = rtl ? 'left' : 'right'; const begin = rtl ? 'right' : 'left';
  const { CameraView, useCameraPermissions, useMicrophonePermissions } = require('expo-camera');
  const params = useLocalSearchParams<{ /** Whose wave it opens with, and which part. */ stitch?: string; sound?: string; caption?: string; replyTo?: string; replyName?: string; replyText?: string; replyAvatar?: string }>();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const music = usePlayer();
  const [cam, askCam] = useCameraPermissions();
  const [mic, askMic] = useMicrophonePermissions();
  const ref = useRef<any>(null);
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [flash, setFlash] = useState(false);
  const [timer, setTimer] = useState<0 | 3 | 10>(0);
  const [mode, setMode] = useState<Mode>('60');
  const [recording, setRecording] = useState(false);
  const [count, setCount] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [picker, setPicker] = useState(false);
  const [sound, setSound] = useState<Track | null>(params.sound ? catalog.byId(Number(params.sound)) || null : null);
  const started = useRef(0);
  // Filmed in parts, like TikTok: tap to hold, tap to carry on, the tick when it's done.
  const [held, setHeld] = useState(false);
  const [parts, setParts] = useState<number[]>([]);
  const done = useRef(0); // seconds filmed before the part being filmed now
  const dropped = useRef(false);
  const [speed, setSpeed] = useState(1);
  const [speeds, setSpeeds] = useState(false);
  const [filter, setFilter] = useState('');
  const screen = useWindowDimensions();
  // The names beside the tools, and the rest of them.
  const [all, setAll] = useState(false);
  const [prompter, setPrompter] = useState(false);
  // Several photos in one picture: how many, and the ones taken so far.
  const [cells, setCells] = useState(0); const [choosing, setChoosing] = useState(false); const [shots, setShots] = useState<Media[]>([]);
  const [discard, setDiscard] = useState(false);
  const [newest, setNewest] = useState('');
  useFocusEffect(useCallback(() => { (async () => { const ML = require('expo-media-library/legacy'); if (!(await ML.getPermissionsAsync(false, ['photo', 'video']))?.granted) return; setNewest((await readPhotos(ML, { first: 1 })).assets?.[0]?.uri || ''); })().catch(() => {}); }, []));
  const canHold = () => { try { return Boolean(ref.current?.getSupportedFeatures?.().toggleRecordingAsyncAvailable); } catch { return false; } };
  // The sound plays along while filming (from its start, as the editor will line it up).
  const along = useAudioPlayer(sound?.audioUrl ? { uri: sound.audioUrl } : null);
  useQuietAway(along);
  const playAlong = async (on: boolean) => {
    try {
      if (on && sound?.audioUrl) {
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true, interruptionMode: 'mixWithOthers' });
        // Filming faster plays the sound slower (and the other way round), so it fits once it's sped up.
        try { (along as any).setPlaybackRate?.(1 / speed); } catch { /* older player */ }
        if (!done.current) along.seekTo(0);
        along.play();
      } else {
        along.pause();
        setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
      }
    } catch { /* the sound isn't ready: filming goes on without it */ }
  };
  // Pinch to zoom; a double tap flips the camera.
  const [zoom, setZoom] = useState(0);
  const zoomAtStart = useRef(0);
  const zoomRef = useRef(0);
  const setZoomJS = (z: number) => { zoomRef.current = z; setZoom(z); };
  const startPinch = () => { zoomAtStart.current = zoomRef.current; };
  const flip = () => { setZoomJS(0); setFacing((f) => (f === 'back' ? 'front' : 'back')); };
  const gestures = Gesture.Simultaneous(
    Gesture.Pinch().onStart(() => { runOnJS(startPinch)(); }).onUpdate((e) => { runOnJS(pinchTo)(e.scale); }),
    Gesture.Tap().numberOfTaps(2).onEnd((_e, ok) => { if (ok) runOnJS(flip)(); }),
  );
  function pinchTo(scale: number) { setZoomJS(Math.max(0, Math.min(1, zoomAtStart.current + (scale - 1) * 0.35))); }
  useEffect(() => { if (music.playing) music.hush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (cam && !cam.granted && cam.canAskAgain) askCam(); else if (cam?.granted && mic && !mic.granted && mic.canAskAgain) askMic(); }, [cam?.granted, mic?.granted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!recording || held) return;
    const id = setInterval(() => setElapsed(done.current + (Date.now() - started.current) / 1000), 60);
    return () => clearInterval(id);
  }, [recording, held]);
  const pulse = useSharedValue(1);
  useEffect(() => { pulse.value = recording && !held ? withRepeat(withTiming(0.8, { duration: 600, easing: Easing.inOut(Easing.quad) }), -1, true) : withTiming(1); }, [recording, held]); // eslint-disable-line react-hooks/exhaustive-deps
  const inner = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  const stitch = (() => { try { return params.stitch ? JSON.parse(params.stitch) as { name: string; seconds: number } : null; } catch { return null; } })();
  const carry = () => ({ ...(params.stitch ? { stitch: params.stitch } : {}), ...(sound ? { sound: String(sound.id) } : {}), ...(params.caption ? { caption: params.caption } : {}), ...(params.replyTo ? { replyTo: params.replyTo, replyName: params.replyName || '', replyText: params.replyText || '', replyAvatar: params.replyAvatar || '' } : {}) });
  const go = (media: Media[]) => { handOver(media, { ...(filter ? { filter } : {}), ...(speed !== 1 && media[0]?.type === 'video' ? { speed } : {}) }); router.push({ pathname: '/wave-post', params: carry() }); };
  // Back from the gallery with something picked: on to the editor.
  useFocusEffect(useCallback(() => { if (hasHandOver()) router.push({ pathname: '/wave-post', params: carry() }); }, [sound?.id])); // eslint-disable-line react-hooks/exhaustive-deps
  // Twice as fast needs twice the filming for the same length (up to two minutes of it); half as fast, half.
  const limit = filmLimit(Number(mode), speed);
  const heldNow = useRef(held); heldNow.current = held;
  // Leaving: filming stops with nothing kept.
  const drop = () => { dropped.current = true; ref.current?.stopRecording(); };
  // The screen closed: nothing filmed is kept, nothing opens and nothing is said.
  const closed = useRef(false);
  useEffect(() => { closed.current = false; return () => { closed.current = true; dropped.current = true; try { ref.current?.stopRecording(); } catch { /* gone */ } }; }, []);
  // One at a time: a quick second tap doesn't take two photos or start filming twice.
  const starting = useRef(false);
  const shoot = async () => {
    if (mode === 'photo') {
      if (starting.current) return; starting.current = true;
      try {
        const p = await ref.current?.takePictureAsync({ quality: 0.95 });
        if (p?.uri && !closed.current && cells) {
          const list = [...shots, { uri: p.uri, type: 'photo' as const, width: p.width || 0, height: p.height || 0, duration: 0 }]; setShots(list);
          if (list.length >= cells) { handOver(list, filter ? { filter } : null); router.push({ pathname: '/wave-layout' as any, params: carry() }); setTimeout(() => setShots([]), 600); }
        } else if (p?.uri && !closed.current) go([{ uri: p.uri, type: 'photo', width: p.width || 0, height: p.height || 0, duration: 10 }]);
      } catch (problem: any) { if (!closed.current) Alert.alert(problem?.message || t('somethingWrong')); }
      starting.current = false;
      return;
    }
    if (recording) {
      if (!canHold()) { ref.current?.stopRecording(); return; }
      if (held) { started.current = Date.now(); setHeld(false); await ref.current?.toggleRecordingAsync?.(); playAlong(true); }
      else { done.current += (Date.now() - started.current) / 1000; setElapsed(done.current); setParts((l) => [...l, done.current]); setHeld(true); await ref.current?.toggleRecordingAsync?.(); try { along.pause(); } catch { /* gone */ } }
      return;
    }
    if (starting.current) return; starting.current = true;
    if (!mic?.granted) { const r = await askMic().catch(() => null); if (!r?.granted) { starting.current = false; Alert.alert(t('micAccess')); return; } }
    if (closed.current) return;
    done.current = 0; dropped.current = false; setParts([]); setHeld(false);
    setRecording(true); started.current = Date.now(); setElapsed(0);
    playAlong(true);
    try {
      const v = await ref.current?.recordAsync({ maxDuration: limit, codec: 'avc1' });
      const seconds = done.current + (heldNow.current ? 0 : (Date.now() - started.current) / 1000);
      setRecording(false); setHeld(false); playAlong(false); done.current = 0; setParts([]);
      if (dropped.current) return;
      if (v?.uri) go([{ uri: v.uri, type: 'video', width: 1080, height: 1920, duration: Math.min(limit, seconds) }]);
    } catch (problem: any) { setRecording(false); setHeld(false); setParts([]); done.current = 0; playAlong(false); if (!dropped.current) Alert.alert(problem?.message || t('somethingWrong')); }
    finally { starting.current = false; }
  };
  const latest = useRef(shoot); latest.current = shoot;
  // The countdown stops when the screen closes, and a second tap on the button calls it off.
  const counting = useRef<ReturnType<typeof setInterval> | null>(null);
  const callOff = () => { if (counting.current) clearInterval(counting.current); counting.current = null; setCount(0); };
  // (Going to the photos or anywhere else calls it off too.)
  useFocusEffect(useCallback(() => () => callOff(), [])); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (counting.current) clearInterval(counting.current); }, []);
  const press = () => {
    if (counting.current) { callOff(); return; }
    if (recording || !timer) { shoot(); return; }
    let left = timer; setCount(left);
    counting.current = setInterval(() => { left -= 1; setCount(left); if (left <= 0) { callOff(); latest.current(); } }, 1000);
  };

  if (!cam) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!cam.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 30 }}>
        <Icon name="w-camera" size={46} color={colors.text} />
        <T weight="bold" size={18} style={{ textAlign: 'center' }}>{t('cameraAccess')}</T>
        <Main tall={50} label={t('allowAccess')} onPress={() => (cam.canAskAgain ? askCam() : Linking.openSettings())} />
        <Press onPress={() => router.push({ pathname: '/wave-gallery', params: carry() })} hitSlop={10}><T weight="semi" size={15}>{t('pickFromGallery')}</T></Press>
        <View style={{ position: 'absolute', top: insets.top + 14, [begin]: 16 }}><Round icon="w-close-b" onPress={() => goBack()} label={t('cancel')} /></View>
      </View>
    );
  }
  const modes: [Mode, string][] = [['60', '60s'], ['15', '15s'], ...(stitch ? [] : [['photo', t('photoMode')] as [Mode, string]])];
  const foot = Math.max(insets.bottom, 8); const cardH = screen.height - insets.top - foot - 74;
  const places = cells ? LAYOUTS[cells][0] : []; const live = places[Math.min(shots.length, cells - 1)];
  const at = live ? { left: live[0] * screen.width, top: live[1] * cardH, width: live[2] * screen.width, height: live[3] * cardH } : { left: 0, top: 0, width: screen.width, height: cardH };
  const toPhoto = (n: number) => { setCells(n); setShots([]); setChoosing(false); if (n) setMode('photo'); };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <GestureDetector gesture={gestures}>
        <View style={{ position: 'absolute', top: insets.top, left: 0, right: 0, height: cardH, borderRadius: 34, overflow: 'hidden', backgroundColor: colors.sheet }} collapsable={false}>
          {places.map(([x, y, w, h], i) => <View key={i} style={{ position: 'absolute', left: x * screen.width, top: y * cardH, width: w * screen.width, height: h * cardH, borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center' }}>{shots[i] ? <Image source={{ uri: shots[i].uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <T weight="bold" size={22} style={{ color: colors.faint }}>{String(i + 1)}</T>}</View>)}
          <View style={{ position: 'absolute', overflow: 'hidden', ...at }}>
          <CameraView ref={ref} style={{ flex: 1 }} facing={facing} flash={flash ? 'on' : 'off'} enableTorch={flash && facing === 'back' && mode !== 'photo'} mode={mode === 'photo' ? 'picture' : 'video'} mirror={facing === 'front'} mute={!mic?.granted}
            zoom={zoom} videoQuality="1080p" videoBitrate={sharpest(limit)} />
          </View>
          <FilterTint filter={filter || undefined} />
        </View>
      </GestureDetector>
      {/* The front camera has no light of its own: the screen lights your face instead. */}
      {flash && facing === 'front' ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 54, borderRadius: 80, borderColor: 'rgba(255,250,240,0.96)' }} /> : null}
      {zoom > 0.01 ? (
        <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', bottom: foot + 74 + 118, paddingHorizontal: 12, height: 30, borderRadius: 15, backgroundColor: colors.veil, justifyContent: 'center' }}>
          <T weight="bold" size={13} style={{ color: colors.text }}>{(1 + zoom * 9).toFixed(1)}x</T>
        </View>
      ) : null}
      {recording && !held ? null : <Press onPress={() => (recording ? setDiscard(true) : shots.length ? setShots([]) : cells ? toPhoto(0) : goBack())} hitSlop={12} accessibilityLabel={t('cancel')} style={{ position: 'absolute', top: insets.top + 13, [begin]: 5, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={SHADE}><Icon name="w-close-b" size={21} color={colors.text} /></View></Press>}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 14, left: 0, right: 0, height: 42, alignItems: 'center', justifyContent: 'center' }}>
        {recording ? (
          <View style={{ height: 38, borderRadius: 19, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: colors.veil }}><T weight="bold" size={15} style={{ color: colors.text, fontVariant: ['tabular-nums'] }}>{(elapsed / speed).toFixed(1) + 's / ' + Math.round(limit / speed) + 's'}</T></View>
        ) : <TrddPill title={sound?.title} onPress={() => setPicker(true)} onClear={() => setSound(null)} />}
      </View>
      {!recording ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 11, [end]: 18, alignItems: rtl ? 'flex-start' : 'flex-end' }}>
          <SideTool icon="w-flip" label={t('flip')} onPress={flip} />
          <SideTool icon={flash ? 'w-flash' : 'w-flash-off'} label={t('flash')} on={flash} onPress={() => setFlash((f) => !f)} />
          <SideTool icon="w-timer" label={t('timer')} on={Boolean(timer)} said={timer ? timer + 's' : undefined} onPress={() => setTimer((x) => (x === 0 ? 3 : x === 3 ? 10 : 0))} />
          {stitch ? null : <SideTool icon="w-layout" label={t('layoutWord')} on={Boolean(cells) || choosing} onPress={() => { setChoosing((v) => !v); setSpeeds(false); }} />}
          {mode !== 'photo' && (all || speeds || speed !== 1) ? <SideTool icon="w-speed" label={t('speedWord')} on={speeds || speed !== 1} said={speed === 1 ? undefined : speed + 'x'} onPress={() => { setSpeeds((v) => !v); setChoosing(false); }} /> : null}
          {mode !== 'photo' && (all || prompter) ? <SideTool icon="document-text-outline" label={t('prompterWord')} on={prompter} onPress={() => setPrompter((v) => !v)} /> : null}
          {mode === 'photo' ? null : <Press onPress={() => setAll((v) => !v)} hitSlop={10} accessibilityLabel={t(all ? 'less' : 'more')} style={{ width: 27, height: 40, alignItems: 'center', justifyContent: 'center' }}><View style={SHADE}><Icon name={all ? 'w-up' : 'w-down'} size={27} color={colors.text} /></View></Press>}
        </View>
      ) : null}
      {prompter && mode !== 'photo' ? <Prompter top={insets.top + 74} width={screen.width - (recording ? 32 : 90)} running={recording && !held} onClose={() => setPrompter(false)} /> : null}
      {stitch && !recording ? <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 66, [begin]: 16, flexDirection: dir, alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 13, borderRadius: 16, backgroundColor: colors.veil }}><Icon name="w-cut" size={15} color={colors.text} /><T weight="semi" size={13} numberOfLines={1} style={{ color: colors.text, maxWidth: 200 }}>{t('stitchFrom', { name: stitch.name })}</T></View> : null}
      {count > 0 ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={110} style={{ color: colors.text }}>{count}</T>
        </View>
      ) : null}
      {/* Progress while filming */}
      {recording ? <View style={{ position: 'absolute', top: insets.top + 5, left: 26, right: 26, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)' }}><View style={{ width: `${Math.min(100, (elapsed / limit) * 100)}%`, height: 4, borderRadius: 2, backgroundColor: colors.over }} />{parts.map((x, i) => <View key={i} style={{ position: 'absolute', left: `${Math.min(99, (x / limit) * 100)}%`, width: 2.5, height: 4, backgroundColor: colors.page }} />)}</View> : null}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top, height: cardH }}>
        {!recording && (speeds || choosing) ? (
          <Animated.View entering={FadeIn.duration(140)} style={{ position: 'absolute', bottom: 122, alignSelf: 'center', flexDirection: 'row', padding: 5, borderRadius: speeds ? 24 : 28, backgroundColor: colors.veil }}>
            {speeds ? [0.5, 0.75, 1, 1.5, 2].map((v) => <Press key={v} onPress={() => setSpeed(v)} style={{ minWidth: 56, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: speed === v ? colors.over : 'transparent' }}><T weight="semi" size={14.5} style={{ color: speed === v ? colors.overText : colors.text }}>{v + 'x'}</T></Press>)
              : [0, 2, 3, 4, 6].map((n) => { const ink = cells === n ? colors.overText : colors.text; return (
                <Press key={n} onPress={() => toPhoto(n)} accessibilityLabel={n ? t('layoutWord') + ' ' + n : t('off')} style={{ width: 54, height: 62, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: cells === n ? colors.over : 'transparent' }}>
                  <View style={{ width: 25, height: 42, borderRadius: 6, borderWidth: 1.7, borderColor: ink, overflow: 'hidden' }}>{n ? LAYOUTS[n][0].map(([x, y, w, h], i) => <View key={i} style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`, borderWidth: 0.8, borderColor: ink }} />) : null}</View>
                </Press>); })}
          </Animated.View>
        ) : null}
        <View style={{ position: 'absolute', bottom: 17, left: 0, right: 0, height: 84 }}>
          <LooksRow value={filter} onChange={setFilter} onShoot={press} hidden={recording} fill={colors.over} />
          <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', top: 1, width: 82, height: 82, borderRadius: 41, borderWidth: 4.5, borderColor: colors.over, alignItems: 'center', justifyContent: 'center' }}>
            {recording ? <Animated.View style={[{ width: held ? 65 : 32, height: held ? 65 : 32, borderRadius: held ? 32.5 : 10, backgroundColor: colors.over }, inner]} /> : null}
          </View>
          {recording ? <Press onPress={press} accessibilityLabel={t('stopWord')} style={{ position: 'absolute', alignSelf: 'center', width: 84, height: 84 }}><View style={{ flex: 1 }} /></Press> : null}
          {recording && held ? (
            <Press haptic onPress={() => ref.current?.stopRecording()} scaleTo={0.9} accessibilityLabel={t('done')} style={{ position: 'absolute', [end]: 40, top: 16, width: 52, height: 52, borderRadius: 26, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-check-b" size={24} color={colors.overText} /></Press>
          ) : null}
        </View>
      </View>
      {/* Under the camera: your newest picture (opens them all), and the length. */}
      {!recording ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: foot + 6, height: 44, flexDirection: dir, alignItems: 'center' }}>
          <Press onPress={() => router.push({ pathname: '/wave-gallery', params: { ...carry(), from: 'camera' } })} hitSlop={10} accessibilityLabel={t('upload')} style={{ [begin === 'left' ? 'marginLeft' : 'marginRight']: 20, width: 44, height: 44, borderRadius: 14, borderWidth: 2, borderColor: colors.over, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>{newest ? <Image source={{ uri: newest }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="w-photo" size={20} color={colors.text} />}</Press>
          <View style={{ flex: 1, flexDirection: dir, justifyContent: 'center', gap: 4, [end === 'right' ? 'paddingRight' : 'paddingLeft']: 24 }}>
            {[...modes, ...(stitch ? [] : [['text', t('textMode')] as const])].map(([k, label]) => (
              <Press key={k} accessibilityLabel={label} onPress={() => { if (k === 'text') { router.push({ pathname: '/wave-text' as any, params: carry() }); return; } setMode(k); if (k !== 'photo') toPhoto(0); }} hitSlop={{ top: 8, bottom: 8 }} style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: mode === k ? colors.over : 'transparent', justifyContent: 'center' }}>
                <T weight="semi" size={14.5} maxFontSizeMultiplier={1.15} style={{ color: mode === k ? colors.overText : colors.text }}>{label}</T>
              </Press>
            ))}
          </View>
        </View>
      ) : null}
      <MenuSheet open={discard} onClose={() => setDiscard(false)} title={t('discardClip')} items={[{ icon: 'trash-outline', label: t('discardWord'), danger: true, onPress: drop }]} />
      <SoundPicker open={picker} onClose={() => setPicker(false)} selected={sound?.id} onPick={(x) => setSound(x)} />
    </View>
  );
}
