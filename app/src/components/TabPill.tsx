// The tabs of a profile: a pill glides under the one you're on. There are two rows, one over the other: the outlined ones on the
// page and the filled ones in the pill's own colour. The pill is a window on the second row, so an icon turns as the pill
// passes over it and never grows, shrinks or jumps.
import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { Icon, Press } from './ui';

export const GLIDE = { duration: 300, easing: Easing.bezier(0.3, 0.9, 0.3, 1) };
export const TABS_TALL = 56;
const SIDE = 8, WIDE = 52, TALL = 38, ROW = 48;
export type TabFace = { key: string; label: string; /** Outlined and filled; or one picture for both. */ off?: any; on?: any; image?: any; /** A person in a frame. */ boxed?: boolean };

export function TabPills({ tabs, at, onPick, width, rtl }: { tabs: TabFace[]; at: number; onPick: (key: string) => void; width: number; rtl: boolean }) {
  const { colors } = useSettings(); const shown = rtl ? [...tabs].reverse() : tabs; const cell = (width - SIDE * 2) / Math.max(1, tabs.length);
  const place = SIDE + cell * ((rtl ? tabs.length - 1 - at : at) + 0.5) - WIDE / 2; const x = useSharedValue(place); const was = useRef(tabs.length);
  // A tab that came or went moves the others: the pill is simply there.
  useEffect(() => { x.value = was.current === tabs.length ? withTiming(place, GLIDE) : place; was.current = tabs.length; }, [place, tabs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] })); const inside = useAnimatedStyle(() => ({ transform: [{ translateX: -x.value }] }));
  const face = (f: TabFace, on: boolean) => { const color = on ? colors.solidText : colors.muted; return f.image ? <Image source={f.image} tintColor={color} style={{ width: 27, height: 27 }} /> : f.boxed ? <View style={{ width: 21, height: 21, borderRadius: 6, borderWidth: 1.9, borderColor: color, alignItems: 'center', justifyContent: 'center' }}><Icon name={on ? f.on : f.off} size={14} color={color} /></View> : <Icon name={on ? f.on : f.off} size={23} color={color} />; };
  const row = (on: boolean) => shown.map((f) => <View key={f.key} style={{ width: cell, height: ROW, alignItems: 'center', justifyContent: 'center' }}>{face(f, on)}</View>);
  return (
    <View style={{ width, height: TABS_TALL }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: SIDE, top: 0, flexDirection: 'row' }}>{row(false)}</View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: (ROW - TALL) / 2, width: WIDE, height: TALL, borderRadius: TALL / 2, overflow: 'hidden', backgroundColor: colors.solid }, pill]}>
        <Animated.View style={[{ position: 'absolute', left: SIDE, top: -(ROW - TALL) / 2, flexDirection: 'row' }, inside]}>{row(true)}</Animated.View>
      </Animated.View>
      <View style={{ position: 'absolute', left: SIDE, top: 0, flexDirection: 'row' }}>
        {shown.map((f) => <Press key={f.key} onPress={() => onPick(f.key)} scaleTo={1} accessibilityRole="tab" accessibilityState={{ selected: tabs[at]?.key === f.key }} accessibilityLabel={f.label} style={{ width: cell, height: ROW }}>{null}</Press>)}
      </View>
    </View>
  );
}
