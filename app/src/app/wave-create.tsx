// Make a wave: Add sound on top, the tools down the right side (the arrow under them shows their names
// and the rest), the length (60s / 15s / Photo / Text) above a big round button with the looks on both
// sides of it, and the gallery bottom left. A layout takes several photos into one picture, and the
// prompter runs your words by while you film. Phones without the camera part yet go straight to the photo library.
// The chosen sound plays while you film (so you can move to it), pinch zooms, and a double tap flips
// the camera, like TikTok. Videos are filmed at a size that goes up quickly.
import { useQuietAway } from '../lib/awake';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, runOnJS, useAnimatedStyle, useSharedValue, withRepeat, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EditIcon, SHADE, W, type EditIconName } from '../components/EditorSheets';
import { LooksRow } from '../components/LooksRow';
import { Prompter } from '../components/Prompter';
import { SoundPicker } from '../components/SoundPicker';
import { LAYOUTS } from './wave-layout';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { FilterTint } from '../components/WaveLook';
import { MenuSheet } from '../components/WaveSheets';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { cameraReady, handOver, hasHandOver, type Media } from '../lib/waveDraft';
import { useCatalog, type Track } from '../lib/catalog';
import { filmLimit } from '../lib/waveEdit';


type Mode = '60' | '15' | 'photo';

export default function WaveCreate() {
  const { t } = useSettings();
  useEffect(() => { if (!cameraReady) router.replace({ pathname: '/wave-post', params: { pick: '1' } }); }, []);
  if (!cameraReady) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  return <Camera t={t} />;
}

