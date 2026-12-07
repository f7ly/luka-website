// Moving to another account, like Spotify: the screen dims and three dots breathe in the middle
// until the other account's Home is ready.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useAccount } from '../lib/account';

function Dot({ delay }: { delay: number }) {
  const k = useSharedValue(0);
  useEffect(() => {
    k.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 360, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 360, easing: Easing.in(Easing.quad) })), -1));
    return () => cancelAnimation(k);
  }, [delay, k]);
  const style = useAnimatedStyle(() => ({ opacity: 0.45 + 0.55 * k.value, transform: [{ scale: 0.8 + 0.35 * k.value }] }));
  return <Animated.View style={[{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff' }, style]} />;
}

export function SwitchOverlay() {
  const { switching } = useAccount();
  const [shown, setShown] = useState(false);
  const a = useSharedValue(0);
  useEffect(() => {
    if (switching) { setShown(true); a.value = withTiming(1, { duration: 180 }); }
    else a.value = withTiming(0, { duration: 260 }, (done) => { if (done) runOnJS(setShown)(false); });
  }, [switching]); // eslint-disable-line react-hooks/exhaustive-deps
  const fade = useAnimatedStyle(() => ({ opacity: a.value }));
  if (!shown) return null;
  return (
    <Animated.View pointerEvents="auto" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 2000, elevation: 2000, backgroundColor: 'rgba(0,0,0,0.62)', alignItems: 'center', justifyContent: 'center' }, fade]}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Dot delay={0} /><Dot delay={150} /><Dot delay={300} />
      </View>
    </Animated.View>
  );
}
