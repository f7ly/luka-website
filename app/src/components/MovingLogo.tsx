// The logo coming in: the moon rises from under the first wave, the lines open from the middle one after another,
// and the waves run and settle into exactly the still logo. The wave is one small SVG drawn once; after that
// only moving, stretching and clipping, all off the JavaScript thread, so it stays smooth on older phones.
import { Image } from 'expo-image';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { BOX, CUTS, DISC, heightAt, moonAt, openAt, slideAt, STRIP, TOTAL, travelAt } from '../lib/logoWave';
import { useSettings } from '../lib/settings';
import { Logo } from './Logo';

const WAVE = require('../../assets/logo-wave.svg');
/** The four cuts, and the three lines between them. */
const EDGES = CUTS.length * 2 - 1;

/** "Reduce Motion" on the iPhone, also when it's switched while the app is open. */
export function useStill() {
  const [still, setStill] = useState(useReducedMotion());
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {});
    const on = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => on.remove();
  }, []);
  return still;
}

type Moving = { unit: number; t: SharedValue<number>; lean: SharedValue<number> };

/** Everything under one wave, in one colour. */
function Under({ unit, t, lean, y, phase, color, onReady, onFail }: Moving & { y: number; phase: number; color: string; onReady: () => void; onFail: () => void }) {
  const middle = (STRIP.height / 2 - STRIP.above) * unit;
  // Placed by moving, not by layout: layout rounds to whole pixels, and the cuts would come out uneven.
  const down = (y - STRIP.above - BOX.from) * unit;
  const moving = useAnimatedStyle(() => {
    const tall = heightAt(t.value);
    // Taller or lower about the wave's own middle line, which stays where it is.
    return { transform: [{ translateX: slideAt(phase, travelAt(t.value, lean.value)) * unit }, { translateY: down + middle * (tall - 1) }, { scaleY: tall }] as const };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: STRIP.width * unit, height: STRIP.height * unit }, moving]}>
      <Image source={WAVE} tintColor={color} style={StyleSheet.absoluteFill} contentFit="fill" priority="high" onDisplay={onReady} onError={onFail} />
    </Animated.View>
  );
}

/** One line of the logo, behind a window that opens from the middle. The next wave's cut goes over it after. */
function Line({ index, size, disc, color, ...rest }: Moving & { index: number; size: number; disc: ViewStyle; color: string; onReady: () => void; onFail: () => void }) {
  const { t, unit } = rest;
  const cut = CUTS[index];
  const outer = useAnimatedStyle(() => { const o = openAt(t.value, index); return { opacity: o > 0.004 ? 1 : 0, transform: [{ scaleX: Math.max(o, 0.004) }] }; });
  const inner = useAnimatedStyle(() => ({ transform: [{ scaleX: 1 / Math.max(openAt(t.value, index), 0.004) }] }));
  const edge = (DISC.middle - DISC.radius - BOX.from) * unit;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, outer]}>
      <Animated.View style={[{ width: size, height: size }, inner]}>
        <View style={[disc, { overflow: 'hidden' }]}>
          <View style={{ position: 'absolute', left: 0, top: 0, transform: [{ translateX: -edge }, { translateY: -edge }], width: size, height: size }}>
            <Under {...rest} y={cut.y + cut.thick} phase={cut.phase} color={color} />
          </View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

/** `back`: the page's own colour, seen through the cuts. `seconds`: how long it takes to settle. `sway`: rocks gently after (off while its page isn't the one in front). */
export function MovingLogo({ size, back, seconds = TOTAL, sway = false, drive, onReady }: { /** Someone else's clock: the logo's own seconds, and how it leans. */ drive?: { t: SharedValue<number>; lean: SharedValue<number> }; size: number; back: string; seconds?: number; sway?: boolean; onReady?: () => void }) {
  const { colors } = useSettings();
  const color = colors.dark ? '#ffffff' : '#000000';
  const still = useStill();
  const unit = size / BOX.size;
  const edge = (DISC.middle - DISC.radius - BOX.from) * unit;
  const ownT = useSharedValue(0); const ownLean = useSharedValue(0);
  const t = drive?.t || ownT; const lean = drive?.lean || ownLean;
  const drawn = useRef(0);
  // Nothing shows until every piece is drawn; if one can't be, the still logo stands in.
  const [state, setState] = useState<'wait' | 'go' | 'still'>('wait');
  const ready = useCallback(() => { drawn.current += 1; if (drawn.current >= EDGES) setState((s) => (s === 'wait' ? 'go' : s)); }, []);
  const failed = useCallback(() => setState((s) => (s === 'wait' ? 'still' : s)), []);
  useEffect(() => { const id = setTimeout(failed, 1200); return () => clearTimeout(id); }, [failed]);

  useEffect(() => {
    if (state !== 'go') return;
    onReady?.();
    if (!drive) ownT.value = withTiming(TOTAL, { duration: seconds * 1000, easing: Easing.linear });
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const rocks = sway && !drive && !still && state === 'go';
  const settled = useRef(0);
  useEffect(() => {
    if (!rocks) return undefined;
    if (!settled.current) settled.current = Date.now() + seconds * 1000;
    const ease = Easing.inOut(Easing.sin);
    ownLean.value = withDelay(Math.max(0, settled.current - Date.now()), withSequence(withTiming(1, { duration: 2600, easing: ease }), withRepeat(withTiming(-1, { duration: 4400, easing: ease }), -1, true)));
    return () => cancelAnimation(ownLean);
  }, [rocks, seconds, ownLean]);

  const moon = useAnimatedStyle(() => ({ transform: [{ translateX: edge }, { translateY: edge + moonAt(t.value) * unit }] as const }));
  if (still || state === 'still') return <Logo size={size} onReady={onReady} />;
  const parts = { unit, t, lean, onReady: ready, onFail: failed };
  const disc = { position: 'absolute', left: 0, top: 0, transform: [{ translateX: edge }, { translateY: edge }], width: DISC.radius * 2 * unit, height: DISC.radius * 2 * unit, borderRadius: DISC.radius * unit } as const;
  // Each piece ends inside what covers it, so no hairline of it is left around the edges.
  return (
    <View style={{ width: size, height: size, overflow: 'hidden', opacity: state === 'go' ? 1 : 0 }}>
      <View style={{ position: 'absolute', left: 0, top: 0, width: size, height: (620 - BOX.from) * unit, overflow: 'hidden' }}>
        <Animated.View style={[disc, { backgroundColor: color }, moon]} />
      </View>
      {CUTS.map((cut, i) => (
        <Fragment key={i}>
          {i ? <Line index={i - 1} size={size} disc={disc} color={color} {...parts} /> : null}
          <Under {...parts} y={cut.y} phase={cut.phase} color={back} />
        </Fragment>
      ))}
    </View>
  );
}
