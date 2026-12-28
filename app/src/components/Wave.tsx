// The waves between the two halves of a music page. Each line of them is one still picture of two whole waves, coloured by the page
// and pushed along off the JavaScript thread: slowly, and faster and taller while a song plays (see lib/musicWave.ts). They start with
// their crest where the page wants it, and stand still while they're out of sight. In Arabic the whole page is the other way round.
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { measure, runOnJS, type SharedValue, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { DOWN_LINES, lineAt, livelier, LONG, speedOf, UP_LINES, WAVE } from '../lib/musicWave';
import { usePagePull } from '../lib/pageScroll';
import { useSounding } from '../lib/player';
import { useSettings, Wearing } from '../lib/settings';
import { opposite } from '../lib/themes';
import { useStill } from './MovingLogo';

export { WAVE };
const DOWN = [require('../../assets/waves/down-0.webp'), require('../../assets/waves/down-1.webp'), require('../../assets/waves/down-2.webp'), require('../../assets/waves/down-3.webp')];
const UP = [require('../../assets/waves/up-0.webp'), require('../../assets/waves/up-1.webp'), require('../../assets/waves/up-2.webp')];

type Clock = { ran: SharedValue<number>; time: SharedValue<number>; lively: SharedValue<number> };
function Line({ i, up, color, crest, many, ran, time, lively }: Clock & { i: number; up?: boolean; color: string; crest: number; many: number }) {
  const line = (up ? UP_LINES : DOWN_LINES)[i];
  const moving = useAnimatedStyle(() => { const at = lineAt(i, line, crest, ran.value, time.value, lively.value); return { transform: [{ translateX: at.x }, { translateY: at.y }, { scaleY: at.high }] as const }; }, [i, line, crest]);
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: LONG * 2 * many, height: line.tall, flexDirection: 'row' }, moving]}>
      {Array.from({ length: many }, (_, n) => <Image key={n} source={(up ? UP : DOWN)[i]} tintColor={color} cachePolicy="memory" contentFit="fill" style={{ width: LONG * 2, height: line.tall }} />)}
    </Animated.View>
  );
}

/** From `color` above to the page below; `up`: from the page to `color`. */
export function Wave({ color, crest = 140, up }: { color: string; crest?: number; up?: boolean }) {
  const { rtl } = useSettings(); const { width, height } = useWindowDimensions();
  const tall = up ? WAVE.up : WAVE.tall; const many = Math.ceil((width + LONG) / (LONG * 2));
  const playing = useSounding(); const focused = useIsFocused(); const still = useStill(); const [seen, setSeen] = useState(true);
  const lively = useSharedValue(playing && !still ? 1 : 0); const ran = useSharedValue(0); const time = useSharedValue(0);
  const step = useCallback((f: { timeSincePreviousFrame: number | null }) => {
    'worklet';
    const s = Math.min(f.timeSincePreviousFrame ?? 0, 50) / 1000;
    lively.value = livelier(lively.value, playing, s); ran.value = (ran.value + speedOf(lively.value) * s) % LONG; time.value += s;
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const clock = useFrameCallback(step, false); const go = focused && seen && !still;
  useEffect(() => { clock.setActive(go); return () => clock.setActive(false); }, [go]); // eslint-disable-line react-hooks/exhaustive-deps
  // Out of sight as the page scrolls: looked at every so often, not on every frame.
  const box = useAnimatedRef<Animated.View>(); const page = usePagePull(); const laid = useSharedValue(0);
  useAnimatedReaction(() => laid.value * 1e6 + Math.round((page ? page.value : 0) / 40), (now, before) => {
    if (!page || now === before || !laid.value) return;
    const at = measure(box); if (at) runOnJS(setSeen)(at.pageY + tall > -40 && at.pageY < height + 40);
  }, [page, tall, height]);
  return (
    <Animated.View ref={box} collapsable={false} onLayout={() => { laid.value += 1; }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: tall, marginTop: up ? -2 : -1, marginBottom: up ? -1 : 0 }}>
      <View style={[StyleSheet.absoluteFill, { bottom: up ? 0 : -6, overflow: 'hidden', transform: rtl ? [{ scaleX: -1 }] : undefined }]}>
        {(up ? UP : DOWN).map((_, i) => <Line key={i} i={i} up={up} color={color} crest={crest} many={many} ran={ran} time={time} lively={lively} />)}
      </View>
    </Animated.View>
  );
}

/** A stretch of the page in the opposite colours, waves on both sides of it. */
export function Band({ children }: { children: ReactNode }) {
  const other = opposite(useSettings().colors);
  return (
    <View style={{ marginTop: 4 }}>
      <Wave up color={other.bg} crest={190} />
      <Wearing colors={other}><View style={{ backgroundColor: other.bg, paddingTop: 23, paddingBottom: 24 }}>{children}</View></Wearing>
      <Wave color={other.bg} crest={70} />
    </View>
  );
}
