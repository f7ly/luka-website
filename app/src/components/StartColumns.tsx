// Behind the first page: three columns of waves everyone can see, drifting slowly, one of them the other way.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { api, peek } from '../lib/api';
import { useStill } from './MovingLogo';

const GAP = 8; const WAVES = '/api/app/w/explore?page=0';
const START = [-40, -96, -14];
type Got = { waves: { poster?: string; images?: string[] }[] };
const covers = (r?: Got | null) => [...new Set((r?.waves || []).map((w) => w.poster || w.images?.[0] || '').filter(Boolean))].slice(0, 12);

function Column({ pics, wide, tall, start, back, on, day }: { day?: boolean; pics: string[]; wide: number; tall: number; start: number; back?: boolean; on: boolean }) {
  const y = useSharedValue(0); const whole = pics.length * (tall + GAP);
  useEffect(() => {
    if (!on || !whole) return;
    y.value = 0; y.value = withRepeat(withTiming(1, { duration: whole * 75, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(y);
  }, [on, whole]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ transform: [{ translateY: start - whole * (back ? 1 - y.value : y.value) }] }));
  return <Animated.View style={[{ width: wide, gap: GAP }, look]}>{[...pics, ...pics, ...pics].map((uri, i) => <Image key={i} source={{ uri }} style={{ width: wide, height: tall, borderRadius: 26, backgroundColor: day ? '#eff0f3' : '#101114' }} contentFit="cover" transition={250} />)}</Animated.View>;
}

export function StartColumns({ on, day }: { day?: boolean; /** Its page is the one in front. */ on: boolean }) {
  const { width } = useWindowDimensions(); const still = useStill(); const [pics, setPics] = useState(() => covers(peek<Got>(WAVES, null)));
  useEffect(() => { let live = true; api<Got>(WAVES).then((r) => { if (live) setPics((x) => (x.length ? x : covers(r))); }).catch(() => {}); return () => { live = false; }; }, []);
  if (pics.length < 3) return null;
  const wide = (width - GAP * 2) / 3; const tall = wide * 1.42;
  const each = [0, 1, 2].map((c) => { const own = pics.filter((_, i) => i % 3 === c); return own.length > 2 ? own : [...own, ...pics.filter((_, i) => i % 3 !== c)].slice(0, 4); });
  return <Animated.View pointerEvents="none" entering={FadeIn.duration(700)} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row', gap: GAP, overflow: 'hidden' }}>{each.map((p, i) => <Column key={i} pics={p} wide={wide} tall={tall} start={START[i]} back={i === 1} on={on && !still} day={day} />)}</Animated.View>;
}