function Camera({ t }: { t: (k: any, v?: any) => string }) {
  const { colors } = useSettings();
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
  useFocusEffect(useCallback(() => { (async () => { const ML = require('expo-media-library/legacy'); if (!(await ML.getPermissionsAsync(false, ['photo', 'video']))?.granted) return; setNewest((await ML.getAssetsAsync({ first: 1, mediaType: ['photo', 'video'], sortBy: [[ML.SortBy.creationTime, false]] })).assets?.[0]?.uri || ''); })().catch(() => {}); }, []));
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
        const p = await ref.current?.takePictureAsync({ quality: 0.86 });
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
      <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 30 }}>
        <Icon name="camera-outline" size={48} color="#fff" />
        <T weight="bold" size={17} style={{ color: '#fff', textAlign: 'center' }}>{t('cameraAccess')}</T>
        <Press onPress={() => (cam.canAskAgain ? askCam() : Linking.openSettings())} style={{ paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: colors.brand, justifyContent: 'center' }}>
          <T weight="bold" style={{ color: '#fff' }}>{t('allowAccess')}</T>
        </Press>
        <Press onPress={() => router.push({ pathname: '/wave-gallery', params: carry() })}><T weight="bold" style={{ color: '#fff' }}>{t('pickFromGallery')}</T></Press>
        <View style={{ position: 'absolute', top: insets.top + 6, left: 12 }}><GlassIcon icon="close" onPress={() => router.back()} label={t('cancel')} /></View>
      </View>
    );
  }
  const side = (icon: EditIconName, label: string, onPress: () => void, on = false, said = '') => (
    <Press key={label} onPress={onPress} hitSlop={6} accessibilityLabel={label} style={{ height: 51, paddingRight: 13, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      {all ? <Animated.View entering={FadeIn.duration(160)} style={SHADE}><W size={15}>{label}</W></Animated.View> : null}
      <View style={{ width: 28, height: 28 }}><EditIcon name={icon} color={on ? '#facd00' : '#fff'} />{said ? <View style={{ position: 'absolute', top: 25, left: -10, right: -10, alignItems: 'center' }}><W size={11} color="#facd00">{said}</W></View> : null}</View>
    </Press>
  );
  const modes: [Mode, string][] = [['60', '60s'], ['15', '15s'], ...(stitch ? [] : [['photo', t('photoMode')] as [Mode, string]])];
  const foot = Math.max(insets.bottom, 8); const cardH = screen.height - insets.top - foot - 60;
  const places = cells ? LAYOUTS[cells][0] : []; const live = places[Math.min(shots.length, cells - 1)];
  const at = live ? { left: live[0] * screen.width, top: live[1] * cardH, width: live[2] * screen.width, height: live[3] * cardH } : { left: 0, top: 0, width: screen.width, height: cardH };
  const toPhoto = (n: number) => { setCells(n); setShots([]); setChoosing(false); if (n) setMode('photo'); };
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <GestureDetector gesture={gestures}>
        <View style={{ position: 'absolute', top: insets.top, left: 0, right: 0, height: cardH, borderRadius: 20, overflow: 'hidden', backgroundColor: '#0c0c0d' }} collapsable={false}>
          {places.map(([x, y, w, h], i) => <View key={i} style={{ position: 'absolute', left: x * screen.width, top: y * cardH, width: w * screen.width, height: h * cardH, borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center' }}>{shots[i] ? <Image source={{ uri: shots[i].uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <W size={22} color="rgba(255,255,255,0.35)">{String(i + 1)}</W>}</View>)}
          <View style={{ position: 'absolute', overflow: 'hidden', ...at }}>
          <CameraView ref={ref} style={{ flex: 1 }} facing={facing} flash={flash ? 'on' : 'off'} enableTorch={flash && facing === 'back' && mode !== 'photo'} mode={mode === 'photo' ? 'picture' : 'video'} mirror={facing === 'front'} mute={!mic?.granted}
            zoom={zoom} videoQuality="1080p" videoBitrate={5_500_000} />
          </View>
          <FilterTint filter={filter || undefined} />
        </View>
      </GestureDetector>
      {/* The front camera has no light of its own: the screen lights your face instead. */}
      {flash && facing === 'front' ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 54, borderRadius: 80, borderColor: 'rgba(255,250,240,0.96)' }} /> : null}
      {zoom > 0.01 ? (
        <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', bottom: insets.bottom + 246, paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center' }}>
          <T weight="bold" size={13} style={{ color: '#fff' }}>{(1 + zoom * 9).toFixed(1)}x</T>
        </View>
      ) : null}
      {recording && !held ? null : <Press onPress={() => (recording ? setDiscard(true) : shots.length ? setShots([]) : cells ? toPhoto(0) : router.back())} hitSlop={12} accessibilityLabel={t('cancel')} style={{ position: 'absolute', top: insets.top + 13, left: 7, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={SHADE}><Icon name="close" size={30} color="#fff" /></View></Press>}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 14, left: 0, right: 0, height: 42, alignItems: 'center', justifyContent: 'center' }}>
        {recording ? (
          <View style={SHADE}><W size={16}>{(elapsed / speed).toFixed(1) + 's / ' + Math.round(limit / speed) + 's'}</W></View>
        ) : (
          <Press onPress={() => setPicker(true)} scaleTo={0.95} accessibilityLabel={t('addSound')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 200, paddingHorizontal: 15, height: 42, borderRadius: 21, backgroundColor: 'rgba(28,28,30,0.55)' }}>
            <Icon name="musical-note" size={16} color="#fff" />
            <W size={15} style={{ flexShrink: 1 }}>{sound ? sound.title : t('addSound')}</W>
            {sound ? <><View style={{ width: 1, height: 15, marginLeft: 6, backgroundColor: 'rgba(255,255,255,0.3)' }} /><Press onPress={() => setSound(null)} hitSlop={12} accessibilityLabel={t('removeWord')} style={{ paddingLeft: 5 }}><Icon name="close" size={18} color="#fff" /></Press></> : null}
          </Press>
        )}
      </View>
      {!recording ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 9.5, right: 0, alignItems: 'flex-end' }}>
          {side('flip', t('flip'), flip)}
          {side(flash ? 'flash' : 'flashoff', t('flash'), () => setFlash((f) => !f), flash)}
          <View style={{ height: 12.5, width: 54, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 20, height: 1, backgroundColor: 'rgba(255,255,255,0.45)' }} /></View>
          {mode === 'photo' ? null : side('speed', t('speedWord'), () => { setSpeeds((v) => !v); setChoosing(false); }, speed !== 1 || speeds, speed === 1 ? '' : speed + 'x')}
          {side('timer', t('timer'), () => setTimer((x) => (x === 0 ? 3 : x === 3 ? 10 : 0)), Boolean(timer), timer ? timer + 's' : '')}
          {stitch ? null : side('layout', t('layoutWord'), () => { setChoosing((v) => !v); setSpeeds(false); }, Boolean(cells) || choosing)}
          {all && mode !== 'photo' ? side('prompter', t('prompterWord'), () => { setPrompter((v) => !v); setAll(false); }, prompter) : null}
          <Press onPress={() => setAll((v) => !v)} hitSlop={8} accessibilityLabel={t(all ? 'less' : 'more')} style={{ width: 54, height: 40, alignItems: 'center', justifyContent: 'center' }}><View style={SHADE}><Icon name={all ? 'chevron-up' : 'chevron-down'} size={25} color="#fff" /></View></Press>
        </View>
      ) : null}
      {prompter && mode !== 'photo' ? <Prompter top={insets.top + 74} width={screen.width - (recording ? 32 : 90)} running={recording && !held} onClose={() => setPrompter(false)} /> : null}
      {stitch && !recording ? <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 66, left: 14, flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.5)' }}><Icon name="cut" size={14} color="#fff" /><T weight="bold" size={13} numberOfLines={1} style={{ color: '#fff', maxWidth: 200 }}>{t('stitchFrom', { name: stitch.name })}</T></View> : null}
      {count > 0 ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={110} style={{ color: '#fff' }}>{count}</T>
        </View>
      ) : null}
      {/* Progress while filming */}
      {recording ? <View style={{ position: 'absolute', top: insets.top + 5, left: 16, right: 10, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)' }}><View style={{ width: `${Math.min(100, (elapsed / limit) * 100)}%`, height: 4, borderRadius: 2, backgroundColor: colors.brand }} />{parts.map((x, i) => <View key={i} style={{ position: 'absolute', left: `${Math.min(99, (x / limit) * 100)}%`, width: 2.5, height: 4, backgroundColor: '#fff' }} />)}</View> : null}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top, height: cardH }}>
        {!recording && (speeds || choosing) ? (
          <Animated.View entering={FadeIn.duration(140)} style={{ position: 'absolute', bottom: 172, alignSelf: 'center', flexDirection: 'row', borderRadius: 12, overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.5)' }}>
            {speeds ? [0.5, 0.75, 1, 1.5, 2].map((v) => <Press key={v} onPress={() => setSpeed(v)} style={{ width: 58, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: speed === v ? '#fff' : 'transparent' }}><W size={14} color={speed === v ? '#000' : '#fff'}>{v + 'x'}</W></Press>)
              : [0, 2, 3, 4, 6].map((n) => (
                <Press key={n} onPress={() => toPhoto(n)} accessibilityLabel={n ? t('layoutWord') + ' ' + n : t('off')} style={{ width: 54, height: 62, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 25, height: 42, borderRadius: 4, borderWidth: 1.5, borderColor: cells === n ? '#facd00' : '#fff', overflow: 'hidden' }}>{n ? LAYOUTS[n][0].map(([x, y, w, h], i) => <View key={i} style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`, borderWidth: 0.7, borderColor: cells === n ? '#facd00' : '#fff' }} />) : null}</View>
                </Press>))}
          </Animated.View>
        ) : null}
        {!recording ? (
          <View style={{ position: 'absolute', bottom: 127, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
            {modes.map(([k, label]) => (
              <Press key={k} accessibilityLabel={label} onPress={() => { setMode(k); if (k !== 'photo') toPhoto(0); }} hitSlop={{ top: 10, bottom: 8 }} style={{ paddingHorizontal: 12, height: 26, borderRadius: 13, backgroundColor: mode === k ? '#fff' : 'transparent', justifyContent: 'center' }}>
                <W size={14.5} color={mode === k ? '#000' : 'rgba(255,255,255,0.9)'}>{label}</W>
              </Press>
            ))}
            {stitch ? null : <Press onPress={() => router.push({ pathname: '/wave-text' as any, params: carry() })} hitSlop={{ top: 10, bottom: 8 }} style={{ paddingHorizontal: 12, height: 26, justifyContent: 'center' }}><W size={14.5} color="rgba(255,255,255,0.9)">{t('textMode')}</W></Press>}
          </View>
        ) : null}
        <View style={{ position: 'absolute', bottom: 26, left: 0, right: 0, height: 84 }}>
          <LooksRow value={filter} onChange={setFilter} onShoot={press} hidden={recording} fill={mode === 'photo' ? '#fff' : colors.brand} />
          <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', width: 84, height: 84, borderRadius: 42, borderWidth: 4.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            {recording ? <Animated.View style={[{ width: held ? 66 : 34, height: held ? 66 : 34, borderRadius: held ? 33 : 8, backgroundColor: colors.brand }, inner]} /> : null}
          </View>
          {recording ? <Press onPress={press} accessibilityLabel={t('stopWord')} style={{ position: 'absolute', alignSelf: 'center', width: 84, height: 84 }}><View style={{ flex: 1 }} /></Press> : null}
          {recording && held ? (
            <Press haptic onPress={() => ref.current?.stopRecording()} scaleTo={0.9} accessibilityLabel={t('done')} style={{ position: 'absolute', right: 40, top: 18, width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="checkmark" size={28} color="#fff" /></Press>
          ) : null}
        </View>
      </View>
      {/* Your newest picture, under the camera: opens them all. */}
      {!recording ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: foot, height: 60, justifyContent: 'center' }}>
          <View pointerEvents="none" style={{ alignItems: 'center' }}><W size={15.5}>{t('cameraWord')}</W></View>
          <Press onPress={() => router.push({ pathname: '/wave-gallery', params: { ...carry(), from: 'camera' } })} hitSlop={12} accessibilityLabel={t('upload')} style={{ position: 'absolute', left: 13, top: 12, width: 44, height: 36 }}>
            <View style={{ position: 'absolute', left: 7, top: 2, width: 32, height: 32, borderRadius: 7, backgroundColor: '#5b5b60', transform: [{ rotate: '5deg' }] }} />
            <View style={{ width: 36, height: 36, borderRadius: 8, borderWidth: 2, borderColor: '#fff', overflow: 'hidden', backgroundColor: '#2a2a2c', alignItems: 'center', justifyContent: 'center' }}>{newest ? <Image source={{ uri: newest }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="images" size={17} color="#fff" />}</View>
          </Press>
        </View>
      ) : null}
      <MenuSheet open={discard} onClose={() => setDiscard(false)} title={t('discardClip')} items={[{ icon: 'trash-outline', label: t('discardWord'), danger: true, onPress: drop }]} />
      <SoundPicker open={picker} onClose={() => setPicker(false)} selected={sound?.id} onPick={(x) => setSound(x)} />
    </View>
  );
}
