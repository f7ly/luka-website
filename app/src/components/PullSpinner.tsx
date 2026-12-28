// Pull to refresh, like Instagram's (the iPhone's own): pull the page down and grey petals appear
// one by one in the gap that opens above it; a light tap once you've pulled far enough; let go and
// the page stays down a moment with the petals turning while it really loads again, then slides back.
// The phone's own control can't be used for this here: it sits under the status bar and the
// floating top buttons (out of sight), and it doesn't hold the page down on these screens.
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import Animated, { cancelAnimation, Easing, Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';

const PULL = 72; // how far to pull before it refreshes
const HOLD = 58; // how far the page stays down while it loads
const SIZE = 28;

/** The page's pull: feed it the scroll position, and put `spacer` at the top of the page. */
export function usePullToRefresh(onRefresh?: () => Promise<unknown> | unknown) {
  const hold = useSharedValue(0);
  const busy = useSharedValue(0);
  const armed = useSharedValue(0);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(onRefresh);
  latest.current = onRefresh;
  const tap = () => { if (Platform.OS === 'ios') require('../lib/haptics').impactAsync(require('../lib/haptics').ImpactFeedbackStyle.Light).catch(() => {}); };
  const start = async () => {
    if (!latest.current) { busy.value = 0; return; }
    setRefreshing(true);
    hold.value = withTiming(HOLD, { duration: 200 });
    const began = Date.now();
    try { await latest.current(); } catch { /* the page shows what it has */ }
    // Turning for about a second at least, as in Instagram.
    setTimeout(() => {
      hold.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) });
      busy.value = 0;
      setRefreshing(false);
    }, Math.max(0, 1000 - (Date.now() - began)));
  };
  const onScroll = (y: number) => {
    'worklet';
    if (y < -PULL && !armed.value && !busy.value) { armed.value = 1; runOnJS(tap)(); }
    if (y > -PULL * 0.5) armed.value = 0;
  };
  const onEnd = (y: number) => {
    'worklet';
    if (y < -PULL && !busy.value) { busy.value = 1; runOnJS(start)(); }
  };
  const spacer = useAnimatedStyle(() => ({ height: hold.value }));
  return { hold, busy, refreshing, onScroll, onEnd, spacer };
}

/** The petals in the gap above the page (`top`: where the page starts, under any top bar). */
export function PullSpinner({ y, hold, busy, refreshing, top, light }: { y: SharedValue<number>; hold?: SharedValue<number>; busy?: SharedValue<number>; refreshing: boolean; top: number; light?: boolean }) {
  const { colors } = useSettings();
  const place = useAnimatedStyle(() => {
    const gap = Math.max(0, -y.value) + (hold ? hold.value : 0);
    return { opacity: gap > 10 ? 1 : 0, transform: [{ translateY: Math.max(0, (gap - SIZE) / 2) }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top, left: 0, right: 0, alignItems: 'center', zIndex: 20 }, place]}>
      <Petals y={y} busy={busy} spinning={refreshing} color={light ? '#ffffff' : colors.theme ? colors.muted : '#9a9aa0'} />
    </Animated.View>
  );
}

/** The iPhone's spinner, drawn here so it can fill in as you pull: eight petals, then turning. */
export function Petals({ y, busy, spinning, color, size = SIZE }: { y?: SharedValue<number>; busy?: SharedValue<number>; spinning: boolean; color: string; size?: number }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    if (spinning) turn.value = withRepeat(withTiming(360, { duration: 900, easing: Easing.steps(8, true) }), -1, false);
    else { cancelAnimation(turn); turn.value = 0; }
  }, [spinning]); // eslint-disable-line react-hooks/exhaustive-deps
  const wheel = useAnimatedStyle(() => ({ transform: [{ rotate: turn.value + 'deg' }] }));
  return (
    <Animated.View style={[{ width: size, height: size }, wheel]}>
      {Array.from({ length: 8 }, (_, i) => <Petal key={i} i={i} y={y} busy={busy} spinning={spinning} color={color} size={size} />)}
    </Animated.View>
  );
}

function Petal({ i, y, busy, spinning, color, size }: { i: number; y?: SharedValue<number>; busy?: SharedValue<number>; spinning: boolean; color: string; size: number }) {
  const style = useAnimatedStyle(() => {
    // Turning: a trail, brightest at the front. Pulling: each petal shows as the pull reaches it.
    if (spinning || (busy && busy.value)) return { opacity: 0.25 + 0.75 * (i / 7) };
    const pulled = y ? Math.max(0, -y.value) : 0;
    return { opacity: interpolate(pulled, [10 + i * (PULL - 10) / 8, 10 + (i + 1) * (PULL - 10) / 8], [0, 1], Extrapolation.CLAMP) };
  }, [spinning]);
  const w = Math.max(2, size * 0.1);
  const h = size * 0.27;
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, width: size, height: size, alignItems: 'center', transform: [{ rotate: i * 45 + 'deg' }] }}>
      <Animated.View style={[{ width: w, height: h, borderRadius: w / 2, backgroundColor: color }, style]} />
    </View>
  );
}
