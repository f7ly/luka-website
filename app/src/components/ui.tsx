// Shared building blocks with the website's look: glass panels, springy buttons, covers, text.
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { spring } from '../lib/theme';
import { Icon } from './icons';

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
        writingDirection: 'auto',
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

/** A YouTube thumbnail in HD, falling back to the smaller one older videos always have. */
function lowerThumb(uri: string) {
  return /i\.ytimg\.com\/vi\/[^/]+\/(hq720|maxresdefault)\.jpg/.test(uri) ? uri.replace(/(hq720|maxresdefault)\.jpg/, 'hqdefault.jpg') : '';
}

/** Cover with a quiet fallback when there is no picture. Square by default; `natural` keeps the picture's own shape. */
export function Cover({ uri, size, radius = 6, style, natural = false, maxHeight }: { uri?: string; size: number | `${number}%`; radius?: number; style?: StyleProp<ViewStyle>; natural?: boolean; maxHeight?: number }) {
  const { colors, font } = useSettings();
  const [src, setSrc] = useState(uri);
  const [ratio, setRatio] = useState(1);
  useEffect(() => { setSrc(uri); }, [uri]);
  let shape = natural ? ratio : 1;
  if (natural && maxHeight && typeof size === 'number' && size / shape > maxHeight) shape = size / maxHeight;
  return (
    <View style={[{ width: size as any, aspectRatio: shape, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }, style]}>
      {src
        ? <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} cachePolicy="memory-disk"
            onLoad={(e: any) => { const w = e?.source?.width; const h = e?.source?.height; if (w && h) setRatio(Math.max(0.75, Math.min(1.9, w / h))); }}
            onError={() => { const lower = lowerThumb(src); if (lower && lower !== src) setSrc(lower); }} />
        : <Text style={{ fontFamily: font.bold, color: colors.faint, fontSize: 13 }}>LuKa</Text>}
    </View>
  );
}

/** LuKa's own verified mark: a small rounded seal in the app's ink colour, not a copy of anyone's badge. */
export function VerifiedBadge({ size = 18, onImage = false }: { size?: number; onImage?: boolean }) {
  const { colors } = useSettings();
  const fill = onImage ? '#ffffff' : colors.text;
  const ink = onImage ? '#000000' : colors.bg;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: fill, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }] }}>
      <View style={{ transform: [{ rotate: '-45deg' }] }}>
        <Icon name="checkmark" size={size * 0.72} color={ink} />
      </View>
    </View>
  );
}

/** Row direction that follows the language (right to left in Arabic). */
export function useRow(): ViewStyle {
  const { rtl } = useSettings();
  return { flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' };
}

/** Simple line icons drawn with views, so no icon font is needed. */
export { Icon };
