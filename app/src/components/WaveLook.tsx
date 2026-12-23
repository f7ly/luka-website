// How a wave sits on the screen: any size is shown whole (nothing cut off) over a blurred copy of
// itself, unless it is already about the screen's shape; plus the colour filters picked in the editor.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, type ReactNode, useState } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

export type Edits = { filter?: string; speed?: number; trimStart?: number; trimEnd?: number; /** How photos move while they show. */ motion?: 'zoom' | 'out' | 'drift'; /** A voice recorded over it: `uri` while it's being made, `url` once posted. */ voice?: { uri?: string; url?: string; path?: string; from: number; seconds: number; volume: number } };

/** Fill the screen only when the picture is within a few percent of the screen's own shape. */
export function fitFor(width: number, height: number, screenW: number, screenH: number): 'cover' | 'contain' {
  if (!width || !height) return 'contain';
  const ratio = height / width;
  const screen = screenH / screenW;
  return Math.abs(ratio - screen) / screen < 0.12 ? 'cover' : 'contain';
}

/** A wave's photo: whole, in its own shape, over a soft copy of itself, so nothing around it is black.
 *  One nearly as tall as the screen starts at the very top (what's left goes under the words). */
export function WholePhoto({ uri, width, height, ratio }: { uri: string; width: number; height: number; /** Height over width, when known. */ ratio?: number }) {
  const [r, setR] = useState(ratio || 0);
  const tall = r > 0 && r * width >= height * 0.8;
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <Backdrop uri={uri} light={tall} />
      <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="contain" contentPosition={tall ? 'top' : 'center'} cachePolicy="memory-disk" recyclingKey={uri}
        onLoad={(e) => { const s = e.source; if (s?.width && s?.height) setR(s.height / s.width); }} />
    </View>
  );
}

/** The blurred picture behind one that does not fill the screen, like TikTok. */
export function Backdrop({ uri, light }: { uri?: string | null; /** Barely darkened: it carries the picture on. */ light?: boolean }) {
  if (!uri) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" blurRadius={40} />
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: light ? 'rgba(0,0,0,0.12)' : 'rgba(0,0,0,0.35)' }} />
    </View>
  );
}

export const FILTERS: { key: string; en: string; ar: string; tint: string; /** Two colours from top to bottom, in place of one. */ blend?: [string, string] }[] = [
  { key: '', en: 'Normal', ar: 'عادي', tint: 'transparent' },
  { key: 'warm', en: 'Warm', ar: 'دافي', tint: 'rgba(255,140,0,0.16)' },
  { key: 'cool', en: 'Cool', ar: 'بارد', tint: 'rgba(0,120,255,0.16)' },
  { key: 'vivid', en: 'Vivid', ar: 'حيوي', tint: 'rgba(255,0,110,0.10)' },
  { key: 'rose', en: 'Rose', ar: 'وردي', tint: 'rgba(255,80,150,0.16)' },
  { key: 'fade', en: 'Fade', ar: 'باهت', tint: 'rgba(255,255,255,0.18)' },
  { key: 'night', en: 'Night', ar: 'ليل', tint: 'rgba(0,0,40,0.30)' },
  { key: 'gold', en: 'Gold', ar: 'ذهبي', tint: 'rgba(255,196,60,0.18)' },
  { key: 'mint', en: 'Mint', ar: 'نعناعي', tint: 'rgba(60,220,170,0.15)' },
  { key: 'berry', en: 'Berry', ar: 'توتي', tint: 'rgba(130,30,160,0.18)' },
  { key: 'sunset', en: 'Sunset', ar: 'غروب', tint: 'transparent', blend: ['rgba(255,90,60,0.32)', 'rgba(120,40,160,0.24)'] },
  { key: 'dusk', en: 'Dusk', ar: 'مغرب', tint: 'transparent', blend: ['rgba(20,30,90,0.42)', 'rgba(255,130,80,0.16)'] },
  { key: 'film', en: 'Film', ar: 'فيلم', tint: 'transparent', blend: ['rgba(235,215,170,0.24)', 'rgba(20,40,40,0.34)'] },
];

/** The colour filter laid over the picture. */
export function FilterTint({ filter }: { filter?: string }) {
  const f = FILTERS.find((x) => x.key === (filter || ''));
  if (!f || !f.key) return null;
  if (f.blend) return <LinearGradient pointerEvents="none" colors={f.blend} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />;
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: f.tint }} />;
}

/** A photo that moves slowly while it shows (in, out, or across), and stands still when paused. */
export function MovingPhoto({ motion, on, show = true, seconds, children }: { motion?: Edits['motion']; on: boolean; /** It's the one on screen: it starts over each time it comes up. */ show?: boolean; seconds: number; children: ReactNode }) {
  const p = useSharedValue(0);
  useEffect(() => { if (show) p.value = 0; }, [show, motion]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!motion) return;
    if (on) p.value = withTiming(1, { duration: Math.max(200, (1 - p.value) * (seconds + 0.6) * 1000), easing: Easing.linear });
    else cancelAnimation(p);
  }, [on, show, motion, seconds]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: motion === 'zoom' ? [{ scale: 1 + p.value * 0.14 }] : motion === 'out' ? [{ scale: 1.16 - p.value * 0.14 }] : motion === 'drift' ? [{ scale: 1.14 }, { translateX: (p.value - 0.5) * 34 }] : [] }) as any);
  return <Animated.View style={[{ width: '100%', height: '100%' }, style]}>{children}</Animated.View>;
}
