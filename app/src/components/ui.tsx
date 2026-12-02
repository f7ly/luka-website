// Shared building blocks with the website's look: glass panels, springy buttons, covers, text.
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { spring } from '../lib/theme';
import { Icon } from './icons';
import { absolute as absoluteUrl } from '../lib/api';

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
export function Press({ children, style, scaleTo = 0.94, haptic, ...props }: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle>; scaleTo?: number; haptic?: boolean | 'strong' }) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      {...props}
      style={[style, animated]}
      onPressIn={(event) => {
        scale.value = withSpring(scaleTo, spring);
        // A light tap felt in the hand, like the iPhone's own apps.
        if (haptic && Platform.OS !== 'web') Haptics.impactAsync(haptic === 'strong' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        props.onPressIn?.(event);
      }}
      onPressOut={(event) => { scale.value = withSpring(1, spring); props.onPressOut?.(event); }}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Frosted glass with a thin bright rim. */
/** Apple's own Liquid Glass (iOS 26 and later); older iPhones get the blurred glass. */
export const liquid = Platform.OS === 'ios' && (() => { try { return isLiquidGlassAvailable(); } catch { return false; } })();

export function Glass({ children, style, radius = 22, intensity = 40, tint, interactive }: { children?: ReactNode; style?: StyleProp<ViewStyle>; radius?: number; intensity?: number; tint?: string; interactive?: boolean }) {
  const { colors } = useSettings();
  if (liquid) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interactive} tintColor={tint} colorScheme={colors.dark ? 'dark' : 'light'} style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  }
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassEdge }, style]}>
      <BlurView intensity={intensity} tint={colors.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.glass }]} />
      {children}
    </View>
  );
}

const fromYouTube = (uri?: string) => Boolean(uri && /i\.ytimg\.com\/vi\//.test(uri));

/**
 * Cover with a quiet fallback when there is no picture.
 * `ratio` is the picture's real shape (width / height). A YouTube thumbnail carries black bars
 * around the video; showing it in a frame of the video's own shape with "cover" removes exactly
 * those bars and nothing else, so the picture is never zoomed.
 * Square by default, cut from the middle like music apps. `natural` drops the square and uses
 * the picture's own shape.
 */
/** Data saver: smaller YouTube pictures (the 480px version instead of the full HD one, small channel photos). */
export function lighter(uri: string | undefined, on: boolean) {
  if (!on || !uri) return uri;
  return uri.replace(/maxresdefault|sddefault/, 'hqdefault').replace(/=s\d{3,4}-/, '=s240-');
}

export function Cover({ uri: original, size, radius = 6, style, natural = false, maxHeight, ratio }: { uri?: string; size: number; radius?: number; style?: StyleProp<ViewStyle>; natural?: boolean; maxHeight?: number; ratio?: number | null }) {
  const { colors, font, flags } = useSettings();
  const uri = lighter(original, flags.dataSaver);
  const [loaded, setLoaded] = useState<number | null>(null);
  useEffect(() => { setLoaded(null); }, [uri]);
  // YouTube pictures without a known shape are almost always 16:9 videos.
  const real = ratio || (fromYouTube(uri) ? 16 / 9 : loaded || 1);
  const image = (
    <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} cachePolicy="memory-disk"
      onLoad={(e: any) => { const w = e?.source?.width; const h = e?.source?.height; if (w && h && !fromYouTube(uri)) setLoaded(w / h); }} />
  );
  if (!uri) {
    return (
      <View style={[{ width: size, height: size, borderRadius: radius, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }, style]}>
        <Text style={{ fontFamily: font.bold, color: colors.faint, fontSize: 13 }}>LuKa</Text>
      </View>
    );
  }
  if (natural) {
    // The frame takes the picture's exact shape; very tall pictures get narrower instead of taller.
    let width = size;
    if (maxHeight && width / real > maxHeight) width = maxHeight * real;
    return <View style={[{ width, aspectRatio: real, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.raised }, style]}>{image}</View>;
  }
  // Square frame. A square picture fills it. Any other shape (upright Shorts, wide videos) is shown
  // whole at its real size, never zoomed in, and the space around it is the same picture blurred.
  // The inner frame has the picture's real shape, which drops YouTube's black bars exactly.
  const fits = real > 0.9 && real < 1.12;
  const fill = real >= 1 ? { height: size, width: size * real } : { width: size, height: size / real };
  const whole = real >= 1 ? { width: size, height: size / real } : { height: size, width: size * real };
  return (
    <View style={[{ width: size, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }, style]}>
      {fits ? (
        <View style={[fill, { overflow: 'hidden' }]}>{image}</View>
      ) : (
        <>
          <View style={[fill, { position: 'absolute', overflow: 'hidden' }]}>
            <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={Math.max(8, Math.round(size / 10))} cachePolicy="memory-disk" />
          </View>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.28)' }]} />
          <View style={[whole, { overflow: 'hidden' }]}>{image}</View>
        </>
      )}
    </View>
  );
}

/** A listener's round picture, or the first letter of their name when there is none. */
export function Avatar({ name, uri, size }: { name: string; uri?: string; size: number }) {
  const { colors, font, flags } = useSettings();
  const src = uri ? lighter(absoluteUrl(uri), flags.dataSaver) ?? '' : '';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      {src
        ? <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} cachePolicy="memory-disk" />
        : <Text style={{ fontFamily: font.bold, fontSize: size * 0.42, color: colors.accentText }}>{(name || '?').slice(0, 1).toUpperCase()}</Text>}
    </View>
  );
}

/** The verified mark next to an artist's name: blue, or black for the app's owner. */
export function VerifiedBadge({ size = 18, owner = false }: { size?: number; onImage?: boolean; owner?: boolean }) {
  if (!owner) return <Icon name="checkmark-circle" size={size + 3} color="#4cb3ff" />;
  const box = size + 2;
  return (
    <View style={{ width: box, height: box, borderRadius: box / 2, backgroundColor: '#000', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.85)', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="checkmark" size={size * 0.72} color="#fff" />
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
