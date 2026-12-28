// The bar at the bottom, the same on every page that has one: a capsule of clear glass floating over the page (Apple's Liquid Glass where the
// phone has it), a lighter oval behind the page you're on that slides to the next, and in the middle (when there's one) the wide +.
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { clear } from '../lib/themes';
import type { IconName } from './icons';
import { Icon, liquid, Press } from './ui';

const TALL = 64, IN = 6, OVAL = 52, PLUS = 56, ROOM = 5;
/** What the bar is made of: it bends and lets through what's under it, and gives where it's pressed. Older phones and the browser: a light blur. */
function Clear({ night, film, hue, style, children }: { night: boolean; /** Over a film: the clearest there is. Over a page, where a white button can pass under white icons, Apple's own for bars. */ film?: boolean; /** A little of the theme's. */ hue?: string; style: ViewStyle; children: ReactNode }) {
  const veil = hue || (film ? 'rgba(10,11,14,0.2)' : night ? 'rgba(10,11,14,0.5)' : 'rgba(255,255,255,0.5)');
  if (liquid) return <GlassView glassEffectStyle={film ? 'clear' : 'regular'} isInteractive colorScheme={night ? 'dark' : 'light'} tintColor={film ? veil : hue} style={style}>{children}</GlassView>;
  return (
    <View style={style}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: TALL / 2, overflow: 'hidden' }]}><BlurView intensity={film ? 24 : 40} tint={night ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /><View style={[StyleSheet.absoluteFill, { backgroundColor: veil }]} /></View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: TALL / 2, borderWidth: StyleSheet.hairlineWidth, borderColor: night ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.14)' }]} />
      {children}
    </View>
  );
}
/** From the screen's bottom: where the bar begins to float, and where its top is. */
const under = (inset: number) => (inset > 18 ? inset - 4 : 14);
export const barTop = (inset: number) => under(inset) + TALL;

export type BarItem = { key: string; icon: IconName; /** The page you're on: its filled one. */ iconOn: IconName; label: string; on: boolean; onPress: () => void; /** Something new is waiting there. */ dot?: boolean };
export function BottomBar({ items, plus, inset, dark, film, fade, children }: { items: BarItem[]; plus?: { label: string; onPress: () => void }; inset: number; /** On a video: dark whatever the app wears. */ dark?: boolean; /** A video passes under it. */ film?: boolean; /** The page goes out under it. */ fade?: boolean; /** Over the bar; told where each item's middle is. */ children?: (middle: (i: number) => number) => ReactNode }) {
  const { colors, rtl } = useSettings(); const { width } = useWindowDimensions();
  const night = dark || colors.dark; const themed = !dark && Boolean(colors.theme);
  const ink = themed ? colors.text : night ? '#ffffff' : '#000000';
  const wide = Math.min(width - (items.length > 4 ? 14 : 22) * 2, 460); const middle = Math.floor(items.length / 2);
  // The + stays in the middle: each side of it is as wide as the other, shared among what's there.
  const side = (wide - IN * 2 - PLUS - ROOM * 2) / 2; const stepOf = (i: number) => (!plus ? (wide - IN * 2) / items.length : side / (i < middle ? middle : items.length - middle));
  // Where an item stands, counted from the left whatever way it's read.
  const leftOf = (i: number) => { const before = !plus ? i * stepOf(i) : i < middle ? i * stepOf(i) : side + PLUS + ROOM * 2 + (i - middle) * stepOf(i); return rtl ? wide - IN - before - stepOf(i) : IN + before; };
  const at = items.findIndex((x) => x.on); const spot = leftOf(Math.max(0, at)); const room = stepOf(Math.max(0, at));
  const x = useSharedValue(spot); const shown = useSharedValue(at < 0 ? 0 : 1); const across = useSharedValue(room);
  useEffect(() => { x.value = withSpring(spot, { damping: 26, stiffness: 260, mass: 0.8 }); across.value = withSpring(room, { damping: 26, stiffness: 260, mass: 0.8 }); shown.value = at < 0 ? 0 : 1; }, [spot, room, at < 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const oval = useAnimatedStyle(() => ({ opacity: shown.value, width: across.value, transform: [{ translateX: x.value }] }));
  const one = (i: BarItem, n: number) => (
    <Press key={i.key} haptic onPress={i.onPress} scaleTo={0.9} accessibilityRole="tab" accessibilityLabel={i.label} accessibilityState={{ selected: i.on }} style={{ width: stepOf(n), height: TALL, alignItems: 'center', justifyContent: 'center' }}>
      <View>
        <Icon name={i.on ? i.iconOn : i.icon} size={27} color={ink} />
        {i.dot && !i.on ? <View pointerEvents="none" style={{ position: 'absolute', top: -1.5, right: -9, width: 9, height: 9, borderRadius: 5, backgroundColor: dark ? colors.over : colors.red }} /> : null}
      </View>
    </Press>
  );
  return (
    <View pointerEvents="box-none" style={{ height: barTop(inset), alignItems: 'center' }}>
      {fade ? <LinearGradient pointerEvents="none" colors={[clear(colors.bg, 0), clear(colors.bg, 0.55)]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: barTop(inset) + 34 }} /> : null}
      <Clear night={night} film={film} hue={themed ? clear(colors.raised, 0.35) : undefined} style={{ width: wide, height: TALL, borderRadius: TALL / 2, paddingHorizontal: IN, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: (TALL - OVAL) / 2, height: OVAL, borderRadius: OVAL / 2, backgroundColor: themed ? clear(colors.text, 0.14) : night ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.085)' }, oval]} />
        {items.slice(0, plus ? middle : undefined).map((i, n) => one(i, n))}
        {plus ? (
          <Press haptic onPress={plus.onPress} hitSlop={8} scaleTo={0.92} accessibilityLabel={plus.label} style={{ width: PLUS, height: 46, borderRadius: 23, marginHorizontal: ROOM, alignItems: 'center', justifyContent: 'center', backgroundColor: themed ? clear(colors.text, 0.1) : night ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.4)', borderWidth: 1, borderColor: themed ? clear(colors.text, 0.4) : night ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.22)' }}><Icon name="w-plus-b" size={26} color={ink} /></Press>
        ) : null}
        {plus ? items.slice(middle).map((i, n) => one(i, n + middle)) : null}
      </Clear>
      {children?.((i) => (width - wide) / 2 + leftOf(i) + stepOf(i) / 2)}
    </View>
  );
}
