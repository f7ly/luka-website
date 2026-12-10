// A sheet that follows the finger, like Spotify's song menu: it opens as a floating card on the lower
// half, a drag up opens it to the full screen (solid, the whole list scrolls), a drag down or a tap
// outside closes it. The dark behind it fades in on its own; only the card slides.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, PanResponder, Platform, Pressable, ScrollView, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, Extrapolation } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { Glass } from './ui';

const SNAP = { damping: 26, stiffness: 260, mass: 0.9 };

export function DragSheet({ visible, onClose, onGone, header, children }: { visible: boolean; onClose: () => void; /** After it has slid away. */ onGone?: () => void; header?: ReactNode; children: ReactNode }) {
  const { colors } = useSettings();
  const { height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const [full, setFull] = useState(false);
  const fullRef = useRef(false);
  const atTop = useRef(true);
  const [contentHeight, setContentHeight] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  const top = useSharedValue(H);
  const start = useRef(0);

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

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    // Vertical drags belong to the sheet, except while the full list is scrolled down (then the list
    // scrolls, and a pull down at its top moves the sheet again).
    onMoveShouldSetPanResponderCapture: (_, g) => {
      if (Math.abs(g.dy) < 6 || Math.abs(g.dy) < Math.abs(g.dx)) return false;
      if (!fullRef.current) return true;
      return atTop.current && g.dy > 0;
    },
    onPanResponderGrant: () => { start.current = top.value; },
    onPanResponderMove: (_, g) => {
      const { FULL: f, H: h } = geometry.current;
      let next = start.current + g.dy;
      // Past the top it pulls back (a little give, like iOS).
      if (next < f) next = f - Math.sqrt(f - next) * 3;
      top.value = Math.min(h, next);
    },
    onPanResponderRelease: (_, g) => {
      const { HALF: half, FULL: f } = geometry.current;
      const now = top.value;
      if (g.vy > 1.1 || now > half + 110) return snapTo('close');
      if (fullRef.current) return snapTo(g.vy > 0.5 || now > f + (half - f) * 0.45 ? 'half' : 'full');
      if (canGrowRef.current && (g.vy < -0.45 || now < half - (half - f) * 0.3)) return snapTo('full');
      return snapTo('half');
    },
    onPanResponderTerminate: () => snapTo(fullRef.current ? 'full' : 'half'),
  })).current;
  const canGrowRef = useRef(canGrow);
  canGrowRef.current = canGrow;

  const sheet = useAnimatedStyle(() => {
    // 0 at half, 1 at full: the card loses its side gaps and turns solid.
    const p = interpolate(top.value, [HALF, FULL], [0, 1], Extrapolation.CLAMP);
    const side = GAP * (1 - p);
    return { top: top.value, left: side, right: side, bottom: (GAP + insets.bottom * 0.4) * (1 - p) };
  });
  const solid = useAnimatedStyle(() => ({ opacity: interpolate(top.value, [HALF, FULL], [0, 1], Extrapolation.CLAMP) }));
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(top.value, [H, HALF], [0, 1], Extrapolation.CLAMP) }));

  if (!mounted) return null;
  const measure = (e: LayoutChangeEvent) => { const h = Math.round(e.nativeEvent.layout.height); if (Math.abs(h - contentHeight) > 4) setContentHeight(h); };
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' }, shade]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" />
      </Animated.View>
      <Animated.View {...pan.panHandlers} style={[{ position: 'absolute' }, sheet]}>
        <Glass radius={30} intensity={70} style={{ flex: 1, overflow: 'hidden' }}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.dark ? '#2a2a2c' : '#f2f2f4' }, solid]} />
          <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: colors.faint, marginTop: 9 }} />
          <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); if (Math.abs(h - headerHeight) > 2) setHeaderHeight(h); }}>{header}</View>
          <ScrollView
            scrollEnabled={full}
            bounces={full}
            onScroll={(e) => { atTop.current = e.nativeEvent.contentOffset.y <= 1; }}
            scrollEventThrottle={16}
            contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
          >
            <View onLayout={measure}>{children}</View>
          </ScrollView>
        </Glass>
      </Animated.View>
    </Modal>
  );
}
