// The ring round a picture that has a story, and the green dot of someone who's here: the ring opens at the bottom left and the
// dot sits in the opening. When they leave, the dot goes and the ring closes again.
import { useEffect, useRef, useState } from 'react';
import { PixelRatio, Platform, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';

export const HERE = '#30D158';
/** Between the ring and the picture, and how thick the ring is, for a picture this big over all. */
export const ringOf = (size: number) => (size >= 90 ? { line: 2.8, gap: 5 } : { line: 2, gap: size >= 56 ? 5 : Math.max(2, Math.round(size * 0.08)) });

/** Half of the ring: from where it's closed (top right) round to the opening. */
function Half({ box, line, color, side, open, p }: { box: number; line: number; color: string; side: 1 | -1; open: number; p: SharedValue<number> }) {
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: -side * open * p.value + 'deg' }] }));
  const half = { position: 'absolute' as const, top: 0, bottom: 0, width: box / 2, overflow: 'hidden' as const, [side > 0 ? 'right' : 'left']: 0 };
  // Standing up, the opening is at the bottom: what's inside turns away from it, and its end is round.
  return (
    <>
      <View style={half}>
        <Animated.View style={[{ position: 'absolute', top: 0, width: box, height: box, [side > 0 ? 'right' : 'left']: 0 }, turn]}>
          <View style={half}><View style={{ position: 'absolute', top: 0, [side > 0 ? 'right' : 'left']: 0, width: box, height: box, borderRadius: box / 2, borderWidth: line, borderColor: color }} /></View>
        </Animated.View>
      </View>
      <Animated.View style={[{ position: 'absolute', width: box, height: box, alignItems: 'center', justifyContent: 'flex-end' }, turn]}><View style={{ width: line, height: line, borderRadius: line / 2, backgroundColor: color }} /></Animated.View>
    </>
  );
}

/** The ring itself, `box` wide. `late`: it was just drawn, so it opens from closed. */
export function Ring({ box, line: thick, color, here, late }: { box: number; line: number; color: string; here?: boolean; late?: boolean }) {
  // (A border is drawn in whole pixels: its round ends are the same size as what's really drawn.)
  const line = Platform.OS === 'web' ? Math.round(thick) : Math.floor(thick * PixelRatio.get() + 0.01) / PixelRatio.get();
  const [split, setSplit] = useState(Boolean(here)); const p = useSharedValue(here && !late ? 1 : 0); const on = useRef(here); on.current = here;
  const closed = () => { if (!on.current) setSplit(false); };
  useEffect(() => {
    if (here) { setSplit(true); p.value = withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }); }
    else p.value = withTiming(0, { duration: 320, easing: Easing.inOut(Easing.cubic) }, (done) => { if (done) runOnJS(closed)(); });
  }, [here]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = (box - line) / 2; const dot = line * 1.75; const at = r * Math.SQRT1_2; const open = ((line * 3.19) / r) * (180 / Math.PI);
  const look = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value * 2), transform: [{ scale: p.value }] }));
  if (!split) return <View pointerEvents="none" style={{ position: 'absolute', width: box, height: box, borderRadius: box / 2, borderWidth: line, borderColor: color }} />;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: box, height: box }}>
      <View style={{ position: 'absolute', width: box, height: box, transform: [{ rotate: '45deg' }] }}>
        <Half box={box} line={line} color={color} side={1} open={open} p={p} /><Half box={box} line={line} color={color} side={-1} open={open} p={p} />
        <View style={{ position: 'absolute', top: 0, left: (box - line) / 2, width: line, height: line, borderRadius: line / 2, backgroundColor: color }} />
      </View>
      <Animated.View style={[{ position: 'absolute', left: box / 2 - at - dot, top: box / 2 + at - dot, width: dot * 2, height: dot * 2, borderRadius: dot, backgroundColor: HERE }, look]} />
    </View>
  );
}

/** With no story: the dot alone, on the edge of the picture, with the page's colour round it. */
export function HereDot({ size, on, back }: { /** The picture's. */ size: number; on: boolean; /** What it stands on, when it isn't the page. */ back?: string }) {
  const { colors } = useSettings(); const p = useSharedValue(on ? 1 : 0); const [there, setThere] = useState(on); const now = useRef(on); now.current = on; const gone = () => { if (!now.current) setThere(false); };
  useEffect(() => { if (on) setThere(true); p.value = withTiming(on ? 1 : 0, { duration: 240, easing: Easing.out(Easing.cubic) }, (done) => { if (done && !on) runOnJS(gone)(); }); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value * 2), transform: [{ scale: p.value }] }));
  if (!there && !on) return null;
  const dot = Math.max(5, size * 0.07); const rim = Math.max(2.5, size * 0.032); const all = (dot + rim) * 2; const at = (size / 2 - dot * 0.35) * Math.SQRT1_2;
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: size / 2 - at - all / 2, top: size / 2 + at - all / 2, width: all, height: all, borderRadius: all / 2, backgroundColor: back || colors.bg, alignItems: 'center', justifyContent: 'center' }, look]}><View style={{ width: dot * 2, height: dot * 2, borderRadius: dot, backgroundColor: HERE }} /></Animated.View>;
}

/** A round button on the edge of a picture (+), with the page's colour round it. (Two circles: a border would let a thin line of what's under it through.) */
export function OnEdge({ size, rim, color, back, children }: { size: number; rim: number; color: string; back?: string; children: React.ReactNode }) {
  const { colors } = useSettings();
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: back || colors.bg, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: size - rim * 2, height: size - rim * 2, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>{children}</View></View>;
}
