// One of the pages behind Waves' bar, laid over the feed: it fades in where it stands and out again, and stays as you left it.
import { useEffect, useState, type ReactNode } from 'react';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

export function Place({ on, under, keep, children }: { on: boolean; /** Another page is coming over this one: it holds still until covered. */ under?: boolean; /** A feed: only see-through while away, so it never loses its place. */ keep?: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(on);
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    cancelAnimation(p);
    if (on) { setShown(true); p.value = withTiming(1, { duration: 190, easing: Easing.out(Easing.quad) }); return; }
    const gone = (done?: boolean) => { 'worklet'; if (done) runOnJS(setShown)(false); };
    p.value = under ? withDelay(200, withTiming(0, { duration: 1 }, gone)) : withTiming(0, { duration: 170, easing: Easing.out(Easing.quad) }, gone);
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: p.value }));
  return <Animated.View pointerEvents={on ? 'auto' : 'none'} accessibilityElementsHidden={!on} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: on && !keep ? 1 : 0, display: keep || on || shown ? 'flex' : 'none' }, look]}>{children}</Animated.View>;
}
