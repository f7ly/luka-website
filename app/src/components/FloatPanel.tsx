// A small panel floating over a video near the foot of the screen: it rises, follows the finger down, and a tap outside
// closes it. Always dark, whatever the app is wearing.
import { useEffect, useRef, type ReactNode } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setBare } from '../lib/seeking';
import { Night, useSettings } from '../lib/settings';

export const FLOAT = { side: 12, foot: 26, round: 40, ground: 'rgba(18,19,23,0.96)' };
export function FloatPanel({ onClose, pad = 14, children }: { onClose: () => void; pad?: number; children: (close: (after?: () => void) => void) => ReactNode }) {
  const { t } = useSettings(); const insets = useSafeAreaInsets();
  const y = useSharedValue(500); const next = useRef<(() => void) | undefined>(undefined);
  useEffect(() => { y.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setBare('foot'); return () => setBare(''); }, []);
  const gone = () => { onClose(); const go = next.current; if (go) setTimeout(go, 60); };
  const close = (after?: () => void) => { next.current = after; y.value = withTiming(500, { duration: 200, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(gone)(); }); };
  const ref = useRef(close); ref.current = close; const shut = () => ref.current();
  const drag = Gesture.Pan().activeOffsetY(10).failOffsetX([-12, 12])
    .onUpdate((e) => { y.value = Math.max(0, e.translationY); })
    .onEnd((e) => { if (e.translationY > 90 || e.velocityY > 900) runOnJS(shut)(); else y.value = withTiming(0, { duration: 180 }); });
  const look = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, 400], [1, 0], Extrapolation.CLAMP) }));
  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close()}>
      <GestureHandlerRootView style={{ flex: 1 }}><Night>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.18)' }, shade]}><Pressable style={{ flex: 1 }} onPress={() => close()} accessibilityRole="button" accessibilityLabel={t('closeWord')} /></Animated.View>
        <GestureDetector gesture={drag}>
          <Animated.View collapsable={false} style={[{ position: 'absolute', left: FLOAT.side, right: FLOAT.side, bottom: Math.max(FLOAT.foot, insets.bottom), maxWidth: 520, alignSelf: 'center', borderRadius: FLOAT.round, backgroundColor: FLOAT.ground, paddingTop: 16, paddingHorizontal: pad, paddingBottom: 14 }, look]}><View>{children(close)}</View></Animated.View>
        </GestureDetector>
      </Night></GestureHandlerRootView>
    </Modal>
  );
}
