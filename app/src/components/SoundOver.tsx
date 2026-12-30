// A story's song: its page comes in from the side over the story, which waits behind it, and goes back the way it came.
import { useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';
import { BackHandler, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SoundView } from '../app/sound';
import { ClockOver } from '../lib/clock';
import { instead } from '../lib/instead';
import { useSettings } from '../lib/settings';

const EDGE = 26;
export function SoundOver({ id, onClose }: { id: number; onClose: () => void }) {
  const { width } = useWindowDimensions(); const x = useSharedValue(width); const going = useRef(false); const nav = useNavigation<any>(); const { colors } = useSettings();
  const back = () => { if (going.current) return; going.current = true; x.value = withTiming(width, { duration: 260, easing: Easing.out(Easing.cubic) }, () => { runOnJS(onClose)(); }); };
  useEffect(() => {
    x.value = withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) });
    const key = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    // Something opened from it that would lie under the story: the story goes, and this page takes its place behind it.
    const off = nav.addListener('state', (e: any) => { const next = instead(e?.data?.state || nav.getState(), { id: String(id) }); if (next) nav.dispatch({ type: 'RESET', payload: next, target: next.key }); });
    return () => { key.remove(); off(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pull = Gesture.Pan().activeOffsetX(8).failOffsetY([-14, 14])
    .onUpdate((e) => { x.value = Math.max(0, e.translationX); })
    .onEnd((e) => { if (e.translationX > width * 0.3 || e.velocityX > 600) runOnJS(back)(); else x.value = withTiming(0, { duration: 200 }); });
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 60 }, move]}>
      <ClockOver dark={colors.dark} />
      <SoundView id={String(id)} onBack={back} />
      <GestureDetector gesture={pull}><View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: EDGE }} /></GestureDetector>
    </Animated.View>
  );
}
