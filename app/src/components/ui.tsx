// Shared building blocks with the website's look: glass panels, springy buttons, covers, text.
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { spring } from '../lib/theme';

type Weight = 'regular' | 'medium' | 'bold';

/** Text in the right font for the language, aligned to the start of the reading direction. */
export function T({ weight = 'regular', muted, faint, size = 15, style, ...props }: TextProps & { weight?: Weight; muted?: boolean; faint?: boolean; size?: number }) {
  const { colors, font, rtl } = useSettings();
  return (
    <Text
      {...props}
      style={[{
        fontFamily: font[weight],
        fontSize: size,
        color: muted ? colors.muted : faint ? colors.faint : colors.text,
        textAlign: rtl ? 'right' : 'left',
        writingDirection: rtl ? 'rtl' : 'ltr',
      }, style as StyleProp<TextStyle>]}
    />
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A button that dips when pressed and springs back, like the website's glass buttons. */
export function Press({ children, style, scaleTo = 0.94, ...props }: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle>; scaleTo?: number }) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      {...props}
      style={[style, animated]}
      onPressIn={(event) => { scale.value = withSpring(scaleTo, spring); props.onPressIn?.(event); }}
      onPressOut={(event) => { scale.value = withSpring(1, spring); props.onPressOut?.(event); }}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Frosted glass with a thin bright rim. */
export function Glass({ children, style, radius = 22, intensity = 40 }: { children?: ReactNode; style?: StyleProp<ViewStyle>; radius?: number; intensity?: number }) {
  const { colors } = useSettings();
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassEdge }, style]}>
      <BlurView intensity={intensity} tint={colors.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.glass }]} />
      {children}
    </View>
  );
}

/** Square cover with a quiet fallback when there is no picture. */
export function Cover({ uri, size, radius = 6, style }: { uri?: string; size: number | `${number}%`; radius?: number; style?: StyleProp<ViewStyle> }) {
  const { colors, font } = useSettings();
  return (
    <View style={[{ width: size as any, aspectRatio: 1, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }, style]}>
      {uri
        ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} cachePolicy="memory-disk" />
        : <Text style={{ fontFamily: font.bold, color: colors.faint, fontSize: 13 }}>LuKa</Text>}
    </View>
  );
}

/** Row direction that follows the language (right to left in Arabic). */
export function useRow(): ViewStyle {
  const { rtl } = useSettings();
  return { flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' };
}

/** Simple line icons drawn with views, so no icon font is needed. */
export { Icon } from './icons';
