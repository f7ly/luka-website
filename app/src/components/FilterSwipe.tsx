// Filters by swiping across the picture, like TikTok's: the next one comes in from the side under the finger, and its
// name shows in the middle for a moment.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeOut, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { FILTERS, FilterTint } from './WaveLook';
import { Icon, T } from './ui';

export function FilterSwipe({ filter, width, onPick, onTap, off }: { filter?: string; width: number; onPick: (key: string) => void; onTap: () => void; /** Only shows the filter. */ off?: boolean }) {
  const { t } = useSettings();
  const at = Math.max(0, FILTERS.findIndex((f) => f.key === (filter || '')));
  const x = useSharedValue(0);
  const [side, setSide] = useState<0 | 1 | -1>(0);
  const [name, setName] = useState('');
  const first = useRef(true);
  const other = side ? FILTERS[(at + side + FILTERS.length) % FILTERS.length].key : '';
  // Its name, whichever way it was picked.
  useEffect(() => { x.value = 0; setSide(0); if (first.current) { first.current = false; return; } const f = FILTERS[at]; setName(t(f.word)); const id = setTimeout(() => setName(''), 1000); return () => clearTimeout(id); }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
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

const ALL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const; const GLIDE = { duration: 260, easing: Easing.out(Easing.cubic) };
const tick = () => { if (Platform.OS === 'ios') require('../lib/haptics').selectionAsync().catch(() => {}); };
/** One look's name: the one that's on is large, in the middle; the others stand small beside it. */
function LookName({ word, at, on, wide, onWide, onPress }: { word: string; at: number; on: boolean; wide: number; onWide: (w: number) => void; onPress: () => void }) {
  const { colors } = useSettings(); const x = useSharedValue(at); const big = useSharedValue(on ? 1 : 0); const known = useRef(false);
  useEffect(() => { if (!wide) return; x.value = known.current ? withTiming(at, GLIDE) : at; big.value = known.current ? withTiming(on ? 1 : 0, GLIDE) : on ? 1 : 0; known.current = true; }, [at, on, wide]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: 0.55 + big.value * 0.45, transform: [{ translateX: x.value }, { scale: SMALL + big.value * (1 - SMALL) }] as any }));
  return (
    <Animated.View onLayout={(e) => onWide(e.nativeEvent.layout.width)} style={[{ position: 'absolute', left: -wide / 2, opacity: wide ? 1 : 0 }, look]}>
      <Pressable onPress={onPress} hitSlop={8} accessibilityLabel={word}><T weight="bold" size={34} numberOfLines={1} style={{ color: colors.text, letterSpacing: -1.4, lineHeight: 44 }}>{word}</T></Pressable>
    </Animated.View>
  );
}
const SMALL = 18 / 34;
/** Choosing a filter: before on one side of the line and after on the other, both on the picture itself. The line goes with
 *  the finger; a swipe anywhere else takes the next filter. */
export function FilterCompare({ filter, width: W, height: H, onPick }: { filter?: string; width: number; height: number; onPick: (key: string) => void }) {
  const { t, colors } = useSettings(); const at = Math.max(0, FILTERS.findIndex((f) => f.key === (filter || '')));
  const line = useSharedValue(W / 2); const begun = useSharedValue(0); const holds = useSharedValue(false);
  const take = (d: 1 | -1) => { const n = at + d; if (n < 0 || n >= FILTERS.length) return; tick(); onPick(FILTERS[n].key); };
  const latest = useRef(take); latest.current = take; const step = (d: 1 | -1) => latest.current(d);
  const pan = Gesture.Pan().maxPointers(1).minDistance(4)
    .onBegin((e) => { holds.value = Math.abs(e.x - line.value) < 34; begun.value = line.value; })
    .onUpdate((e) => { if (holds.value) line.value = Math.max(22, Math.min(W - 22, begun.value + e.translationX)); })
    .onEnd((e) => { if (!holds.value && (Math.abs(e.translationX) > W * 0.14 || Math.abs(e.velocityX) > 500)) runOnJS(step)(e.translationX < 0 ? 1 : -1); });
  // What's after the line, seen through a window that moves; the look itself stays where the picture is.
  const after = useAnimatedStyle(() => ({ transform: [{ translateX: line.value }] })); const stays = useAnimatedStyle(() => ({ transform: [{ translateX: -line.value }] })); const bar = useAnimatedStyle(() => ({ transform: [{ translateX: line.value }] }));
  const [wides, setWides] = useState<Record<string, number>>({}); const GAP = 26; const tall = Math.round(H * 0.826);
  const places = FILTERS.map((f, i) => { const half = (k: number) => ((wides[FILTERS[k].key] || 60) * (k === at ? 1 : SMALL)) / 2; let x = 0; for (let k = at; k < i; k++) x += half(k) + GAP + half(k + 1); for (let k = at; k > i; k--) x -= half(k) + GAP + half(k - 1); return x; });
  return (
    <View style={ALL}>
      <GestureDetector gesture={pan}><View collapsable={false} accessibilityLabel={t('filters')} style={[ALL, { overflow: 'hidden' }]}>
        <Animated.View style={[ALL, { overflow: 'hidden' }, after]}><Animated.View style={[ALL, stays]}><FilterTint filter={filter} /></Animated.View></Animated.View>
        <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.72)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 204 }} />
        <Animated.View style={[{ position: 'absolute', left: -1.5, top: 0, width: 3, height: tall, borderRadius: 2, backgroundColor: colors.over }, bar]}>
          <View style={{ position: 'absolute', left: -20.5, top: H * 0.435, width: 44, height: 44, borderRadius: 22, flexDirection: 'row', gap: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.over }}><Icon name="w-back-b" size={15} color={colors.overText} /><Icon name="w-next-b" size={15} color={colors.overText} /></View>
        </Animated.View>
      </View></GestureDetector>
      <View pointerEvents="box-none" style={{ position: 'absolute', left: W / 2, bottom: 38, width: 0, height: 44 }}>
        {FILTERS.map((f, i) => <LookName key={f.key || 'none'} word={t(f.word)} at={places[i]} on={i === at} wide={wides[f.key] || 0} onWide={(w) => setWides((v) => (Math.abs((v[f.key] || 0) - w) < 0.5 ? v : { ...v, [f.key]: w }))} onPress={() => { tick(); onPick(f.key); }} />)}
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 26, flexDirection: 'row', justifyContent: 'center', gap: 6 }}>{FILTERS.map((f, i) => <View key={f.key || 'none'} style={{ width: i === at ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: colors.over, opacity: i === at ? 1 : 0.4 }} />)}</View>
    </View>
  );
}
