// Just switched to new code: the picture of the screen as it was stands still over everything while the app comes up
// under it and goes back to the same place, then fades away. Nothing is seen of the change.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { coverBeforeUpdate, onBackInPlace } from '../lib/app-updates';

export function Handover() {
  const [picture, setPicture] = useState(coverBeforeUpdate);
  const seen = useSharedValue(1);
  useEffect(() => {
    if (!picture) return;
    const clear = () => setPicture('');
    const go = () => { seen.value = withTiming(0, { duration: 260, easing: Easing.inOut(Easing.quad) }, (done) => { if (done) runOnJS(clear)(); }); };
    // The place is back; a moment for it to draw. Never longer than a few seconds, whatever happens under it.
    let soon: any; const off = onBackInPlace(() => { clearTimeout(soon); soon = setTimeout(go, 650); });
    const last = setTimeout(go, 4500);
    return () => { off(); clearTimeout(soon); clearTimeout(last); };
  }, [picture]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: seen.value }));
  if (!picture) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 1000 }, look]}>
      <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="none" priority="high" onError={() => setPicture('')} />
    </Animated.View>
  );
}
