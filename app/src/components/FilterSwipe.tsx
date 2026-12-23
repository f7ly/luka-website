// Filters by swiping across the picture, like TikTok's: the next one comes in from the side under the finger, and its
// name shows in the middle for a moment.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeOut, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { FILTERS, FilterTint } from './WaveLook';
import { T } from './ui';

export function FilterSwipe({ filter, width, onPick, onTap, off }: { filter?: string; width: number; onPick: (key: string) => void; onTap: () => void; /** Only shows the filter. */ off?: boolean }) {
  const { lang } = useSettings();
  const at = Math.max(0, FILTERS.findIndex((f) => f.key === (filter || '')));
  const x = useSharedValue(0);
  const [side, setSide] = useState<0 | 1 | -1>(0);
  const [name, setName] = useState('');
  const first = useRef(true);
  const other = side ? FILTERS[(at + side + FILTERS.length) % FILTERS.length].key : '';
  // Its name, whichever way it was picked.
  useEffect(() => { x.value = 0; setSide(0); if (first.current) { first.current = false; return; } const f = FILTERS[at]; setName(lang === 'ar' ? f.ar : f.en); const id = setTimeout(() => setName(''), 1000); return () => clearTimeout(id); }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  const take = (d: 1 | -1) => onPick(FILTERS[(at + d + FILTERS.length) % FILTERS.length].key);
  const swipe = Gesture.Pan().activeOffsetX([-16, 16]).failOffsetY([-18, 18]).maxPointers(1)
    .onUpdate((e) => { const to = e.translationX < 0 ? 1 : -1; if ((x.value < 0 ? 1 : x.value > 0 ? -1 : 0) !== to) runOnJS(setSide)(to); x.value = e.translationX; })
    .onEnd((e) => {
      const go = Math.abs(e.translationX) > width * 0.22 || Math.abs(e.velocityX) > 600; const d = e.translationX < 0 ? 1 : -1;
      x.value = withTiming(go ? -d * width : 0, { duration: 180, easing: Easing.out(Easing.cubic) }, (done) => { if (done && go) runOnJS(take)(d as 1 | -1); });
    });
  const tap = Gesture.Tap().maxDuration(260).onEnd((_e, ok) => { if (ok) runOnJS(onTap)(); });
  // Two windows that meet at the finger; what's in each stays where it is.
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] })); const aIn = useAnimatedStyle(() => ({ transform: [{ translateX: -x.value }] }));
  const b = useAnimatedStyle(() => ({ transform: [{ translateX: x.value + side * width }] })); const bIn = useAnimatedStyle(() => ({ transform: [{ translateX: -x.value - side * width }] }));
  const all = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
  const look = (
    <View style={{ ...all, overflow: 'hidden' }}>
      <Animated.View style={[all, { overflow: 'hidden' }, a]}><Animated.View style={[all, aIn]}><FilterTint filter={filter} /></Animated.View></Animated.View>
      {side ? <Animated.View style={[all, { overflow: 'hidden' }, b]}><Animated.View style={[all, bIn]}><FilterTint filter={other || undefined} /></Animated.View></Animated.View> : null}
    </View>
  );
  return (
    <>
      {off ? <View pointerEvents="none" style={all}>{look}</View> : <GestureDetector gesture={Gesture.Exclusive(swipe, tap)}><View collapsable={false} style={all}>{look}</View></GestureDetector>}
      {name ? <Animated.View key={name} pointerEvents="none" entering={FadeIn.duration(140)} exiting={FadeOut.duration(260)} style={{ ...all, bottom: '34%', alignItems: 'center', justifyContent: 'center' }}><T size={27} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 }}>{name}</T></Animated.View> : null}
    </>
  );
}
