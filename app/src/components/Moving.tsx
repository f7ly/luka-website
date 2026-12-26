// Small moving parts used across the app: play turning into pause, a title sliding over to the next song's.
import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';
import Animated, { Easing, interpolate, runOnUI, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { pop, settle } from '../lib/motion';
import { useSettings } from '../lib/settings';
import type { IconName } from './icons';
import { Icon, Press } from './ui';

const SIGNS = { play: require('../../assets/signs/play.svg'), pause: require('../../assets/signs/pause.svg'), next: require('../../assets/signs/next.svg') };
/** Play, pause, next and previous are drawn, not written: a drawing keeps its edges sharp while it moves. */
export function Sign({ name, size, color }: { name: 'play' | 'pause' | 'next' | 'previous'; size: number; color?: string }) {
  const { colors } = useSettings();
  return <Image source={SIGNS[name === 'previous' ? 'next' : name]} tintColor={color ?? colors.text} style={{ width: size, height: size, transform: name === 'previous' ? [{ scaleX: -1 }] : undefined }} contentFit="contain" priority="high" />;
}

const GOES = 70; const COMES = 90;
/** Two signs in one place, one at a time: the old one goes, and only then the new one comes. Below nothing it's `off`, above it's `on`,
 *  so the two can't be seen together however fast it's pressed. */
export function Turn({ on, off, now }: { on: ReactNode; off: ReactNode; now: boolean }) {
  const v = useSharedValue(now ? 1 : -1); const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const to = now ? 1 : -1;
    runOnUI(() => {
      'worklet';
      const come = withTiming(to, { duration: COMES, easing: Easing.linear });
      v.value = v.value * to >= 0 ? come : withSequence(withTiming(0, { duration: GOES * Math.min(1, Math.abs(v.value)), easing: Easing.linear }), come);
    })();
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps
  const up = useAnimatedStyle(() => ({ opacity: Math.max(0, v.value) })); const down = useAnimatedStyle(() => ({ opacity: Math.max(0, -v.value) }));
  return <View testID="turn"><Animated.View style={down}>{off}</Animated.View><Animated.View style={[{ position: 'absolute', top: 0, left: 0 }, up]}>{on}</Animated.View></View>;
}
/** Play and pause, one in the other's place. */
export function PlayIcon({ playing, size, color }: { playing: boolean; size: number; color?: string }) {
  return <Turn now={playing} off={<Sign name="play" size={size} color={color} />} on={<Sign name="pause" size={size} color={color} />} />;
}

/** The button that plays and pauses. Its sign turns as the finger lands, waits for nothing, and goes back only if the press didn't happen. */
export function PlayButton({ playing, size, color, onPress, children, ...press }: { playing: boolean; size: number; color?: string; onPress: () => void; children?: ReactNode } & Omit<ComponentProps<typeof Press>, 'onPress' | 'children'>) {
  const { t } = useSettings();
  const [guess, setGuess] = useState<boolean | null>(null); const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const later = (ms: number) => { if (wait.current) clearTimeout(wait.current); wait.current = setTimeout(() => setGuess(null), ms); };
  useEffect(() => { if (guess === playing) setGuess(null); }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (wait.current) clearTimeout(wait.current); }, []);
  return (
    <Press haptic song accessibilityLabel={t(playing ? 'pause' : 'play')} {...press}
      onPressIn={(e) => { if (wait.current) clearTimeout(wait.current); setGuess(!playing); press.onPressIn?.(e); }}
      onPressOut={(e) => { later(120); press.onPressOut?.(e); }}
      onPress={() => { later(700); onPress(); }}>
      {children}<PlayIcon playing={guess ?? playing} size={size} color={color} />
    </Press>
  );
}

/** A tab's icon: filled when it's the one you're on. It never grows or shrinks. */
export function TabIcon({ on, name, off, size, color, children }: { on: boolean; name: IconName; off: IconName; size: number; color?: string; /** A drawing of its own in place of the icon. */ children?: ReactNode }) {
  return <View>{children || <Icon name={on ? name : off} size={size} color={color} />}</View>;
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
