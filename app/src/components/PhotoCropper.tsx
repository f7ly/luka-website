// Fitting a new profile photo, like Instagram: the photo behind a round window; drag it and pinch
// to zoom until the right part is inside the circle, then Done crops exactly that.
import * as ImageManipulator from 'expo-image-manipulator';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Modal, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { GlassIcon, Press, T } from './ui';

export type Picked = { uri: string; width: number; height: number };

export function PhotoCropper({ photo, onDone, onCancel }: { photo: Picked | null; onDone: (uri: string) => void; onCancel: () => void }) {
  const { t, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const S = width; // the square window; the circle fills it
  const w = photo?.width || 1, h = photo?.height || 1;
  const k = S / Math.min(w, h); // at zoom 1 the photo's short side fills the window
  const zoom = useSharedValue(1), savedZoom = useSharedValue(1);
  const x = useSharedValue(0), y = useSharedValue(0), sx = useSharedValue(0), sy = useSharedValue(0);
  const [busy, setBusy] = useState(false);

  // How far the photo may move so the circle never shows an empty edge.
  const clampX = (v: number, z: number) => { 'worklet'; const m = (w * k * z - S) / 2; return Math.max(-m, Math.min(m, v)); };
  const clampY = (v: number, z: number) => { 'worklet'; const m = (h * k * z - S) / 2; return Math.max(-m, Math.min(m, v)); };
  const pan = Gesture.Pan()
    .onStart(() => { sx.value = x.value; sy.value = y.value; })
    .onUpdate((e) => { x.value = clampX(sx.value + e.translationX, zoom.value); y.value = clampY(sy.value + e.translationY, zoom.value); });
  const pinch = Gesture.Pinch()
    .onStart(() => { savedZoom.value = zoom.value; })
    .onUpdate((e) => { zoom.value = Math.max(1, Math.min(5, savedZoom.value * e.scale)); x.value = clampX(x.value, zoom.value); y.value = clampY(y.value, zoom.value); })
    .onEnd(() => { x.value = withTiming(clampX(x.value, zoom.value)); y.value = withTiming(clampY(y.value, zoom.value)); });
  const both = Gesture.Simultaneous(pan, pinch);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: zoom.value }] as any }));

  const done = async () => {
    if (!photo) return;
    setBusy(true);
    try {
      // Back from the screen to the photo's own pixels.
      const z = zoom.value, scale = k * z;
      const left = S / 2 - (w * scale) / 2 + x.value;
      const top = S / 2 - (h * scale) / 2 + y.value;
      const side = Math.min(w, h, Math.round(S / scale));
      const originX = Math.max(0, Math.min(w - side, Math.round(-left / scale)));
      const originY = Math.max(0, Math.min(h - side, Math.round(-top / scale)));
      const out = await ImageManipulator.manipulateAsync(photo.uri, [{ crop: { originX, originY, width: side, height: side } }, { resize: { width: Math.min(640, side) } }], { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG });
      onDone(out.uri);
    } catch { onDone(photo.uri); } finally { setBusy(false); zoom.value = 1; x.value = 0; y.value = 0; }
  };

  return (
    <Modal visible={Boolean(photo)} animationType="slide" onRequestClose={onCancel}>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 14 }}>
          <GlassIcon icon="close" onPress={onCancel} label={t('cancel')} />
          <T weight="bold" size={17} style={{ color: '#fff' }}>{t('fitPhoto')}</T>
          <Press haptic onPress={done} disabled={busy} scaleTo={0.9} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            {busy ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={14} style={{ color: colors.accentText }}>{t('done')}</T>}
          </Press>
        </View>
        <GestureDetector gesture={both}>
          <View style={{ width: S, height: S, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }}>
            {photo ? (
              <Animated.View style={[{ width: w * k, height: h * k }, style]}>
                <Image source={{ uri: photo.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
              </Animated.View>
            ) : null}
            {/* Dark outside the circle (a ring as thick as the corners), a thin line on it. */}
            <View pointerEvents="none" style={{ position: 'absolute', width: S * 2, height: S * 2, left: -S / 2, top: -S / 2, borderRadius: S, borderWidth: S / 2, borderColor: 'rgba(0,0,0,0.55)' }} />
            <View pointerEvents="none" style={{ position: 'absolute', width: S - 2, height: S - 2, left: 1, top: 1, borderRadius: S / 2, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)' }} />
          </View>
        </GestureDetector>
        <T size={14} style={{ color: 'rgba(255,255,255,0.6)', textAlign: 'center', marginTop: 18 }}>{t('fitPhotoHint')}</T>
      </GestureHandlerRootView>
    </Modal>
  );
}
