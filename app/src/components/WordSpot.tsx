// Words on a wave while it's being made. Where they are, how big and how turned lives on the UI thread and nowhere else
// while fingers move them; letting go only writes it down. They're drawn once, large, and made smaller, so nothing is
// drawn again or broken into other lines when they're let go: what the finger left is what stays.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { Overlay } from '../lib/waveDraft';
import { drawnAt } from '../lib/wordPlace';

export type WordAt = { x: number; y: number; size: number; rotate: number };
const GLIDE = { duration: 240, easing: Easing.out(Easing.cubic) };
const SOFT = { duration: 110, easing: Easing.out(Easing.quad) };

export function WordSpot({ o, w, h, top, off, hidden, from, onMove, onTap, onDrag, onOver, onDrop, fixed, children }: {
  o: Overlay; /** Moves, but keeps its size (a poll). */ fixed?: boolean; w: number; h: number; /** Where the picture starts on the screen. */ top: number; off?: boolean; /** Being written: kept, unseen. */ hidden?: boolean;
  /** Where it was written (its middle, on the picture): it glides from there. */ from?: { x: number; y: number } | null;
  onMove: (at: WordAt) => void; onTap: () => void; onDrag: (on: boolean) => void; onOver: (on: boolean) => void; onDrop: () => void;
  children: (/** How much larger than seen it's drawn. */ k: number, drawn: Overlay) => ReactNode;
}) {
  const big = fixed ? o.size : drawnAt(o);
  const px = useSharedValue(from ? from.x : o.x * w), py = useSharedValue(from ? from.y : o.y * h);
  const size = useSharedValue(from && o.base ? o.base : o.size), turn = useSharedValue(from ? 0 : o.rotate || 0);
  const mid = useSharedValue(0), midShown = useSharedValue(0), half = useSharedValue(0), halfShown = useSharedValue(0), flat = useSharedValue(0), flatTo = useSharedValue(0), flatShown = useSharedValue(0), over = useSharedValue(0), overShown = useSharedValue(0), fade = useSharedValue(1), hands = useSharedValue(0);
  const ax = useSharedValue(0), ay = useSharedValue(0), n = useSharedValue(0), as = useSharedValue(1), at = useSharedValue(0);
  const now = useRef({ onMove, onTap, onDrag, onOver, onDrop }); now.current = { onMove, onTap, onDrag, onOver, onDrop };
  // What the fingers left, as it was written down: only a change from elsewhere (undo, writing) moves it.
  const mine = useRef(''); const key = [o.x, o.y, o.size, o.rotate || 0, w, h].join();
  const go = (soft: boolean) => {
    const set = (v: { value: number }, to: number) => { v.value = soft ? withTiming(to, GLIDE) : to; };
    set(px, o.x * w); set(py, o.y * h); set(size, o.size); set(turn, o.rotate || 0);
  };
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; mine.current = key; if (from) go(true); return; }
    if (mine.current === key) return;
    mine.current = key; go(false);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Written again: from where it was written, back to its place.
  const seen = useRef(hidden);
  useEffect(() => {
    if (seen.current && !hidden && from) { px.value = from.x; py.value = from.y; size.value = o.base || o.size; turn.value = 0; go(true); }
    seen.current = hidden;
  }, [hidden]); // eslint-disable-line react-hooks/exhaustive-deps

  const tick = () => { if (Platform.OS === 'ios') require('../lib/haptics').selectionAsync().catch(() => {}); };
  const tell = {
    drag: (on: boolean) => now.current.onDrag(on), over: (on: boolean) => now.current.onOver(on), tap: () => now.current.onTap(),
    drop: () => { now.current.onOver(false); now.current.onDrag(false); now.current.onDrop(); },
    done: (x: number, y: number, s: number, r: number) => {
      const p = { x: x / w, y: y / h, size: Math.round(s * 100) / 100, rotate: Math.round((((r % 360) + 540) % 360 - 180) * 10) / 10 };
      mine.current = [p.x, p.y, p.size, p.rotate, w, h].join();
      now.current.onDrag(false); now.current.onMove(p);
    },
  };
  const { drag, over: setOver, tap, drop, done } = tell;
  const least = 12, most = 200, binX = w / 2, binY = top + h - 60;
  const begin = () => { 'worklet'; hands.value += 1; if (hands.value === 1) runOnJS(drag)(true); };
  const end = () => {
    'worklet';
    hands.value = Math.max(0, hands.value - 1);
    if (hands.value) return;
    if (over.value) { over.value = 0; fade.value = withTiming(0, { duration: 160 }, (ok) => { if (ok) runOnJS(drop)(); }); return; }
    // Where it's seen is where it stays; held at the middle or straight, it ends there.
    px.value += (w / 2 - px.value) * midShown.value; py.value += (h / 2 - py.value) * halfShown.value; turn.value += (flatTo.value - turn.value) * flatShown.value;
    const wasMid = mid.value, wasHalf = half.value, wasFlat = flat.value; mid.value = 0; midShown.value = 0; half.value = 0; halfShown.value = 0; flat.value = 0; flatShown.value = 0;
    const x = wasMid ? w / 2 : Math.max(w * 0.03, Math.min(w * 0.97, px.value)), y = wasHalf ? h / 2 : Math.max(h * 0.04, Math.min(h * 0.96, py.value));
    if (x !== px.value) px.value = withTiming(x, SOFT);
    if (y !== py.value) py.value = withTiming(y, SOFT);
    const r = wasFlat ? flatTo.value : turn.value; if (r !== turn.value) turn.value = withTiming(r, SOFT);
    runOnJS(done)(x, y, size.value, r);
  };
  const on = !off;
  const pan = Gesture.Pan().enabled(on).averageTouches(true).minDistance(3)
    .onStart((e) => { begin(); n.value = e.numberOfPointers; ax.value = px.value - e.translationX; ay.value = py.value - e.translationY; })
    .onUpdate((e) => {
      // A finger added or lifted moves the middle of the fingers, not the words.
      if (e.numberOfPointers !== n.value) { n.value = e.numberOfPointers; ax.value = px.value - e.translationX; ay.value = py.value - e.translationY; }
      px.value = ax.value + e.translationX; py.value = ay.value + e.translationY;
      const m = Math.abs(px.value - w / 2) < 6 ? 1 : 0;
      if (m !== mid.value) { mid.value = m; midShown.value = withTiming(m, SOFT); if (m) runOnJS(tick)(); }
      const l = Math.abs(py.value - h / 2) < 6 ? 1 : 0;
      if (l !== half.value) { half.value = l; halfShown.value = withTiming(l, SOFT); if (l) runOnJS(tick)(); }
      const near = Math.abs(e.absoluteX - binX) < 50 && Math.abs(e.absoluteY - binY) < 50 ? 1 : 0;
      if (near !== (over.value > 0 ? 1 : 0)) { over.value = near; overShown.value = withTiming(near, SOFT); runOnJS(setOver)(Boolean(near)); }
    })
    .onFinalize((_e, ok) => { if (n.value) { n.value = 0; end(); } else if (ok) end(); });
  const pinching = useSharedValue(0), turning = useSharedValue(0);
  const pinch = Gesture.Pinch().enabled(on && !fixed)
    .onStart((e) => { begin(); pinching.value = 1; as.value = size.value / (e.scale || 1); })
    .onUpdate((e) => { size.value = Math.max(least, Math.min(most, as.value * e.scale)); })
    .onFinalize(() => { if (pinching.value) { pinching.value = 0; end(); } });
  const rotate = Gesture.Rotation().enabled(on && !fixed)
    .onStart((e) => { begin(); turning.value = 1; at.value = turn.value - (e.rotation * 180) / Math.PI; })
    .onUpdate((e) => {
      const r = at.value + (e.rotation * 180) / Math.PI; turn.value = r;
      const to = Math.round(r / 90) * 90; const f = Math.abs(r - to) < 3 ? 1 : 0;
      if (f !== flat.value) { flat.value = f; if (f) { flatTo.value = to; runOnJS(tick)(); } flatShown.value = withTiming(f, SOFT); }
    })
    .onFinalize(() => { if (turning.value) { turning.value = 0; end(); } });
  const press = Gesture.Tap().enabled(on).maxDuration(400).onEnd((_e, ok) => { if (ok) runOnJS(tap)(); });
  const gesture = Gesture.Race(Gesture.Simultaneous(pan, pinch, rotate), press);

  const place = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateX: px.value + (w / 2 - px.value) * midShown.value - w / 2 }, { translateY: (py.value - h / 2) * (1 - halfShown.value) }] as any }));
  const look = useAnimatedStyle(() => ({ transform: [{ rotate: turn.value + (flatTo.value - turn.value) * flatShown.value + 'deg' }, { scale: (size.value / big) * (1 - 0.4 * overShown.value) }] as any }));
  const line = useAnimatedStyle(() => ({ opacity: midShown.value }));
  const across = useAnimatedStyle(() => ({ opacity: halfShown.value }));
  return (
    <>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: w / 2 - 0.75, top: 0, width: 1.5, height: h, backgroundColor: '#25c4c9' }, line]} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: h / 2 - 0.75, left: 0, height: 1.5, width: w, backgroundColor: '#25c4c9' }, across]} />
      <Animated.View pointerEvents={hidden ? 'none' : 'box-none'} style={[{ position: 'absolute', left: -2 * w, width: 5 * w, top: -2 * h, height: 5 * h, alignItems: 'center', justifyContent: 'center' }, place]}>
        <GestureDetector gesture={gesture}>
          <Animated.View collapsable={false} hitSlop={(14 * big) / o.size} style={[look, hidden ? { display: 'none' } : null]}>
            {children(big / o.size, { ...o, size: big })}
          </Animated.View>
        </GestureDetector>
      </Animated.View>
    </>
  );
}
