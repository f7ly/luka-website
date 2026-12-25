// The looks around the big button of a camera: the one in the middle is on. Swipe or tap one to bring it
// there; a tap on the middle takes the picture.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { Extrapolation, interpolate, runOnJS, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { W } from './EditorSheets';
import { Press } from './ui';
import { FILTERS, FilterTint } from './WaveLook';

const STEP = 65; const MID = 65, SIZE = 50; const ASIDE = 16; // the ones beside the button stand clear of its ring
// Half of them on each side of "none".
const half = Math.floor((FILTERS.length - 1) / 2);
const LOOKS = [...FILTERS.slice(1, 1 + half), FILTERS[0], ...FILTERS.slice(1 + half)];

/** One of them: grows as it comes to the middle, and steps aside for the button as it leaves. */
function Look({ x, i, children }: { x: SharedValue<number>; i: number; children: React.ReactNode }) {
  const look = useAnimatedStyle(() => { const d = i - x.value / STEP; return { transform: [{ translateX: Math.max(-1, Math.min(1, d)) * ASIDE }, { scale: interpolate(Math.abs(d), [0, 1], [1, SIZE / MID], Extrapolation.CLAMP) }] as any }; });
  return <Animated.View style={[{ width: MID, height: MID, borderRadius: MID / 2, overflow: 'hidden' }, look]}>{children}</Animated.View>;
}

export function LooksRow({ value, onChange, onShoot, hidden, fill, onHold, onLetGo, still, bare }: { /** Held down on the middle, and let go. */ onHold?: () => void; onLetGo?: () => void; /** Filming: the row stays where it is. */ still?: boolean; /** No name over it. */ bare?: boolean; value: string; onChange: (key: string) => void; onShoot: () => void; hidden?: boolean; /** What the middle is filled with when no look is on. */ fill: string }) {
  const { t } = useSettings(); const { width } = useWindowDimensions();
  const row = useAnimatedRef<Animated.ScrollView>(); const on = Math.max(0, LOOKS.findIndex((f) => f.key === value)); const last = useRef(on);
  const go = (i: number, animated = true) => row.current?.scrollTo({ x: i * STEP, animated }); const x = useSharedValue(on * STEP);
  useEffect(() => { if (last.current !== on) { last.current = on; go(on); } }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const settle = (x: number) => { const i = Math.max(0, Math.min(LOOKS.length - 1, Math.round(x / STEP))); if (i !== last.current) { last.current = i; onChange(LOOKS[i].key); } };
  const latest = useRef(settle); latest.current = settle; const passed = (at: number) => latest.current(at);
  const moved = useAnimatedScrollHandler({ onScroll: (e) => { const was = Math.round(x.value / STEP); x.value = e.contentOffset.x; if (Math.round(x.value / STEP) !== was) runOnJS(passed)(x.value); } });
  return (
    <View pointerEvents={hidden ? 'none' : 'auto'} style={{ height: 84, opacity: hidden ? 0 : 1 }}>
      <Animated.ScrollView ref={row} horizontal scrollEnabled={!still} showsHorizontalScrollIndicator={false} snapToInterval={STEP} decelerationRate="fast" contentOffset={{ x: on * STEP, y: 0 }} onLayout={() => go(last.current, false)} scrollEventThrottle={16} onScroll={moved}
        contentContainerStyle={{ paddingHorizontal: (width - STEP) / 2, height: 84, alignItems: 'center' }}>
        {LOOKS.map((f, i) => {
          const mid = i === on;
          return (
            <Press key={f.key || 'none'} onPress={() => { if (mid) onShoot(); else { onChange(f.key); } }} {...(mid && onHold ? { onLongPress: onHold, delayLongPress: 260, onPressOut: onLetGo, pressRetentionOffset: 400 } : {})} scaleTo={0.92} accessibilityLabel={mid ? t('shootWord') : t(f.word)} style={{ width: STEP, height: 84, alignItems: 'center', justifyContent: 'center', opacity: still && !mid ? 0 : 1 }}>
              <Look x={x} i={i}><View style={{ flex: 1, backgroundColor: f.key ? '#8d8d93' : mid ? fill : 'rgba(255,255,255,0.35)' }}>
                {f.key ? <><LinearGradient colors={['#f3d2b0', '#c98d6c', '#41607e']} style={{ flex: 1 }} /><FilterTint filter={f.key} /></> : null}
              </View></Look>
            </Press>
          );
        })}
      </Animated.ScrollView>
      {value && !hidden && !bare ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: -76, alignItems: 'center' }}><View style={{ paddingHorizontal: 12, height: 28, borderRadius: 14, justifyContent: 'center', backgroundColor: 'rgba(18,19,22,0.72)' }}><W size={13.5}>{t(LOOKS[on].word)}</W></View></View> : null}
    </View>
  );
}
