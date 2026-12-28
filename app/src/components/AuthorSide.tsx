// Who made a wave, beside it: the wave drawn to the left brings their profile in over it with the finger, and drawn back to the
// right it's the same wave, at the same second. (It stands `at` screens along the row `slide` moves.)
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import WaveProfile, { ProfileFace } from '../app/wave-profile';
import { sideAt, UNDER } from '../lib/wavesNav';
import { SIDE_FROM, SIDE_LOST, setSideways, useLastPhoto, useSeeking } from '../lib/seeking';
import type { Wave } from '../lib/waves';
import { Ground } from './Backdrop';

const SMOOTH = { duration: 260, easing: Easing.out(Easing.cubic) };
export function AuthorSide({ at, slide, width, wave, open, onClosed, bar }: { at: number; slide: SharedValue<number>; width: number; /** The one on screen. */ wave?: Wave; open: boolean; onClosed: () => void; /** Waves' own bar steps aside with it. */ bar?: boolean }) {
  // Whose page it is stays the same from the first touch until it's shut.
  const [held, setHeld] = useState<Wave | null>(null);
  const near = useSharedValue(0);
  const begin = () => setHeld((h) => h || wave || null);
  const shut = () => { setHeld(null); onClosed(); };
  useAnimatedReaction(() => Math.max(0, Math.min(1, slide.value / width - at + 1)), (now, was) => {
    near.value = now; if (bar) sideAt.value = now;
    if (now > 0 && !was) runOnJS(begin)();
    if (!now && was) runOnJS(shut)();
  }, [at, width, wave?.id, bar]);
  useEffect(() => () => { setSideways(false); if (bar) sideAt.value = 0; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => { slide.value = withTiming((at - 1) * width, SMOOTH); };
  useEffect(() => { if (!open) return; const sub = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; }); return () => sub.remove(); }, [open, at, width]); // eslint-disable-line react-hooks/exhaustive-deps
  const began = useSharedValue(0);
  const home = Gesture.Pan().activeOffsetX(SIDE_FROM).failOffsetX(-SIDE_FROM).failOffsetY([-SIDE_LOST, SIDE_LOST]).maxPointers(1).enabled(open)
    .onStart((e) => { began.value = e.translationX; runOnJS(setSideways)(true); }).onFinalize(() => { runOnJS(setSideways)(false); })
    .onUpdate((e) => { slide.value = at * width - Math.max(0, e.translationX - began.value); })
    .onEnd((e) => { const x = e.translationX - began.value; slide.value = withTiming((x > width * 0.28 || (e.velocityX > 700 && x > 0) ? at - 1 : at) * width, SMOOTH); });
  const look = useAnimatedStyle(() => ({ transform: [{ translateX: at * width - slide.value }], display: near.value > 0 ? 'flex' : 'none' }));
  const shown = held || wave;
  if (!shown) return null;
  const a = shown.author;
  return (
    <GestureDetector gesture={home}>
      <Animated.View pointerEvents={open ? 'auto' : 'none'} style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width }, look]}>
        {held ? <WaveProfile key={held.id} who={a.artistId ? { kind: 'artist', id: String(a.artistId) } : { kind: 'person', id: String(a.id) }} side={{ wave: held, back, open }} /> : <Ground><ProfileFace wave={shown} /></Ground>}
      </Animated.View>
    </GestureDetector>
  );
}

/** One page of waves by itself: drawn to the left, whoever made the one on screen stands beside it. */
export function useAuthorSide({ wave, on, bottom, bar }: { wave?: Wave; on: boolean; /** Not over the progress line. */ bottom: number; bar?: boolean }) {
  const { width } = useWindowDimensions(); const seeking = useSeeking(); const [open, setOpen] = useState(false); const across = useRef<any>(undefined);
  const slide = useSharedValue(0); const began = useSharedValue(0);
  const came = () => { if (Platform.OS !== 'web') require('../lib/haptics').selectionAsync().catch(() => {}); setOpen(true); };
  const last = useLastPhoto();
  const gesture = Gesture.Pan().withRef(across).activeOffsetX([-SIDE_FROM, 9999]).failOffsetX(12).failOffsetY([-SIDE_LOST, SIDE_LOST]).maxPointers(1).hitSlop({ bottom: -bottom })
    .enabled(on && !seeking && !open && Boolean(wave?.author) && (last || !(wave?.kind === 'photo' && (wave.photos?.length || 0) > 1)))
    .onStart((e) => { began.value = e.translationX; runOnJS(setSideways)(true); }).onFinalize(() => { runOnJS(setSideways)(false); })
    .onUpdate((e) => { slide.value = Math.min(width, Math.max(0, began.value - e.translationX)); })
    .onEnd((e) => {
      const x = began.value - e.translationX; const go = x > width * 0.28 || (e.velocityX < -700 && x > 0);
      slide.value = withTiming(go ? width : 0, { duration: 240, easing: Easing.out(Easing.cubic) }, (done) => { if (done && go) runOnJS(came)(); });
    });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: -slide.value * UNDER }] }));
  return { gesture, moved, open, across, page: <AuthorSide at={1} slide={slide} width={width} wave={wave} open={open} onClosed={() => setOpen(false)} bar={bar} /> };
}
