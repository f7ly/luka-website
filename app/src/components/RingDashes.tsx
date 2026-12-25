// A story's ring on its way (Instagram's way): dots run round the picture, grow into dashes and close into the ring.
import { memo, useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Animated, { Easing, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { DASHES, RING_TIME, dashAt, placesOf, shadeAt } from '../lib/ring';

type Place = ReturnType<typeof placesOf>[number];
/** A third of a dash (each lies on the curve, so a closed ring is round): the middle one is the dot, the two beside it come out of it. */
const Third = memo(function Third({ place, side, edge, color, fresh, ms }: { place: Place; side: -1 | 0 | 1; edge: number; color: string; fresh: boolean; ms: SharedValue<number> }) {
  // (A hair longer than its place, so that closed they leave no line between them.)
  const third = place.long; const long = third + edge; const at = place.dash;
  const look = useAnimatedStyle(() => {
    const k = dashAt(ms.value, at, fresh); const out = side ? Math.max(0, (k * 3 - 1) / 2) : Math.min(1, k * 3); // how much of this third is filled
    const width = side ? third * out + edge : Math.max(edge, third * out + edge * Math.max(0, k * 3 - 1) / 2);
    return { width, left: side < 0 ? long - width : side ? 0 : (long - width) / 2, opacity: k > 0 && (!side || out > 0) ? 1 : 0 };
  });
  return <View style={{ position: 'absolute', left: place.x - long / 2, top: place.y - edge / 2, width: long, height: edge, transform: [{ rotate: place.turn + 'deg' }] }}><Animated.View style={[{ position: 'absolute', height: edge, borderRadius: edge / 2, backgroundColor: color }, look]} /></View>;
});

/** Goes round once and says so (`onEnd`); a new `turn` goes round again. */
export function RingDashes({ box, edge, corner, shades, fresh, turn, onEnd }: { box: number; edge: number; /** A rounded square's. */ corner?: number; shades: readonly string[]; /** No ring was there before. */ fresh: boolean; turn: number; onEnd: () => void }) {
  const ms = useSharedValue(0);
  const places = useMemo(() => placesOf(box, edge, corner, DASHES * 3), [box, edge, corner]);
  useEffect(() => {
    ms.value = 0; ms.value = withTiming(RING_TIME, { duration: RING_TIME, easing: Easing.linear }, (done) => { if (done) runOnJS(onEnd)(); });
    return () => cancelAnimation(ms);
  }, [turn]); // eslint-disable-line react-hooks/exhaustive-deps
  return <View pointerEvents="none" style={{ position: 'absolute', width: box, height: box }}>{places.map((p, i) => <Third key={i} place={p} side={((i % 3) - 1) as -1 | 0 | 1} edge={edge} color={shadeAt(shades, p.x, p.y, box)} fresh={fresh} ms={ms} />)}</View>;
}
