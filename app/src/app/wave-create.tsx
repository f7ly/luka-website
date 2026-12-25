// Make a wave, like TikTok's camera: Add sound on top, flip, flash and a timer on the right, the
// length (60s / 15s / Photo) above a big round button (tap to start and stop, or tap for a photo),
// and the gallery bottom left. Phones without the camera part yet go straight to the photo library.
// The chosen sound plays while you film (so you can move to it), pinch zooms, and a double tap flips
// the camera, like TikTok. Videos are filmed at a size that goes up quickly.
import { useQuietAway } from '../lib/awake';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, ScrollView, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withRepeat, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SoundPicker } from '../components/SoundPicker';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { FILTERS, FilterTint } from '../components/WaveLook';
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
  const [filters, setFilters] = useState(false);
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
        if (p?.uri && !closed.current) go([{ uri: p.uri, type: 'photo', width: p.width || 0, height: p.height || 0, duration: 10 }]);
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
  const side = (icon: any, label: string, onPress: () => void, on = false, said = '') => (
    <Press onPress={onPress} hitSlop={8} accessibilityLabel={label} style={{ alignItems: 'center', gap: 2 }}>
      <Icon name={icon} size={28} color={on ? '#facd00' : '#fff'} />
      {said ? <T weight="bold" size={11} style={{ color: '#facd00' }}>{said}</T> : null}
    </Press>
  );
  const modes: [Mode, string][] = [['60', '60s'], ['15', '15s'], ...(stitch ? [] : [['photo', t('photoMode')] as [Mode, string]])];
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <GestureDetector gesture={gestures}>
        <View style={{ position: 'absolute', top: insets.top, left: 0, right: 0, bottom: insets.bottom + 66, borderRadius: 14, overflow: 'hidden' }} collapsable={false}>
          <CameraView ref={ref} style={{ flex: 1 }} facing={facing} flash={flash ? 'on' : 'off'} enableTorch={flash && facing === 'back' && mode !== 'photo'} mode={mode === 'photo' ? 'picture' : 'video'} mirror={facing === 'front'} mute={!mic?.granted}
            zoom={zoom} videoQuality="1080p" videoBitrate={5_500_000} />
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
      <View style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, flexDirection: 'row', alignItems: 'center' }}>
        {recording && !held ? <View style={{ width: 44 }} /> : <GlassIcon icon="close" onPress={() => (recording ? setDiscard(true) : router.back())} label={t('cancel')} />}
        <View style={{ flex: 1, alignItems: 'center' }}>
          {recording ? (
            <T weight="bold" size={15} style={{ color: '#fff' }}>{(elapsed / speed).toFixed(1)}s / {Math.round(limit / speed)}s</T>
          ) : (
            <Press onPress={() => setPicker(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 220, paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.45)' }}>
              <Icon name="musical-notes" size={14} color="#fff" />
              <T weight="bold" size={13} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{sound ? sound.title : t('addSound')}</T>
            </Press>
          )}
        </View>
        <View style={{ width: 44 }} />
      </View>
      {!recording ? (
        <View style={{ position: 'absolute', top: insets.top + 64, right: 14, gap: 20, alignItems: 'center' }}>
          {side('camera-reverse-outline', t('flip'), flip)}
          {side(flash ? 'flash' : 'flash-off-outline', t('flash'), () => setFlash((f) => !f), flash)}
          {side('speedometer-outline', t('speedWord'), () => { setSpeeds((v) => !v); setFilters(false); }, speed !== 1 || speeds, speed === 1 ? '' : speed + 'x')}
          {side('color-filter-outline', t('filters'), () => { setFilters((v) => !v); setSpeeds(false); }, Boolean(filter) || filters)}
          {side('timer-outline', t('timer'), () => setTimer((x) => (x === 0 ? 3 : x === 3 ? 10 : 0)), Boolean(timer), timer ? timer + 's' : '')}
        </View>
      ) : null}
      {stitch && !recording ? <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 60, left: 14, flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.5)' }}><Icon name="cut" size={14} color="#fff" /><T weight="bold" size={13} numberOfLines={1} style={{ color: '#fff', maxWidth: 200 }}>{t('stitchFrom', { name: stitch.name })}</T></View> : null}
      {count > 0 ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={110} style={{ color: '#fff' }}>{count}</T>
        </View>
      ) : null}
      {/* Progress while filming */}
      {recording ? <View style={{ position: 'absolute', top: insets.top + 2, left: 10, right: 10, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)' }}><View style={{ width: `${Math.min(100, (elapsed / limit) * 100)}%`, height: 4, borderRadius: 2, backgroundColor: colors.brand }} />{parts.map((x, i) => <View key={i} style={{ position: 'absolute', left: `${Math.min(99, (x / limit) * 100)}%`, width: 2.5, height: 4, backgroundColor: '#fff' }} />)}</View> : null}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 90, alignItems: 'center', gap: 20 }}>
        {!recording && speeds ? (
          <View style={{ flexDirection: 'row', borderRadius: 10, overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.45)' }}>
            {[0.5, 0.75, 1, 1.5, 2].map((v) => <Press key={v} onPress={() => setSpeed(v)} style={{ width: 58, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: speed === v ? '#fff' : 'transparent' }}><T weight="bold" size={13} style={{ color: speed === v ? '#000' : '#fff' }}>{v}x</T></Press>)}
          </View>
        ) : null}
        {!recording && filters ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}>
            {FILTERS.map((f) => (
              <Press key={f.key || 'none'} onPress={() => setFilter(f.key)} style={{ alignItems: 'center', gap: 4 }}>
                <View style={{ width: 52, height: 52, borderRadius: 26, overflow: 'hidden', backgroundColor: '#8d8d93', borderWidth: 2.5, borderColor: filter === f.key ? colors.brandOver : 'rgba(255,255,255,0.7)' }}><View style={{ flex: 1, backgroundColor: f.tint }} /></View>
                <T weight="bold" size={11} style={{ color: '#fff' }}>{t(f.word)}</T>
              </Press>
            ))}
          </ScrollView>
        ) : null}
        {!recording ? (
          <View style={{ flexDirection: 'row', gap: 18 }}>
            {modes.map(([k, label]) => (
              <Press key={k} onPress={() => setMode(k)} style={{ paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: mode === k ? '#fff' : 'transparent', justifyContent: 'center' }}>
                <T weight="bold" size={13.5} style={{ color: mode === k ? '#000' : 'rgba(255,255,255,0.85)' }}>{label}</T>
              </Press>
            ))}
            {stitch ? null : <Press onPress={() => router.push({ pathname: '/wave-text' as any, params: carry() })} style={{ paddingHorizontal: 10, height: 26, justifyContent: 'center' }}><T weight="bold" size={13.5} style={{ color: 'rgba(255,255,255,0.85)' }}>{t('textMode')}</T></Press>}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
          <Press onPress={press} scaleTo={0.92} style={{ width: 84, height: 84, borderRadius: 42, borderWidth: 6, borderColor: mode === 'photo' ? '#fff' : 'rgba(254,44,85,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={[{ width: recording && !held ? 34 : 66, height: recording && !held ? 34 : 66, borderRadius: recording && !held ? 8 : 33, backgroundColor: mode === 'photo' ? '#fff' : colors.brand }, inner]} />
          </Press>
          {recording && held ? (
            <Press haptic onPress={() => ref.current?.stopRecording()} scaleTo={0.9} style={{ position: 'absolute', right: 40, width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="checkmark" size={28} color="#fff" /></Press>
          ) : null}
        </View>
      </View>
      {/* Your newest picture, under the camera: opens them all. */}
      {!recording ? (
        <Press onPress={() => router.push({ pathname: '/wave-gallery', params: { ...carry(), from: 'camera' } })} hitSlop={12} accessibilityLabel={t('upload')} style={{ position: 'absolute', left: 16, bottom: insets.bottom + 12 }}>
          <View style={{ width: 42, height: 42, borderRadius: 10, borderWidth: 2, borderColor: '#fff', overflow: 'hidden', backgroundColor: '#2a2a2c', alignItems: 'center', justifyContent: 'center' }}>{newest ? <Image source={{ uri: newest }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="images" size={19} color="#fff" />}</View>
        </Press>
      ) : null}
      <MenuSheet open={discard} onClose={() => setDiscard(false)} title={t('discardClip')} items={[{ icon: 'trash-outline', label: t('discardWord'), danger: true, onPress: drop }]} />
      <SoundPicker open={picker} onClose={() => setPicker(false)} selected={sound?.id} onPick={(x) => setSound(x)} />
    </View>
  );
}
