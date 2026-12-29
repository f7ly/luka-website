// Choosing a wave's cover from its own video, like TikTok's: the video's frames along the bottom with a
// window you slide over them, the frame shown big above; or a picture from your photos instead.
import { ClockOver } from '../lib/clock';
import { Image } from 'expo-image';
import { VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, useWindowDimensions, View } from 'react-native';
import { framesOf } from '../lib/videoStill';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Night, useSettings } from '../lib/settings';
import { Main, Round } from './EditorParts';
import { toast } from './WaveSheets';
import { webFrames } from '../lib/webFrames';
import { Icon, Press, T } from './ui';

const FRAMES = 7;

export function CoverPicker({ open, uri, player, from, to, start, ratio, onDone, onGallery, onClose }: {
  open: boolean; /** The video itself (a browser draws from it). */ uri: string; player: any; /** The part of the video that plays (seconds). */ from: number; to: number; start?: number; /** height / width */ ratio: number;
  onDone: (uri: string, at: number) => void; onGallery: () => void; onClose: () => void;
}) {
  const { t, colors, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const gap = 3, W = width - 28, one = (W - gap * (FRAMES - 1)) / FRAMES, w = one * 1.5, tall = 84;
  const length = Math.max(0.1, to - from);
  const [frames, setFrames] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<any>(null);
  const shot = useRef<any>(null);
  const at = useRef(start ?? from);
  // Which of the frames is the nearest: it's the one in the window.
  const [near, setNear] = useState(0);
  const x = useSharedValue(0); const begin = useSharedValue(0);
  const last = useRef(0);
  const seek = (part: number, force = false) => {
    setNear(Math.max(0, Math.min(FRAMES - 1, Math.floor(part * FRAMES))));
    at.current = from + Math.max(0, Math.min(1, part)) * Math.max(0, length - 0.05);
    // The phone draws a frame at a time: asked at most every 60 ms while sliding.
    if (!force && Date.now() - last.current < 60) return;
    last.current = Date.now();
    try { player.currentTime = at.current; } catch { /* not ready */ }
  };
  useEffect(() => {
    if (!open) return;
    setPicked(null); setBusy(false);
    try { player.pause(); } catch { /* not ready */ }
    const part = Math.max(0, Math.min(1, ((start ?? from) - from) / length));
    x.value = part * (W - w); seek(part, true);
    const times = Array.from({ length: FRAMES }, (_, i) => from + (length * (i + 0.5)) / FRAMES);
    if (Platform.OS === 'web') {
      let on = true; const made: string[] = []; setFrames([]);
      webFrames(uri, times, 160, (url) => { made.push(url); if (on) setFrames([...made]); }).catch(() => {});
      return () => { on = false; made.forEach((x) => URL.revokeObjectURL(x)); };
    }
    setFrames([]); return framesOf(player, uri, times, (i, x) => setFrames((l) => { const all = l.slice(); all[i] = x; return all; }), 160);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const pan = Gesture.Pan().minDistance(0)
    .onBegin((e) => { x.value = Math.max(0, Math.min(W - w, e.x - w / 2)); begin.value = x.value; runOnJS(seek)(x.value / (W - w)); })
    .onUpdate((e) => { x.value = Math.max(0, Math.min(W - w, begin.value + e.translationX)); runOnJS(seek)(x.value / (W - w)); })
    .onFinalize(() => { runOnJS(seek)(x.value / (W - w), true); });
  const window = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  // The frame chosen becomes a picture (drawn off screen once, then saved).
  const save = async () => {
    if (busy) return;
    setBusy(true);
    if (Platform.OS === 'web') {
      try { const [url] = await webFrames(uri, [at.current], 1080); onDone(url, at.current); onClose(); } catch { toast(t('somethingWrong')); }
      setBusy(false); return;
    }
    try {
      const list = await player.generateThumbnailsAsync([at.current], { maxWidth: 1080 });
      if (!list?.[0]) throw new Error('none');
      setPicked(list[0]);
    } catch { setBusy(false); }
  };
  const drawn = async () => {
    try {
      const { captureRef } = require('react-native-view-shot');
      const file: string = await captureRef(shot, { format: 'jpg', quality: 0.88, result: 'tmpfile' });
      onDone(/^file:/.test(file) ? file : 'file://' + file, at.current); onClose();
    } catch { /* tried again with the button */ }
    setBusy(false); setPicked(null);
  };
  // Given a moment to be drawn, then saved.
  useEffect(() => { if (!picked) return; const id = setTimeout(drawn, 220); return () => clearTimeout(id); }, [picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const foot = Math.max(insets.bottom + 8, 20);
  return (
    <Modal visible={open} animationType="fade" onRequestClose={onClose}><ClockOver dark />
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}><Night>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          {open ? <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ width: '100%', height: '100%' }} contentFit={ratio >= 1.5 ? 'cover' : 'contain'} nativeControls={false} /> : null}
          <LinearGradient colors={['rgba(0,0,0,0.4)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.8)']} locations={[0, 0.2, 0.66, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        </View>
        <View style={{ position: 'absolute', top: insets.top + 6, left: 16, right: 16, height: 42, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
          <Round icon="w-close-b" label={t('cancel')} onPress={onClose} />
          <Main label={t('save')} onPress={save}>{busy ? <ActivityIndicator color={colors.overText} /> : null}</Main>
        </View>
        <View style={{ position: 'absolute', left: 14, right: 14, bottom: foot + 48 + 26 }}>
          <GestureDetector gesture={pan}>
            <View collapsable={false} accessibilityLabel={t('coverWord')} style={{ height: tall, justifyContent: 'center' }}>
              <View style={{ height: 62, flexDirection: 'row', gap, opacity: 0.6 }}>{Array.from({ length: FRAMES }, (_, i) => <View key={i} style={{ width: one, height: 62, borderRadius: 10, overflow: 'hidden', backgroundColor: '#2a2c32' }}>{frames[i] ? <Image source={frames[i]} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}</View>)}</View>
              <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, width: w, height: tall, borderRadius: 16, borderWidth: 3, borderColor: '#fff', overflow: 'hidden', backgroundColor: '#2a2c32' }, window]}>{frames[near] ? <Image source={frames[near]} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}</Animated.View>
            </View>
          </GestureDetector>
        </View>
        <Press onPress={() => { onClose(); setTimeout(onGallery, 350); }} scaleTo={0.96} accessibilityLabel={t('coverFromPhotos')} style={{ position: 'absolute', bottom: foot, alignSelf: 'center', height: 48, borderRadius: 24, paddingHorizontal: 19, gap: 8, flexDirection: dir, alignItems: 'center', backgroundColor: 'rgba(18,19,22,0.72)' }}>
          <Icon name="w-picture" size={21} color="#fff" /><T weight="semi" size={15.5} style={{ color: '#fff' }}>{t('coverFromPhotos')}</T>
        </Press></Night>
        {picked ? <View ref={shot} collapsable={false} style={{ position: 'absolute', left: -3000, width: 540, height: Math.round(540 * ratio) }}><Image source={picked} style={{ width: '100%', height: '100%' }} contentFit="cover" /></View> : null}
      </GestureHandlerRootView>
    </Modal>
  );
}
