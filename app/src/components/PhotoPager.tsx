// A wave's photos, the way TikTok's photo mode shows them: one after another on their own (a few
// seconds each, gliding over with an eased slide, then back round to the first), and you can swipe
// through them yourself at any time. Touching the photos holds the turning; letting go gives that
// photo its full time again. A pause (tap) holds it too and carries on with the time that was left.
// The dots under them follow your finger, and the photos after this one are fetched ahead.
import { Image } from 'expo-image';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { FeedAcross, FeedBack, FeedScroll } from '../lib/seeking';
import { useBackSwipe } from '../lib/backSwipe';
import { posted } from '../lib/justPosted';
import { SharpImage } from './SharpImage';
import { MovingPhoto, WholePhoto, type Edits } from './WaveLook';
import { Platform, Pressable, View } from 'react-native';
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
  /** On the beat: seconds each stays, cutting straight over. */ pace?: number;
  /** The first photo's height over its width. */ ratio?: number;
  /** Where the dots sit, from the bottom. */
  dotsBottom?: number;
};

export function PhotoPager({ photos, width, height, fit, playing, active = true, onIndex, onTap, onLong, dotsBottom = 10, motion, ratio, pace }: Props) {
  const HOLD = (pace || PHOTO_SECONDS) * 1000;
  const count = photos.length;
  const ref = useAnimatedRef<Animated.ScrollView>();
  const offset = useSharedValue(0);
  const target = useSharedValue(0);
  const gliding = useSharedValue(false);
  const live = useSharedValue(0);
  const [index, setIndex] = useState(0);
  const at = useRef(0);
  const touching = useRef(false);
  const left = useRef(HOLD);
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
    target.value = withTiming(i * width, pace ? { duration: 90, easing: Easing.out(Easing.quad) } : i === 0 ? BACK_ROUND : SLIDE, (done) => { if (done) gliding.value = false; });
  };

  const stop = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; left.current = Math.max(250, left.current - (Date.now() - since.current)); } };
  const go = () => {
    if (timer.current || count < 2) return;
    since.current = Date.now();
    timer.current = setTimeout(() => {
      timer.current = null;
      left.current = HOLD;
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
    stop();
    // Once it's out of sight: half of it is still there as you swipe away.
    const id = setTimeout(() => {
      left.current = HOLD;
      cancelAnimation(target); gliding.value = false;
      at.current = 0; live.value = 0; setIndex(0);
      scrollToStart();
    }, 700);
    return () => clearTimeout(id);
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
    left.current = HOLD;
    if (playing) go();
  };
  const settle = useRef<any>(null);

  // In a feed: at the last photo the same swipe goes on to the page's own.
  const feed = useContext(FeedScroll); const across = useContext(FeedAcross);
  const leave = useContext(FeedBack); const out = useBackSwipe(Boolean(leave) && index === 0 && count > 1, () => leave?.());
  const own = useMemo(() => (across && feed ? Gesture.Native().simultaneousWithExternalGesture(across, feed) : null), [across, feed]);
  // (A browser takes every sideways swipe for itself; from the last photo it leaves the one onwards alone.)
  const onward = Platform.OS === 'web' && own && index === count - 1 ? ({ touchAction: 'pan-y pan-left' } as any) : null;
  const pages = (
      <Animated.ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false} bounces={count > 1 && !own} scrollEventThrottle={16}
        style={{ position: 'absolute', top: 0, left: 0, width, height }} onScroll={onScroll}
        onScrollBeginDrag={() => { if (settle.current) clearTimeout(settle.current); grab(); }}
        // Paging always ends in momentum on a phone; this catches a slow drag that doesn't.
        onScrollEndDrag={(e) => { const x = e.nativeEvent.contentOffset.x; settle.current = setTimeout(() => settled(offset.value || x), 450); }}
        onMomentumScrollEnd={(e) => { if (settle.current) clearTimeout(settle.current); if (touching.current) settled(e.nativeEvent.contentOffset.x); }}>
        {photos.map((u, i) => (
          <Pressable key={u + i} onPress={onTap} onLongPress={onLong} delayLongPress={450} style={[{ width, height, overflow: 'hidden' }, onward]}>
            <MovingPhoto motion={motion} on={playing && i === index} show={i === index} seconds={HOLD / 1000}>{fit === 'contain' ? <WholePhoto uri={u} zoom={motion ? 1.16 : 1} width={width} height={height} ratio={i ? undefined : ratio} /> : <SharpImage zoom={motion ? 1.16 : 1} source={{ uri: posted(u) }} style={{ width: '100%', height: '100%' }} contentFit={fit} cachePolicy="memory-disk" recyclingKey={u} />}</MovingPhoto>
          </Pressable>
        ))}
      </Animated.ScrollView>
  );
  return (
    <>
      {own ? <GestureDetector gesture={leave ? Gesture.Race(out, own) : own}>{pages}</GestureDetector> : pages}
      {count > 1 ? <Dots count={count} index={index} bottom={dotsBottom} /> : null}
    </>
  );
}

/** Small round dots, the one you're on in full white. More than five: five at a time, sliding along. */
function Dots({ count, index, bottom }: { count: number; index: number; bottom: number }) {
  const STEP = 12, SHOWN = Math.min(5, count);
  const first = Math.max(0, Math.min(count - SHOWN, index - 2));
  const x = useSharedValue(0);
  useEffect(() => { x.value = withTiming(-first * STEP, { duration: 260, easing: Easing.out(Easing.cubic) }); }, [first]); // eslint-disable-line react-hooks/exhaustive-deps
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View pointerEvents="none" accessibilityLabel={`${index + 1}/${count}`} style={{ position: 'absolute', bottom, alignSelf: 'center', width: SHOWN * STEP, height: 8, overflow: 'hidden', zIndex: 5 }}>
      <Animated.View style={[{ flexDirection: 'row', height: 8, width: count * STEP }, slide]}>
        {Array.from({ length: count }, (_, i) => <Dot key={i} on={i === index} />)}
      </Animated.View>
    </View>
  );
}

function Dot({ on }: { on: boolean }) {
  const o = useSharedValue(on ? 1 : 0.4);
  useEffect(() => { o.value = withTiming(on ? 1 : 0.4, { duration: 180 }); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <View style={{ width: 12, height: 8, alignItems: 'center', justifyContent: 'center' }}><Animated.View style={[{ width: 6.5, height: 6.5, borderRadius: 3.5, backgroundColor: '#fff' }, style]} /></View>;
}
