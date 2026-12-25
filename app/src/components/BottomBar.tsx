// The bar at the bottom, the same on every page that has one: a capsule floating over the page, a lighter oval behind the page
// you're on that slides to the next, and in the middle (when there's one) the wide +.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { clear } from '../lib/themes';
import type { IconName } from './icons';
import { Icon, Press } from './ui';

const TALL = 64, SIDE = 22, IN = 6, OVAL = 52, PLUS = 56, ROOM = 5;
/** From the screen's bottom: where the bar begins to float, and where its top is. */
const under = (inset: number) => (inset > 18 ? inset - 4 : 14);
export const barTop = (inset: number) => under(inset) + TALL;

export type BarItem = { key: string; icon: IconName; /** The page you're on: its filled one. */ iconOn: IconName; label: string; on: boolean; onPress: () => void; /** Something new is waiting there. */ dot?: boolean };
export function BottomBar({ items, plus, inset, dark, fade, children }: { items: BarItem[]; plus?: { label: string; onPress: () => void }; inset: number; /** On a video: dark whatever the app wears. */ dark?: boolean; /** The page goes out under it. */ fade?: boolean; /** Over the bar; told where each item's middle is. */ children?: (middle: (i: number) => number) => ReactNode }) {
  const { colors, rtl } = useSettings(); const { width } = useWindowDimensions();
  const night = dark || colors.dark; const themed = !dark && Boolean(colors.theme);
  const ink = themed ? colors.text : night ? '#ffffff' : '#000000';
  const wide = Math.min(width - SIDE * 2, 460); const step = (wide - IN * 2 - (plus ? PLUS + ROOM * 2 : 0)) / items.length; const half = items.length / 2;
  // Where an item stands, counted from the left whatever way it's read.
  const leftOf = (i: number) => { const n = rtl ? items.length - 1 - i : i; return IN + n * step + (plus && n >= half ? PLUS + ROOM * 2 : 0); };
  const at = items.findIndex((x) => x.on); const spot = leftOf(Math.max(0, at));
  const x = useSharedValue(spot); const shown = useSharedValue(at < 0 ? 0 : 1);
  useEffect(() => { x.value = withSpring(spot, { damping: 26, stiffness: 260, mass: 0.8 }); shown.value = at < 0 ? 0 : 1; }, [spot, at < 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const oval = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateX: x.value }] }));
  const one = (i: BarItem) => (
    <Press key={i.key} haptic onPress={i.onPress} scaleTo={0.9} accessibilityRole="tab" accessibilityLabel={i.label} accessibilityState={{ selected: i.on }} style={{ width: step, height: TALL, alignItems: 'center', justifyContent: 'center' }}>
      <View>
        <Icon name={i.on ? i.iconOn : i.icon} size={27} color={ink} />
        {i.dot && !i.on ? <View pointerEvents="none" style={{ position: 'absolute', top: -1.5, right: -9, width: 9, height: 9, borderRadius: 5, backgroundColor: dark ? colors.over : colors.red }} /> : null}
      </View>
    </Press>
  );
  const main = dark ? colors.over : colors.solid; const mainInk = dark ? colors.overText : colors.solidText; const middle = Math.ceil(half);
  return (
    <View pointerEvents="box-none" style={{ height: barTop(inset), alignItems: 'center' }}>
      {fade ? <LinearGradient pointerEvents="none" colors={[clear(colors.bg, 0), colors.bg]} locations={[0, 0.78]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: barTop(inset) + 34 }} /> : null}
      <View style={{ width: wide, height: TALL, borderRadius: TALL / 2, paddingHorizontal: IN, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', backgroundColor: themed ? clear(colors.raised, 0.94) : night ? 'rgba(24,25,29,0.94)' : 'rgba(240,241,243,0.94)' }}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: TALL / 2, borderWidth: StyleSheet.hairlineWidth, borderColor: themed ? colors.line : night ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.14)' }]} />
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: (TALL - OVAL) / 2, width: step, height: OVAL, borderRadius: OVAL / 2, backgroundColor: themed ? clear(colors.text, 0.14) : night ? 'rgba(255,255,255,0.17)' : 'rgba(0,0,0,0.085)' }, oval]} />
        {items.slice(0, plus ? middle : undefined).map(one)}
        {plus ? (
          <Press haptic onPress={plus.onPress} hitSlop={8} scaleTo={0.92} accessibilityLabel={plus.label} style={{ width: PLUS, height: 46, borderRadius: 23, marginHorizontal: ROOM, alignItems: 'center', justifyContent: 'center', backgroundColor: main }}><Icon name="w-plus-b" size={26} color={mainInk} /></Press>
        ) : null}
        {plus ? items.slice(middle).map(one) : null}
      </View>
      {children?.((i) => (width - wide) / 2 + leftOf(i) + step / 2)}
    </View>
  );
}
