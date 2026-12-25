// How much has gone, as a ring: drawn from two halves, each turning into view.
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

export function Ring({ part, size, line, color = '#fff', back = 'rgba(255,255,255,0.28)', children }: { part: number; size: number; line: number; color?: string; back?: string; children?: ReactNode }) {
  const p = useSharedValue(part);
  useEffect(() => { p.value = withTiming(part, { duration: 350, easing: Easing.out(Easing.quad) }); }, [part]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useAnimatedStyle(() => ({ transform: [{ rotate: `${-135 + Math.min(0.5, p.value) * 360}deg` }] }));
  const second = useAnimatedStyle(() => ({ transform: [{ rotate: `${-135 + Math.max(0, p.value - 0.5) * 360}deg` }] }));
  const arc = { width: size, height: size, borderRadius: size / 2, borderWidth: line, borderColor: 'transparent' } as const;
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: line, borderColor: back }} />
      <View style={{ position: 'absolute', left: size / 2, width: size / 2, height: size, overflow: 'hidden' }}><Animated.View style={[arc, { position: 'absolute', left: -size / 2, borderTopColor: color, borderRightColor: color }, first]} /></View>
      <View style={{ position: 'absolute', left: 0, width: size / 2, height: size, overflow: 'hidden' }}><Animated.View style={[arc, { position: 'absolute', left: 0, borderBottomColor: color, borderLeftColor: color }, second]} /></View>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
    </View>
  );
}
