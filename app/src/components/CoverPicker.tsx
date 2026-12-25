// Choosing a wave's cover from its own video, like TikTok's: the video's frames along the bottom with a
// window you slide over them, the frame shown big above; or a picture from your photos instead.
import { Image } from 'expo-image';
import { VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { toast } from './WaveSheets';
import { webFrames } from '../lib/webFrames';
import { Icon, Press, T } from './ui';

const FRAMES = 9;

export function CoverPicker({ open, uri, player, from, to, start, ratio, onDone, onGallery, onClose }: {
  open: boolean; /** The video itself (a browser draws from it). */ uri: string; player: any; /** The part of the video that plays (seconds). */ from: number; to: number; start?: number; /** height / width */ ratio: number;
  onDone: (uri: string, at: number) => void; onGallery: () => void; onClose: () => void;
}) {
  const { t, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const W = width - 32, w = W / FRAMES, tall = 64;
  const length = Math.max(0.1, to - from);
  const [frames, setFrames] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<any>(null);
  const shot = useRef<any>(null);
  const at = useRef(start ?? from);
  const x = useSharedValue(0); const begin = useSharedValue(0);
  const last = useRef(0);
  const seek = (part: number, force = false) => {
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
    try { player?.generateThumbnailsAsync?.(times, { maxWidth: 160 }).then((l: any[]) => setFrames(l || [])).catch(() => {}); } catch { /* not ready */ }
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
  const roomH = height - insets.top - insets.bottom - 60 - tall - 110;
  const boxW = Math.min(width - 60, roomH / ratio);
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', height: insets.top + 56 }}>
          <Press onPress={onClose} hitSlop={10} style={{ flex: 1, alignItems: 'flex-start' }}><T weight="medium" size={16} style={{ color: '#fff' }}>{t('cancel')}</T></Press>
          <T weight="bold" size={16} style={{ color: '#fff' }}>{t('coverWord')}</T>
          <Press onPress={save} hitSlop={10} style={{ flex: 1, alignItems: 'flex-end' }}>{busy ? <ActivityIndicator color="#fff" /> : <T weight="bold" size={16} style={{ color: colors.brandOver }}>{t('save')}</T>}</Press>
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: boxW, height: boxW * ratio, borderRadius: 10, overflow: 'hidden', backgroundColor: '#111' }}>
            {open ? <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ width: '100%', height: '100%' }} contentFit="cover" nativeControls={false} /> : null}
          </View>
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 14, gap: 16 }}>
          <GestureDetector gesture={pan}>
            <View collapsable={false} style={{ height: tall }}>
              <View style={{ height: tall, borderRadius: 6, overflow: 'hidden', flexDirection: 'row', backgroundColor: '#222', opacity: 0.55 }}>{frames.map((f, i) => <Image key={i} source={f} style={{ width: w, height: tall }} contentFit="cover" />)}</View>
              <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -4, left: 0, width: w, height: tall + 8, borderRadius: 6, borderWidth: 3, borderColor: '#fff' }, window]} />
            </View>
          </GestureDetector>
          <Press onPress={() => { onClose(); setTimeout(onGallery, 350); }} style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)' }}>
            <Icon name="images-outline" size={17} color="#fff" /><T weight="bold" size={14} style={{ color: '#fff' }}>{t('coverFromPhotos')}</T>
          </Press>
        </View>
        {picked ? <View ref={shot} collapsable={false} style={{ position: 'absolute', left: -3000, width: 540, height: Math.round(540 * ratio) }}><Image source={picked} style={{ width: '100%', height: '100%' }} contentFit="cover" /></View> : null}
      </GestureHandlerRootView>
    </Modal>
  );
}
