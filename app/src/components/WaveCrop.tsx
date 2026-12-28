// Crop, like TikTok's: the photo inside a frame of the shape you pick (Original, 9:16, 3:4, 1:1, 4:3,
// 16:9); drag and pinch to choose the part, turn it and flip it, then Save. The photos of the wave
// are along the top, so each can be cropped in turn.
import { ClockOver } from '../lib/clock';
import * as ImageManipulator from 'expo-image-manipulator';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

type Photo = { uri: string; width: number; height: number };
const SHAPES: [string, number | null][] = [['Original', null], ['9:16', 9 / 16], ['3:4', 3 / 4], ['1:1', 1], ['4:3', 4 / 3], ['16:9', 16 / 9]];

export function WaveCrop({ photos, start, onSave, onCancel }: { photos: Photo[] | null; start: number; onSave: (i: number, p: Photo) => void; onCancel: () => void }) {
  const { t, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const [index, setIndex] = useState(start);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [shape, setShape] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (photos) { setIndex(start); setPhoto(photos[start] || null); setShape(null); } }, [photos, start]);

  const w = photo?.width || 1; const h = photo?.height || 1;
  const ratio = shape || w / h; // width / height of the frame
  const maxW = screen.width - 40; const maxH = screen.height - insets.top - insets.bottom - 250;
  let fw = maxW; let fh = fw / ratio;
  if (fh > maxH) { fh = maxH; fw = fh * ratio; }
  const k = Math.max(fw / w, fh / h); // at zoom 1 the photo just covers the frame
  const zoom = useSharedValue(1); const saved = useSharedValue(1);
  const x = useSharedValue(0); const y = useSharedValue(0); const sx = useSharedValue(0); const sy = useSharedValue(0);
  useEffect(() => { zoom.value = 1; x.value = 0; y.value = 0; }, [photo?.uri, shape]); // eslint-disable-line react-hooks/exhaustive-deps
  const clampX = (v: number, z: number) => { 'worklet'; const m = Math.max(0, (w * k * z - fw) / 2); return Math.max(-m, Math.min(m, v)); };
  const clampY = (v: number, z: number) => { 'worklet'; const m = Math.max(0, (h * k * z - fh) / 2); return Math.max(-m, Math.min(m, v)); };
  const pan = Gesture.Pan()
    .onStart(() => { sx.value = x.value; sy.value = y.value; })
    .onUpdate((e) => { x.value = clampX(sx.value + e.translationX, zoom.value); y.value = clampY(sy.value + e.translationY, zoom.value); });
  const pinch = Gesture.Pinch()
    .onStart(() => { saved.value = zoom.value; })
    .onUpdate((e) => { zoom.value = Math.max(1, Math.min(5, saved.value * e.scale)); x.value = clampX(x.value, zoom.value); y.value = clampY(y.value, zoom.value); })
    .onEnd(() => { x.value = withTiming(clampX(x.value, zoom.value)); y.value = withTiming(clampY(y.value, zoom.value)); });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: zoom.value }] as any }));

  const change = async (action: ImageManipulator.Action) => {
    if (!photo) return;
    setBusy(true);
    try {
      const out = await ImageManipulator.manipulateAsync(photo.uri, [action], { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG });
      setPhoto({ uri: out.uri, width: out.width, height: out.height });
    } catch { /* stays */ }
    setBusy(false);
  };
  const save = async () => {
    if (!photo) return;
    setBusy(true);
    try {
      const scale = k * zoom.value;
      const cw = Math.min(w, Math.round(fw / scale)); const ch = Math.min(h, Math.round(fh / scale));
      const originX = Math.max(0, Math.min(w - cw, Math.round(w / 2 - x.value / scale - cw / 2)));
      const originY = Math.max(0, Math.min(h - ch, Math.round(h / 2 - y.value / scale - ch / 2)));
      const out = await ImageManipulator.manipulateAsync(photo.uri, [{ crop: { originX, originY, width: cw, height: ch } }, ...(Math.max(cw, ch) > 3840 ? [{ resize: cw >= ch ? { width: 3840 } : { height: 3840 } }] : [])], { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG });
      onSave(index, { uri: out.uri, width: out.width, height: out.height });
    } catch { onCancel(); }
    setBusy(false);
  };

  return (
    <Modal visible={Boolean(photos)} animationType="fade" onRequestClose={onCancel}><ClockOver dark />
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: insets.top + 52 }}>
          <Press onPress={() => change({ rotate: -90 })} hitSlop={8}><Icon name="reload-outline" size={24} color="#fff" /></Press>
          <View style={{ flexDirection: 'row', gap: 22 }}>
            <Press onPress={() => change({ flip: ImageManipulator.FlipType.Horizontal })} hitSlop={8}><Icon name="swap-horizontal-outline" size={24} color="#fff" /></Press>
            <Press onPress={() => change({ rotate: 90 })} hitSlop={8}><Icon name="refresh-outline" size={24} color="#fff" /></Press>
          </View>
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <GestureDetector gesture={Gesture.Simultaneous(pan, pinch)}>
            <View style={{ width: fw, height: fh, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
              {photo ? (
                <Animated.View style={[{ width: w * k, height: h * k }, style]}>
                  <Image source={{ uri: photo.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                </Animated.View>
              ) : null}
              {/* The frame: corners and thirds, like a camera. */}
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)' }}>
                {[1, 2].map((n) => <View key={'v' + n} style={{ position: 'absolute', top: 0, bottom: 0, left: `${(n * 100) / 3}%`, width: 0.5, backgroundColor: 'rgba(255,255,255,0.35)' }} />)}
                {[1, 2].map((n) => <View key={'h' + n} style={{ position: 'absolute', left: 0, right: 0, top: `${(n * 100) / 3}%`, height: 0.5, backgroundColor: 'rgba(255,255,255,0.35)' }} />)}
              </View>
            </View>
          </GestureDetector>
          {busy ? <ActivityIndicator color="#fff" style={{ position: 'absolute' }} /> : null}
        </View>
        {photos && photos.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 16, paddingVertical: 8, alignSelf: 'center' }}>
            {photos.map((p, i) => (
              <Press key={p.uri + i} onPress={() => { setIndex(i); setPhoto(photos[i]); setShape(null); }} style={{ width: 36, height: 48, borderRadius: 5, overflow: 'hidden', borderWidth: 2, borderColor: i === index ? '#fff' : 'transparent' }}>
                <Image source={{ uri: i === index && photo ? photo.uri : p.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
              </Press>
            ))}
          </ScrollView>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
          {SHAPES.map(([label, r]) => {
            const on = shape === r;
            const bw = r ? (r >= 1 ? 22 : 22 * r) : 16; const bh = r ? (r >= 1 ? 22 / r : 22) : 20;
            return (
              <Press key={label} onPress={() => setShape(r)} style={{ width: 58, height: 64, borderRadius: 10, backgroundColor: on ? 'rgba(255,255,255,0.16)' : 'transparent', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <View style={{ width: bw, height: bh, borderRadius: 3, borderWidth: 1.5, borderColor: '#fff', borderStyle: r ? 'solid' : 'dashed' }} />
                <T size={11} weight="bold" style={{ color: '#fff' }}>{label === 'Original' ? t('originalVolume') : label}</T>
              </Press>
            );
          })}
        </ScrollView>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 6, paddingBottom: insets.bottom + 12 }}>
          <Press onPress={onCancel} hitSlop={10}><T weight="bold" size={16} style={{ color: '#fff' }}>{t('cancel')}</T></Press>
          <Press onPress={save} disabled={busy} hitSlop={10}><T weight="bold" size={16} style={{ color: colors.brandOver }}>{t('save')}</T></Press>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
