// The chat's own camera: tap for a photo, hold for a video (a minute at most). Writing on a colour and several photos in one
// down the left, the looks around the button, your photos bottom left and the other camera bottom right.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, runOnJS } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LAYOUTS } from '../app/wave-layout';
import { usePlayer } from '../lib/player';
import { readPhotos } from '../lib/phonePhotos';
import { useSettings } from '../lib/settings';
import { shotOf } from '../lib/shot';
import { EditIcon, SHADE, W, type EditIconName } from './EditorSheets';
import { LooksRow } from './LooksRow';
import { storyFrame } from './StoryLayers';
import { Icon, Press, T } from './ui';
import { FilterTint } from './WaveLook';

export type Shot = { uri: string; kind: 'photo' | 'video' | 'text'; width: number; height: number; duration: number; filter?: string; fresh?: boolean };
const LONGEST = 60;

export function ChatCamera({ name, onShot, onGallery }: { name: string; onShot: (s: Shot) => void; onGallery: () => void }) {
  const { t, colors } = useSettings(); const insets = useSafeAreaInsets(); const win = useWindowDimensions(); const frame = storyFrame(win.width, win.height, insets); const music = usePlayer();
  const { CameraView, useCameraPermissions, useMicrophonePermissions } = require('expo-camera');
  const [cam, askCam] = useCameraPermissions(); const [mic, askMic] = useMicrophonePermissions(); const ref = useRef<any>(null); const grid = useRef<any>(null);
  const [facing, setFacing] = useState<'back' | 'front'>('back'); const [flash, setFlash] = useState(false); const [filter, setFilter] = useState(''); const [zoom, setZoom] = useState(0);
  const [filming, setFilming] = useState(false); const [mode, setMode] = useState<'picture' | 'video'>('picture'); const [gone, setGone] = useState(0);
  const [names, setNames] = useState(true); const [cells, setCells] = useState(0); const [choosing, setChoosing] = useState(false); const [shots, setShots] = useState<string[]>([]);
  const [newest, setNewest] = useState('');
  useEffect(() => { if (music.playing) music.hush(); (async () => { const ML = require('expo-media-library/legacy'); if (!(await ML.getPermissionsAsync(false, ['photo', 'video']))?.granted) return; setNewest((await readPhotos(ML, { first: 1 })).assets?.[0]?.uri || ''); })().catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (cam && !cam.granted && cam.canAskAgain) askCam(); else if (cam?.granted && mic && !mic.granted && mic.canAskAgain) askMic(); }, [cam?.granted, mic?.granted]); // eslint-disable-line react-hooks/exhaustive-deps
  const closed = useRef(false); useEffect(() => { closed.current = false; return () => { closed.current = true; try { ref.current?.stopRecording(); } catch { /* gone */ } }; }, []);
  const zoomNow = useRef(0); const zoomFrom = useRef(0); const zoomTo = (z: number) => { zoomNow.current = z; setZoom(z); };
  const flip = () => { if (filmingNow.current) return; zoomTo(0); setFacing((f) => (f === 'back' ? 'front' : 'back')); };
  const pinchStart = () => { zoomFrom.current = zoomNow.current; }; const pinch = (s: number) => zoomTo(Math.max(0, Math.min(1, zoomFrom.current + (s - 1) * 0.35)));
  const touches = Gesture.Simultaneous(Gesture.Pinch().onStart(() => { runOnJS(pinchStart)(); }).onUpdate((e) => { runOnJS(pinch)(e.scale); }), Gesture.Tap().numberOfTaps(2).onEnd((_e, ok) => { if (ok) runOnJS(flip)(); }));
  const oops = (e: any) => { if (!closed.current) Alert.alert(e?.message || t('somethingWrong')); };

  // One at a time: a quick second tap doesn't take two.
  const busy = useRef(false); const filmingNow = useRef(false);
  const photo = async () => {
    if (busy.current || filmingNow.current) return; busy.current = true;
    try {
      const p = await ref.current?.takePictureAsync({ quality: 0.88 }); if (!p?.uri || closed.current) return;
      if (!cells) { onShot({ uri: p.uri, kind: 'photo', width: p.width || 1080, height: p.height || 1920, duration: 0, filter, fresh: true }); return; }
      const list = [...shots, p.uri]; setShots(list); if (list.length < cells) return;
      await new Promise((ok) => setTimeout(ok, 260)); const uri = await shotOf(grid.current, 1080, Math.round((1080 * frame.h) / frame.w));
      if (!closed.current) onShot({ uri, kind: 'photo', width: frame.w, height: frame.h, duration: 0, filter, fresh: true });
    } catch (e) { oops(e); setShots([]); } finally { busy.current = false; }
  };
  // Held down: the camera turns to video, films while held, and stops when let go.
  const letGo = useRef(false); const began = useRef(0);
  const film = async () => {
    if (busy.current || filmingNow.current || cells) return; busy.current = true; letGo.current = false; began.current = 0;
    if (!mic?.granted) { const r = await askMic().catch(() => null); busy.current = false; if (!r?.granted) Alert.alert(t('micAccess')); return; }
    filmingNow.current = true; setFilming(true); setGone(0); setMode('video');
    try {
      await new Promise((ok) => setTimeout(ok, 420)); if (closed.current) return;
      if (letGo.current) { setMode('picture'); setFilming(false); filmingNow.current = false; busy.current = false; await new Promise((ok) => setTimeout(ok, 300)); photo(); return; }
      began.current = Date.now(); const v = await ref.current?.recordAsync({ maxDuration: LONGEST, codec: 'avc1' }); const seconds = Math.min(LONGEST, (Date.now() - began.current) / 1000);
      if (v?.uri && !closed.current) onShot({ uri: v.uri, kind: 'video', width: 1080, height: 1920, duration: seconds, filter, fresh: true });
    } catch (e) { oops(e); } finally { if (filmingNow.current) { filmingNow.current = false; busy.current = false; if (!closed.current) { setFilming(false); setMode('picture'); } } }
  };
  const release = () => {
    if (!filmingNow.current || letGo.current) return; letGo.current = true; if (!began.current) return;
    // Less than a second can't be saved: it runs on to one.
    setTimeout(() => { try { ref.current?.stopRecording(); } catch { /* gone */ } began.current = 0; }, Math.max(0, 1000 - (Date.now() - began.current)));
  };
  useEffect(() => { if (!filming) return; const id = setInterval(() => { if (began.current) setGone((Date.now() - began.current) / 1000); }, 100); return () => clearInterval(id); }, [filming]);

  if (!cam) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!cam.granted) return (
    <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 30 }}>
      <Icon name="camera-outline" size={48} color="#fff" /><T weight="bold" size={17} style={{ color: '#fff', textAlign: 'center' }}>{t('cameraAccess')}</T>
      <Press onPress={() => (cam.canAskAgain ? askCam() : Linking.openSettings())} style={{ paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: colors.theme ? colors.solid : '#fff', justifyContent: 'center' }}><T weight="bold" style={{ color: colors.theme ? colors.solidText : '#000' }}>{t('allowAccess')}</T></Press>
      <Press onPress={onGallery} hitSlop={8}><T weight="bold" style={{ color: '#fff' }}>{t('pickFromGallery')}</T></Press>
      <Press onPress={() => router.back()} hitSlop={12} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', top: insets.top + 12, right: 16 }}><Icon name="close" size={32} color="#fff" /></Press>
    </View>
  );
  const places = cells ? LAYOUTS[cells][0] : []; const live = places[Math.min(shots.length, cells - 1)]; const full = cells > 0 && shots.length >= cells;
  const at = live ? { left: live[0] * frame.w, top: live[1] * frame.h, width: live[2] * frame.w, height: live[3] * frame.h } : { left: 0, top: 0, width: frame.w, height: frame.h };
  const tool = (label: string, on: () => void, look: React.ReactNode) => (
    <Press key={label} onPress={on} hitSlop={6} accessibilityLabel={label} style={{ height: 55, flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: 72, alignItems: 'center' }}>{look}</View>
      {names ? <Animated.View entering={FadeIn.duration(150)} style={SHADE}><W size={15}>{label}</W></Animated.View> : null}
    </Press>
  );
  const icon = (n: EditIconName, on = false) => <EditIcon name={n} size={29} color={on ? '#facd00' : '#fff'} />;
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <GestureDetector gesture={touches}>
        <View collapsable={false} style={{ position: 'absolute', top: frame.top, left: 0, width: frame.w, height: frame.h, borderRadius: 26, overflow: 'hidden', backgroundColor: '#0c0c0d' }}>
          <View ref={grid} collapsable={false} style={{ position: 'absolute', top: 0, left: 0, width: frame.w, height: frame.h, backgroundColor: '#000' }}>
            {places.map(([x, y, w, h], i) => <View key={i} style={{ position: 'absolute', left: x * frame.w, top: y * frame.h, width: w * frame.w, height: h * frame.h, padding: 1 }}>{shots[i] ? <Image source={{ uri: shots[i] }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}</View>)}
          </View>
          {full ? null : <View style={{ position: 'absolute', overflow: 'hidden', ...at }}>
            <CameraView ref={ref} style={{ flex: 1 }} facing={facing} flash={flash ? 'on' : 'off'} enableTorch={flash && facing === 'back' && filming} mode={mode} mirror={facing === 'front'} mute={!mic?.granted} zoom={zoom} videoQuality="1080p" videoBitrate={5_500_000} />
          </View>}
          <FilterTint filter={filter || undefined} />
        </View>
      </GestureDetector>
      {/* The front camera has no light of its own: the screen lights your face instead. */}
      {flash && facing === 'front' ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 50, borderRadius: 80, borderColor: 'rgba(255,250,240,0.96)' }} /> : null}
      <View pointerEvents="none" style={{ position: 'absolute', top: frame.top, left: 0, right: 0, height: 34, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>
        <W size={13.5}>{filming ? Math.floor(gone / 60) + ':' + String(Math.floor(gone) % 60).padStart(2, '0') : t('messageTo', { name })}</W>
      </View>
      {filming ? null : <>
        <Press onPress={() => setFlash((f) => !f)} hitSlop={10} accessibilityLabel={t('flash')} style={{ position: 'absolute', top: frame.top + 48, alignSelf: 'center', width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>{icon(flash ? 'flash' : 'flashoff', flash)}</Press>
        <Press onPress={() => (shots.length ? setShots([]) : cells ? setCells(0) : router.back())} hitSlop={10} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', top: frame.top + 48, right: 15, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={SHADE}><Icon name="close" size={34} color="#fff" /></View></Press>
        <View pointerEvents="box-none" style={{ position: 'absolute', top: frame.top + frame.h * 0.36, left: 0 }}>
          {tool(t('createWord'), () => onShot({ uri: '', kind: 'text', width: 1080, height: 1920, duration: 0 }), <View style={SHADE}><T weight="bold" size={23} style={{ color: '#fff' }}>Aa</T></View>)}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {tool(t('layoutWord'), () => (cells ? (setCells(0), setShots([])) : setChoosing((v) => !v)), icon('layout', Boolean(cells) || choosing))}
            {choosing ? <Animated.View entering={FadeIn.duration(140)} style={{ marginLeft: 12, flexDirection: 'row', borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.5)' }}>
              {[2, 3, 4, 6].map((n) => <Press key={n} onPress={() => { setCells(n); setShots([]); setChoosing(false); }} accessibilityLabel={t('layoutWord') + ' ' + n} style={{ width: 42, height: 55, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 22, height: 37, borderRadius: 4, borderWidth: 1.5, borderColor: '#fff', overflow: 'hidden' }}>{LAYOUTS[n][0].map(([x, y, w, h], i) => <View key={i} style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`, borderWidth: 0.7, borderColor: '#fff' }} />)}</View></Press>)}
            </Animated.View> : null}
          </View>
          <Press onPress={() => setNames((v) => !v)} hitSlop={8} accessibilityLabel={t(names ? 'less' : 'more')} style={{ width: 72, height: 50, alignItems: 'center', justifyContent: 'center' }}><View style={SHADE}><Icon name={names ? 'chevron-up' : 'chevron-down'} size={27} color="#fff" /></View></Press>
        </View>
      </>}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: frame.top + frame.h - 118, height: 84 }}>
        <LooksRow value={filter} onChange={setFilter} onShoot={photo} onHold={film} onLetGo={release} still={filming} fill={filming ? colors.brand : '#fff'} />
        <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', width: 84, height: 84, borderRadius: 42, borderWidth: 4.5, borderColor: filming ? colors.brand : '#fff' }} />
      </View>
      {filming ? null : <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: frame.top + frame.h + 8, height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 }}>
        <Press onPress={onGallery} hitSlop={10} accessibilityLabel={t('photosWord')} style={{ width: 40, height: 40, borderRadius: 9, borderWidth: 2, borderColor: '#fff', overflow: 'hidden', backgroundColor: '#1c1c1e', alignItems: 'center', justifyContent: 'center' }}>{newest ? <Image source={{ uri: newest }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="images" size={18} color="#fff" />}</Press>
        <Press onPress={flip} hitSlop={6} accessibilityLabel={t('flip')} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#2a2a2d', alignItems: 'center', justifyContent: 'center' }}><EditIcon name="flip" size={26} /></Press>
      </View>}
    </View>
  );
}
