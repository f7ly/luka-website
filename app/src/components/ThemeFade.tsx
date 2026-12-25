// Over everything: the screen as it was, fading into the new colours (see themeFade.ts).
import { useEffect, useRef, useState } from 'react';
import { Image, Platform, StyleSheet } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { onFade } from '../lib/themeFade';

const frames = (n: number, then: () => void) => { if (n <= 0) then(); else requestAnimationFrame(() => frames(n - 1, then)); };

export function ThemeFade() {
  const [held, setHeld] = useState<string | null>(null);
  const waiting = useRef<(() => void) | null>(null);
  const seen = useSharedValue(1);
  const go = () => { const change = waiting.current; waiting.current = null; change?.(); return Boolean(change); };
  useEffect(() => onFade((change) => {
    // Another one while the first is on its way: that one lands first.
    go();
    if (Platform.OS === 'web') {
      const doc = document as any;
      if (!doc.startViewTransition) { change(); return; }
      try { doc.startViewTransition(() => new Promise<void>((ok) => { change(); setTimeout(() => ok(), 80); })); } catch { change(); }
      return;
    }
    waiting.current = change;
    // Never held up by the picture.
    const late = setTimeout(go, 450);
    (async () => {
      try {
        const file: string = await require('react-native-view-shot').captureScreen({ format: 'jpg', quality: 0.9, result: 'tmpfile' });
        if (waiting.current !== change) return;
        seen.value = 1; setHeld(/^file:/.test(file) ? file : 'file://' + file);
      } catch { clearTimeout(late); if (waiting.current === change) go(); }
    })();
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const done = () => setHeld(null);
  // The picture is up: the colours change under it, and a moment later it goes.
  const up = () => {
    go();
    frames(3, () => { seen.value = withTiming(0, { duration: 320, easing: Easing.out(Easing.quad) }, (over) => { if (over) runOnJS(done)(); }); });
  };
  const look = useAnimatedStyle(() => ({ opacity: seen.value }));
  if (!held) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, look]}>
      <Image source={{ uri: held }} style={StyleSheet.absoluteFill} fadeDuration={0} onLoadEnd={up} />
    </Animated.View>
  );
}
