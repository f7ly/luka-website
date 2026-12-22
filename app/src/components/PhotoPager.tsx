// A wave's photos, the way TikTok's photo mode shows them: one after another on their own (a few
// seconds each, gliding over with an eased slide, then back round to the first), and you can swipe
// through them yourself at any time. Touching the photos holds the turning; letting go gives that
// photo its full time again. A pause (tap) holds it too and carries on with the time that was left.
// The dots under them follow your finger, and the photos after this one are fetched ahead.
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { MovingPhoto, type Edits } from './WaveLook';
import { Pressable, View } from 'react-native';
import Animated, { cancelAnimation, Easing, runOnJS, scrollTo, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/** How long each photo stays before the next one slides in. */
export const PHOTO_SECONDS = 3.5;
const SLIDE = { duration: 480, easing: Easing.bezier(0.33, 0, 0.15, 1) };
const BACK_ROUND = { duration: 650, easing: Easing.bezier(0.45, 0, 0.2, 1) };

type Props = {
  photos: string[]; width: number; height: number; fit: 'cover' | 'contain';
  /** Turning on its own: on while the wave is on screen and not paused. */
  playing: boolean;
  /** Back to the first photo when the wave goes off screen. */
  active?: boolean;
  onIndex?: (index: number) => void;
  onTap?: (e: any) => void; onLong?: () => void;
  /** Each photo moves slowly while it shows. */ motion?: Edits['motion'];
  /** Where the dots sit, from the bottom. */
  dotsBottom?: number;
};

export function PhotoPager({ photos, width, height, fit, playing, active = true, onIndex, onTap, onLong, dotsBottom = 10, motion }: Props) {
  const count = photos.length;
  const ref = useAnimatedRef<Animated.ScrollView>();
  const offset = useSharedValue(0);
  const target = useSharedValue(0);
  const gliding = useSharedValue(false);
  const live = useSharedValue(0);
  const [index, setIndex] = useState(0);
  const at = useRef(0);
  const touching = useRef(false);
  const left = useRef(PHOTO_SECONDS * 1000);
  const since = useRef(0);
  const timer = useRef<any>(null);

  const show = (i: number) => { if (i === at.current) return; at.current = i; setIndex(i); onIndex?.(i); };
  // The dots follow the finger: the photo more than half on screen is the one you're on.
  const onScroll = useAnimatedScrollHandler((e) => {
    offset.value = e.contentOffset.x;
    const i = Math.max(0, Math.min(count - 1, Math.round(e.contentOffset.x / width)));
    if (i !== live.value && !gliding.value) { live.value = i; runOnJS(show)(i); }
  });
  // Our own slide (eased, a little slower than the system's), drawn on the UI thread.
  useAnimatedReaction(() => target.value, (x) => { if (gliding.value) scrollTo(ref, x, 0, false); });
  const glide = (i: number) => {
    gliding.value = true;
    target.value = offset.value;
    live.value = i;
    show(i);
    target.value = withTiming(i * width, i === 0 ? BACK_ROUND : SLIDE, (done) => { if (done) gliding.value = false; });
  };

  const stop = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; left.current = Math.max(250, left.current - (Date.now() - since.current)); } };
  const go = () => {
    if (timer.current || count < 2) return;
    since.current = Date.now();
    timer.current = setTimeout(() => {
      timer.current = null;
      left.current = PHOTO_SECONDS * 1000;
      glide((at.current + 1) % count);
      go();
    }, left.current);
  };
  useEffect(() => {
    if (playing && !touching.current) go(); else stop();
    return stop;
  }, [playing, count]); // eslint-disable-line react-hooks/exhaustive-deps
  // Off screen: back to the first photo, its full time ready.
  useEffect(() => {
    if (active) return;
    stop(); left.current = PHOTO_SECONDS * 1000;
    cancelAnimation(target); gliding.value = false;
    at.current = 0; live.value = 0; setIndex(0);
    scrollToStart();
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const scrollToStart = () => { (ref as any).current?.scrollTo?.({ x: 0, animated: false }); };
  // The next photos load before they're needed.
  useEffect(() => { if (active && count > 1) Image.prefetch(photos.slice(1, 6)).catch(() => {}); }, [active, count]); // eslint-disable-line react-hooks/exhaustive-deps

  // Your finger takes over: the turning holds until you let go, then that photo gets its full time.
  const grab = () => { touching.current = true; stop(); cancelAnimation(target); gliding.value = false; };
  const settled = (x: number) => {
    touching.current = false;
    const i = Math.max(0, Math.min(count - 1, Math.round(x / width)));
    live.value = i; show(i);
    left.current = PHOTO_SECONDS * 1000;
    if (playing) go();
  };
  const settle = useRef<any>(null);

  return (
    <>
      <Animated.ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false} bounces={count > 1} scrollEventThrottle={16}
        style={{ position: 'absolute', top: 0, left: 0, width, height }} onScroll={onScroll}
        onScrollBeginDrag={() => { if (settle.current) clearTimeout(settle.current); grab(); }}
        // Paging always ends in momentum on a phone; this catches a slow drag that doesn't.
        onScrollEndDrag={(e) => { const x = e.nativeEvent.contentOffset.x; settle.current = setTimeout(() => settled(offset.value || x), 450); }}
        onMomentumScrollEnd={(e) => { if (settle.current) clearTimeout(settle.current); if (touching.current) settled(e.nativeEvent.contentOffset.x); }}>
        {photos.map((u, i) => (
          <Pressable key={u + i} onPress={onTap} onLongPress={onLong} delayLongPress={450} style={{ width, height, overflow: 'hidden' }}>
            <MovingPhoto motion={motion} on={playing && i === index} show={i === index} seconds={PHOTO_SECONDS}><Image source={{ uri: u }} style={{ width: '100%', height: '100%' }} contentFit={fit} cachePolicy="memory-disk" recyclingKey={u} /></MovingPhoto>
          </Pressable>
        ))}
      </Animated.ScrollView>
      {count > 1 && count <= 20 ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: dotsBottom, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 4, zIndex: 5 }}>
          {photos.map((_, i) => <Dot key={i} on={i === index} />)}
        </View>
      ) : null}
    </>
  );
}

function Dot({ on }: { on: boolean }) {
  const w = useSharedValue(on ? 16 : 6);
  useEffect(() => { w.value = withTiming(on ? 16 : 6, { duration: 220, easing: Easing.out(Easing.cubic) }); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ width: w.value, opacity: 0.45 + ((w.value - 6) / 10) * 0.55 }));
  return <Animated.View style={[{ height: 6, borderRadius: 3, backgroundColor: '#fff' }, style]} />;
}
