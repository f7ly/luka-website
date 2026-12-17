// Hearts floating up from your story's Activity, like Instagram's: one for each like (a few at most),
// each drifting a little side to side as it rises and fades.
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Icon } from './ui';

const SHADES = ['#ff3040', '#ff6b81', '#ff8a3d', '#d6249f', '#ff4f6d', '#c13584'];

function Heart({ i, height }: { i: number; height: number }) {
  const p = useSharedValue(0);
  const drift = (i % 2 ? 1 : -1) * (10 + (i * 7) % 14);
  useEffect(() => { p.value = withDelay(i * 260, withTiming(1, { duration: 1900, easing: Easing.out(Easing.quad) })); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({
    opacity: p.value < 0.05 ? p.value * 20 : 1 - Math.max(0, (p.value - 0.55) / 0.45),
    transform: [
      { translateY: -height * p.value },
      { translateX: Math.sin(p.value * Math.PI * 2) * drift },
      { scale: 0.5 + 0.6 * Math.min(1, p.value * 3) },
      { rotate: drift * 0.6 * p.value + 'deg' },
    ] as any,
  }));
  return (
    <Animated.View style={[{ position: 'absolute', bottom: 0, left: 0 }, look]}>
      <Icon name="heart" size={26} color={SHADES[i % SHADES.length]} />
    </Animated.View>
  );
}

export function FloatingHearts({ count, height = 260, left, bottom }: { count: number; height?: number; left: number; bottom: number }) {
  const n = Math.min(8, Math.max(0, count));
  if (!n) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left, bottom, width: 30, height: 30 }}>
      {Array.from({ length: n }, (_, i) => <Heart key={i} i={i} height={height} />)}
    </View>
  );
}
