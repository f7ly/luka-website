// Fitting a new profile photo or background: the picture behind a round window (or a wide one). Drag it anywhere on the page,
// pinch where you want it closer, or tap twice; Done crops exactly what's in the window.
import { ClockOver } from '../lib/clock';
import { Image } from 'expo-image';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Modal, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cutPicture, type Picked, type Shape, type Window } from '../lib/pictureFile';
import { useSettings } from '../lib/settings';
import { GlassIcon, Press, T } from './ui';

export type { Picked } from '../lib/pictureFile';
type Props = { photo: Picked; shape: Shape; onDone: (uri: string) => void; onCancel: () => void };
const MOST = 5;

function Fitter({ photo, shape, onDone, onCancel }: Props) {
  const { t, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const { width: S, height: screen } = useWindowDimensions();
  const H = Math.max(S, screen - insets.top - insets.bottom - 130);
  const round = shape === 'round', even = shape !== 'wide';
  const W = even ? Math.min(S, H) : S, D = even ? W : (S * 9) / 16; // the window
  const w = photo.width || 1, h = photo.height || 1;
  const k = Math.max(W / w, D / h); // at zoom 1 the photo just fills the window
  const zoom = useSharedValue(1), from = useSharedValue(1), x = useSharedValue(0), y = useSharedValue(0);
  const [busy, setBusy] = useState(false); const [bad, setBad] = useState(false);

  // The window never shows an empty edge.
  const keep = (v: number, side: number, win: number, z: number) => { 'worklet'; const m = Math.max(0, (side * k * z - win) / 2); return Math.max(-m, Math.min(m, v)); };
  // Closer (or further) around one point, which stays under the finger.
  const around = (px: number, py: number, to: number) => { 'worklet'; const r = to / zoom.value; const fx = px - S / 2, fy = py - H / 2; return { x: keep(fx - (fx - x.value) * r, w, W, to), y: keep(fy - (fy - y.value) * r, h, D, to) }; };
  const pan = Gesture.Pan().averageTouches(true).onChange((e) => { x.value = keep(x.value + e.changeX, w, W, zoom.value); y.value = keep(y.value + e.changeY, h, D, zoom.value); });
  const pinch = Gesture.Pinch().onStart(() => { from.value = zoom.value; })
    .onUpdate((e) => { const to = Math.max(1, Math.min(MOST, from.value * e.scale)); const at = around(e.focalX, e.focalY, to); x.value = at.x; y.value = at.y; zoom.value = to; });
  const twice = Gesture.Tap().numberOfTaps(2).onEnd((e) => { const to = zoom.value > 1.05 ? 1 : 2.5; const at = around(e.x, e.y, to); x.value = withTiming(at.x); y.value = withTiming(at.y); zoom.value = withTiming(to); });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: zoom.value }] as any }));

  const done = async () => {
    if (busy) return;
    setBusy(true); setBad(false);
    try {
      const scale = k * zoom.value;
      onDone(await cutPicture(photo, { x: (w - W / scale) / 2 - x.value / scale, y: (h - D / scale) / 2 - y.value / scale, width: W / scale, height: D / scale } as Window, shape));
    } catch { setBad(true); setBusy(false); }
  };
  const dark = 'rgba(0,0,0,0.6)';
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}><ClockOver dark />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, zIndex: 2, backgroundColor: '#000' }}>
        <GlassIcon icon="close" onPress={onCancel} label={t('cancel')} />
        <T weight="bold" size={17} style={{ color: '#fff' }}>{t(even ? 'fitPhoto' : 'fitBackground')}</T>
        <Press haptic onPress={done} disabled={busy} scaleTo={0.9} accessibilityLabel={t('done')} style={{ minWidth: 44, height: 44, paddingHorizontal: 10, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          {busy ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={14} style={{ color: colors.accentText }}>{t('done')}</T>}
        </Press>
      </View>
      <GestureDetector gesture={Gesture.Simultaneous(pan, pinch, twice)}>
        <View style={{ width: S, height: H, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[{ width: w * k, height: h * k, flexShrink: 0 }, style]}>
            <Image source={{ uri: photo.uri }} style={{ width: '100%', height: '100%' }} contentFit="fill" />
          </Animated.View>
          {/* Dark outside the window, a thin line on it. */}
          <View pointerEvents="none" style={{ position: 'absolute', left: (S - W) / 2 - H, top: (H - D) / 2 - H, width: W + H * 2, height: D + H * 2, borderWidth: H, borderColor: dark, borderRadius: round ? W / 2 + H : 0 }} />
          <View pointerEvents="none" style={{ position: 'absolute', left: (S - W) / 2 + 1, top: (H - D) / 2 + 1, width: W - 2, height: D - 2, borderRadius: round ? W / 2 : 0, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)' }} />
        </View>
      </GestureDetector>
      <T size={14} style={{ color: bad ? '#fff' : 'rgba(255,255,255,0.6)', textAlign: 'center', marginTop: 12, paddingHorizontal: 24 }}>{t(bad ? 'somethingWrong' : 'fitPhotoHint')}</T>
    </GestureHandlerRootView>
  );
}
export function PhotoCropper({ photo, shape = 'round', onDone, onCancel }: Omit<Props, 'photo' | 'shape'> & { photo: Picked | null; shape?: Shape }) {
  return <Modal visible={Boolean(photo)} animationType="slide" onRequestClose={onCancel}>{photo ? <Fitter key={photo.uri} photo={photo} shape={shape} onDone={onDone} onCancel={onCancel} /> : null}</Modal>;
}

/** The fitting page as a question: `fit` gives the cut picture, or '' when it was closed. Draw `page` on the screen. */
export function useFitter() {
  const [asked, setAsked] = useState<{ photo: Picked; shape: Shape } | null>(null);
  const answer = useRef<((uri: string) => void) | null>(null);
  const fit = useCallback((photo: Picked, shape: Shape) => new Promise<string>((ok) => { answer.current?.(''); answer.current = ok; setAsked({ photo, shape }); }), []);
  const end = (uri: string) => { setAsked(null); const ok = answer.current; answer.current = null; ok?.(uri); };
  return { fit, page: <PhotoCropper photo={asked?.photo || null} shape={asked?.shape} onDone={end} onCancel={() => end('')} /> };
}
