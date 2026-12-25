// A sheet that follows the finger, like Spotify's song menu: it opens as a floating card on the lower
// half, a drag up opens it to the full screen (solid, the whole list scrolls), a drag down or a tap
// outside closes it. The dark behind it fades in on its own; only the card slides.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, interpolate, runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring, withTiming, Extrapolation } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { Glass } from './ui';
import { ground } from '../lib/themes';

const SNAP = { damping: 26, stiffness: 260, mass: 0.9 };

export function DragSheet({ visible, onClose, onGone, header, children }: { visible: boolean; onClose: () => void; /** After it has slid away. */ onGone?: () => void; header?: ReactNode; children: ReactNode }) {
  const { colors } = useSettings();
  const { height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const [full, setFull] = useState(false);
  const fullRef = useRef(false);
  const [contentHeight, setContentHeight] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  const top = useSharedValue(H);

  const FULL = insets.top + 6;
  const GAP = 10;
  // Half: the lower part of the screen, or just the list's own height when it is short.
  const natural = contentHeight ? H - GAP - insets.bottom - contentHeight - headerHeight - 26 : H * 0.42;
  const HALF = Math.max(H * 0.42, natural, FULL + 40);
  const canGrow = HALF - FULL > 60;
  const geometry = useRef({ HALF, FULL, H });
  geometry.current = { HALF, FULL, H };

  const setFullState = (on: boolean) => { fullRef.current = on; setFull(on); };
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const goneRef = useRef(onGone);
  goneRef.current = onGone;
  const finishClose = () => { setMounted(false); setFullState(false); goneRef.current?.(); };

  // Opening and closing: the card springs up; closing slides it down, then the parent is told.
  useEffect(() => {
    if (visible) {
      setMounted(true);
      setFullState(false);
      top.value = H;
      top.value = withSpring(geometry.current.HALF, SNAP);
    } else if (mounted) {
      top.value = withTiming(H, { duration: 220, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(finishClose)(); });
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  // The list measured after opening: the half height settles to it.
  useEffect(() => { if (visible && !fullRef.current) top.value = withSpring(HALF, SNAP); }, [HALF]); // eslint-disable-line react-hooks/exhaustive-deps

  const snapTo = (where: 'half' | 'full' | 'close') => {
    const g = geometry.current;
    if (where === 'close') { closeRef.current(); return; }
    if (where === 'full' && !fullRef.current && Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    setFullState(where === 'full');
    top.value = withSpring(where === 'full' ? g.FULL : g.HALF, SNAP);
  };

  // The finger moves the card on the UI thread (no lag): anywhere on it while it's half open; when it's
  // full, the list scrolls and a pull down from the list's top moves the card again.
  const scrollY = useSharedValue(0);
  const isFull = useSharedValue(0);
  const from = useSharedValue(0);
  const moving = useSharedValue(0);
  useEffect(() => { isFull.value = full ? 1 : 0; }, [full]); // eslint-disable-line react-hooks/exhaustive-deps
  const settle = (where: 'half' | 'full' | 'close') => snapTo(where);
  const listGesture = Gesture.Native();
  const drag = Gesture.Pan()
    .activeOffsetY([-6, 6]).failOffsetX([-16, 16])
    .simultaneousWithExternalGesture(listGesture)
    .onStart(() => { moving.value = 0; })
    .onUpdate((e) => {
      if (!moving.value) {
        // Full and the list scrolled (or pushed up): the list's to move, not the card.
        if (isFull.value && (scrollY.value > 1 || e.translationY < 0)) return;
        moving.value = 1;
        from.value = top.value - e.translationY;
      }
      let next = from.value + e.translationY;
      if (next < FULL) next = FULL - Math.sqrt(FULL - next) * 3;
      top.value = Math.min(H, next);
    })
    .onEnd((e) => {
      if (!moving.value) return;
      moving.value = 0;
      const v = e.velocityY, now = top.value;
      if (v > 1100 || now > HALF + 110) { runOnJS(settle)('close'); return; }
      if (isFull.value) { runOnJS(settle)(v > 500 || now > FULL + (HALF - FULL) * 0.45 ? 'half' : 'full'); return; }
      if (canGrow && (v < -450 || now < HALF - (HALF - FULL) * 0.3)) { runOnJS(settle)('full'); return; }
      runOnJS(settle)('half');
    });

  const sheet = useAnimatedStyle(() => {
    // 0 at half, 1 at full: the card loses its side gaps and turns solid.
    const p = interpolate(top.value, [HALF, FULL], [0, 1], Extrapolation.CLAMP);
    const side = GAP * (1 - p);
    return { top: top.value, left: side, right: side, bottom: (GAP + insets.bottom * 0.4) * (1 - p) };
  });
  const solid = useAnimatedStyle(() => ({ opacity: interpolate(top.value, [HALF, FULL], [0, 1], Extrapolation.CLAMP) }));
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(top.value, [H, HALF], [0, 1], Extrapolation.CLAMP) }));

  const onList = useAnimatedScrollHandler((e) => { scrollY.value = e.contentOffset.y; });
  if (!mounted) return null;
  const measure = (e: LayoutChangeEvent) => { const h = Math.round(e.nativeEvent.layout.height); if (Math.abs(h - contentHeight) > 4) setContentHeight(h); };
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' }, shade]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" />
      </Animated.View>
      <GestureDetector gesture={drag}>
      <Animated.View style={[{ position: 'absolute' }, sheet]}>
        <Glass radius={30} intensity={70} style={{ flex: 1, overflow: 'hidden' }}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: ground(colors, '#2a2a2c', '#f2f2f4', 'surface') }, solid]} />
          <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: colors.faint, marginTop: 9 }} />
          <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); if (Math.abs(h - headerHeight) > 2) setHeaderHeight(h); }}>{header}</View>
          <GestureDetector gesture={listGesture}>
            <Animated.ScrollView showsVerticalScrollIndicator={false}
              scrollEnabled={full}
              bounces={false}
              onScroll={onList}
              scrollEventThrottle={16}
              contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
            >
              <View onLayout={measure}>{children}</View>
            </Animated.ScrollView>
          </GestureDetector>
        </Glass>
      </Animated.View>
      </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}
