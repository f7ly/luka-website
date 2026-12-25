// How a wave sits on the screen: any size is shown whole (nothing cut off) on plain black,
// unless it is already about the screen's shape; plus the colour filters picked in the editor.
import type { WordKey } from '../lib/i18n';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, type ReactNode, useState } from 'react';
import { Platform, View } from 'react-native';
import type { Tune } from '../lib/tune';
import type { Clip } from '../lib/waveClips';
import { dropPosted, isPosted, posted } from '../lib/justPosted';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

export type VoiceEffect = 'deep' | 'giant' | 'high' | 'tiny';
export type Edits = { filter?: string; /** The picture tuned by hand. */ tune?: Tune; /** A video cut into clips (they come before the trim and the speed). */ clips?: Clip[]; /** The colour behind a video that doesn't fill the screen. */ back?: string; speed?: number; trimStart?: number; trimEnd?: number; /** Photos turn on the beat: seconds each stays. */ pace?: number; /** How photos move while they show. */ motion?: 'zoom' | 'out' | 'drift'; /** A voice recorded over it: `uri` while it's being made, `url` once posted. */ voice?: { uri?: string; url?: string; path?: string; from: number; seconds: number; volume: number; effect?: VoiceEffect } };

/** Fill the screen only when the picture is within a few percent of the screen's own shape. A phone's browser has bars of its
 *  own over and under the page: what fills the app's screen fills what they leave, with no strips down its sides. */
export function fitFor(width: number, height: number, screenW: number, screenH: number): 'cover' | 'contain' {
  if (!width || !height) return 'contain';
  const ratio = height / width;
  const screen = screenH / screenW;
  return Math.abs(ratio - screen) / screen < (Platform.OS === 'web' && screenW < 500 && ratio > screen ? 0.5 : 0.12) ? 'cover' : 'contain';
}

/** A wave's photo: whole, in its own shape, on plain black.
 *  One nearly as tall as the screen stands on the bar under it, no gap there (what's left goes behind the clock). */
export function WholePhoto({ uri, width, height, ratio }: { uri: string; width: number; height: number; /** Height over width, when known. */ ratio?: number }) {
  const [r, setR] = useState(ratio || 0); const [, again] = useState(0);
  const tall = r > 0 && r * width >= height * 0.8; const fill = Platform.OS === 'web' && r > 0 && r * width > height && fitFor(1, r, width, height) === 'cover';
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: '#000' }}>
      <Image source={{ uri: posted(uri) }} onError={() => { if (isPosted(uri)) { dropPosted(uri); again((n) => n + 1); } }} style={{ width: '100%', height: '100%' }} contentFit={fill ? 'cover' : 'contain'} contentPosition={tall && !fill ? 'bottom' : 'center'} cachePolicy="memory-disk" recyclingKey={uri}
        onLoad={(e) => { const s = e.source; if (s?.width && s?.height) setR(s.height / s.width); }} />
    </View>
  );
}

export const FILTERS: { key: string; word: WordKey; tint: string; /** Two colours from top to bottom, in place of one. */ blend?: [string, string]; /** How it's laid on the picture (where the phone can't, it's a plain tint). */ mode?: 'soft-light' | 'multiply' | 'screen' }[] = [
  { key: '', word: 'sizeNormal', tint: 'transparent' },
  { key: 'warm', word: 'lookWarm', tint: 'rgba(255,140,0,0.16)' },
  { key: 'cool', word: 'lookCool', tint: 'rgba(0,120,255,0.16)' },
  { key: 'vivid', word: 'lookVivid', tint: 'rgba(255,0,110,0.10)' },
  { key: 'rose', word: 'lookRose', tint: 'rgba(255,80,150,0.16)' },
  { key: 'fade', word: 'lookFade', tint: 'rgba(255,255,255,0.18)' },
  { key: 'night', word: 'lookNight', tint: 'rgba(0,0,40,0.30)' },
  { key: 'gold', word: 'lookGold', tint: 'rgba(255,196,60,0.18)' },
  { key: 'mint', word: 'lookMint', tint: 'rgba(60,220,170,0.15)' },
  { key: 'berry', word: 'lookBerry', tint: 'rgba(130,30,160,0.18)' },
  { key: 'sunset', word: 'lookSunset', tint: 'transparent', blend: ['rgba(255,90,60,0.32)', 'rgba(120,40,160,0.24)'] },
  { key: 'dusk', word: 'lookDusk', tint: 'transparent', blend: ['rgba(20,30,90,0.42)', 'rgba(255,130,80,0.16)'] },
  { key: 'film', word: 'lookFilm', tint: 'transparent', blend: ['rgba(235,215,170,0.24)', 'rgba(20,40,40,0.34)'] },
  { key: 'drama', word: 'lookDrama', tint: 'rgba(60,50,75,0.38)', mode: 'multiply' },
  { key: 'glow', word: 'lookGlow', tint: 'rgba(255,185,135,0.24)', mode: 'screen' },
  { key: 'retro', word: 'lookRetro', tint: 'rgba(255,150,60,0.34)', mode: 'soft-light' },
  { key: 'ocean', word: 'lookOcean', tint: 'rgba(0,115,255,0.34)', mode: 'soft-light' },
];

/** The colour filter laid over the picture. */
export function FilterTint({ filter }: { filter?: string }) {
  const f = FILTERS.find((x) => x.key === (filter || ''));
  if (!f || !f.key) return null;
  if (f.blend) return <LinearGradient pointerEvents="none" colors={f.blend} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />;
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: f.tint, ...(f.mode ? { mixBlendMode: f.mode } : {}) } as any} />;
}

/** A photo that moves slowly while it shows (in, out, or across), and stands still when paused. */
export function MovingPhoto({ motion, on, show = true, seconds, children }: { motion?: Edits['motion']; on: boolean; /** It's the one on screen: it starts over each time it comes up. */ show?: boolean; seconds: number; children: ReactNode }) {
  const p = useSharedValue(0);
  // Back to its start out of sight, never as it comes up.
  useEffect(() => { p.value = 0; }, [motion]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (show) return; const id = setTimeout(() => { p.value = 0; }, 700); return () => clearTimeout(id); }, [show]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!motion) return;
    if (on) p.value = withTiming(1, { duration: Math.max(200, (1 - p.value) * (seconds + 0.6) * 1000), easing: Easing.linear });
    else cancelAnimation(p);
  }, [on, show, motion, seconds]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: motion === 'zoom' ? [{ scale: 1 + p.value * 0.14 }] : motion === 'out' ? [{ scale: 1.16 - p.value * 0.14 }] : motion === 'drift' ? [{ scale: 1.14 }, { translateX: (p.value - 0.5) * 34 }] : [] }) as any);
  return <Animated.View style={[{ width: '100%', height: '100%' }, style]}>{children}</Animated.View>;
}
