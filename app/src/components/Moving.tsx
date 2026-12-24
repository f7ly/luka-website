// Small moving parts used across the app: play turning into pause, a tab's icon lifting when it's picked, a
// title sliding over to the next song's.
import { useEffect, useRef, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { pop, settle } from '../lib/motion';
import type { IconName } from './icons';
import { Icon } from './ui';

/** Play and pause turning into each other. */
export function PlayIcon({ playing, size, color }: { playing: boolean; size: number; color?: string }) {
  const p = useSharedValue(playing ? 1 : 0);
  useEffect(() => { p.value = withSpring(playing ? 1 : 0, settle); }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const pause = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0.35, 0.75], [0, 1], 'clamp'), transform: [{ scale: interpolate(p.value, [0, 1], [0.5, 1]) }, { rotate: `${(1 - p.value) * -45}deg` }] as const }));
  const play = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0.25, 0.65], [1, 0], 'clamp'), transform: [{ scale: interpolate(p.value, [0, 1], [1, 0.5]) }, { rotate: `${p.value * 45}deg` }] as const }));
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[{ position: 'absolute' }, pause]}><Icon name="pause" size={size} color={color} /></Animated.View>
      <Animated.View style={[{ position: 'absolute' }, play]}><Icon name="play" size={size} color={color} /></Animated.View>
    </View>
  );
}

/** A tab's icon: filled when it's the one you're on, with a small lift as you land on it. */
export function TabIcon({ on, name, off, size, color, children }: { on: boolean; name: IconName; off: IconName; size: number; color?: string; /** A drawing of its own in place of the icon. */ children?: ReactNode }) {
  const s = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } if (on) s.value = withSequence(withTiming(0.82, { duration: 70 }), withSpring(1, pop)); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }, { translateY: (1 - s.value) * -6 }] as const }));
  return <Animated.View style={style}>{children || <Icon name={on ? name : off} size={size} color={color} />}</Animated.View>;
}

/** What's inside slides out and the next slides in when `k` changes (a song's title, a cover). */
export function Swap({ k, children, style, from = 14 }: { k: string | number; children: ReactNode; style?: StyleProp<ViewStyle>; from?: number }) {
  const x = useSharedValue(1);
  const was = useRef(k);
  useEffect(() => { if (was.current === k) return; was.current = k; x.value = 0; x.value = withSpring(1, settle); }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  const moving = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [0, 0.7], [0, 1], 'clamp'), transform: [{ translateY: (1 - x.value) * from }] }));
  return <Animated.View style={[style, moving]}>{children}</Animated.View>;
}

/** Pops when `on` becomes true (a like, a save). */
export function Pop({ on, children }: { on: boolean; children: ReactNode }) {
  const s = useSharedValue(1);
  const was = useRef(on);
  useEffect(() => { if (on && !was.current) s.value = withSequence(withTiming(0.7, { duration: 80 }), withSpring(1, pop)); was.current = on; }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** The line under the tab you're on: one line that glides from tab to tab. `at` counts from where reading starts. */
export function TabLine({ at, count, rtl, color, inset = 0.3 }: { at: number; count: number; rtl?: boolean; color: string; /** How much of each tab it leaves empty. */ inset?: number }) {
  const x = useSharedValue(at); const w = useSharedValue(0);
  const place = rtl ? count - 1 - at : at;
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; x.value = place; } else x.value = withSpring(place, settle); }, [place]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: w.value ? 1 : 0, width: (w.value / Math.max(1, count)) * (1 - inset), transform: [{ translateX: (w.value / Math.max(1, count)) * (x.value + inset / 2) }] }));
  return <View pointerEvents="none" onLayout={(e) => { w.value = e.nativeEvent.layout.width; }} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2.5 }}><Animated.View style={[{ height: 2.5, borderRadius: 2, backgroundColor: color }, style]} /></View>;
}
