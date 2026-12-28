// The app's switch: white with a black dot on a dark page, the other way round on a light one. Off, it's grey with a white dot.
import { useEffect } from 'react';
import * as Haptics from '../lib/haptics';
import { Platform, Pressable } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';

const WIDE = 50, TALL = 30, DOT = 24, GAP = 3;
export function Switch({ value, onValueChange, disabled, accessibilityLabel }: { value: boolean; onValueChange?: (on: boolean) => void; disabled?: boolean; accessibilityLabel?: string }) {
  const { colors, rtl } = useSettings();
  const p = useSharedValue(value ? 1 : 0);
  useEffect(() => { p.value = withTiming(value ? 1 : 0, { duration: 200 }); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const { on, off, onDot } = colors; const way = rtl ? -1 : 1;
  const ground = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.value, [0, 1], [off, on]) }), [on, off]);
  const dot = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.value, [0, 1], ['#ffffff', onDot]), transform: [{ translateX: way * p.value * (WIDE - DOT - GAP * 2) }] }), [onDot, way]);
  const turn = () => { if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {}); onValueChange?.(!value); };
  return (
    <Pressable onPress={turn} disabled={disabled} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: value, disabled }} accessibilityLabel={accessibilityLabel} style={{ width: WIDE, height: TALL, opacity: disabled ? 0.45 : 1 }}>
      <Animated.View style={[{ flex: 1, borderRadius: TALL / 2 }, ground]}>
        <Animated.View style={[{ position: 'absolute', top: GAP, [rtl ? 'right' : 'left']: GAP, width: DOT, height: DOT, borderRadius: DOT / 2 }, dot]} />
      </Animated.View>
    </Pressable>
  );
}
