// The looks around the big button of a camera: the one in the middle is on. Swipe or tap one to bring it
// there; a tap on the middle takes the picture.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { W } from './EditorSheets';
import { Press } from './ui';
import { FILTERS, FilterTint } from './WaveLook';

const STEP = 75;
// Half of them on each side of "none".
const half = Math.floor((FILTERS.length - 1) / 2);
const LOOKS = [...FILTERS.slice(1, 1 + half), FILTERS[0], ...FILTERS.slice(1 + half)];

export function LooksRow({ value, onChange, onShoot, hidden, fill, onHold, onLetGo, still, bare }: { /** Held down on the middle, and let go. */ onHold?: () => void; onLetGo?: () => void; /** Filming: the row stays where it is. */ still?: boolean; /** No name over it. */ bare?: boolean; value: string; onChange: (key: string) => void; onShoot: () => void; hidden?: boolean; /** What the middle is filled with when no look is on. */ fill: string }) {
  const { t } = useSettings(); const { width } = useWindowDimensions();
  const row = useRef<any>(null); const on = Math.max(0, LOOKS.findIndex((f) => f.key === value)); const last = useRef(on);
  const go = (i: number, animated = true) => row.current?.scrollTo({ x: i * STEP, animated });
  useEffect(() => { if (last.current !== on) { last.current = on; go(on); } }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const settle = (x: number) => { const i = Math.max(0, Math.min(LOOKS.length - 1, Math.round(x / STEP))); if (i !== last.current) { last.current = i; onChange(LOOKS[i].key); } };
  return (
    <View pointerEvents={hidden ? 'none' : 'auto'} style={{ height: 84, opacity: hidden ? 0 : 1 }}>
      <ScrollView ref={row} horizontal scrollEnabled={!still} showsHorizontalScrollIndicator={false} snapToInterval={STEP} decelerationRate="fast" contentOffset={{ x: on * STEP, y: 0 }} onLayout={() => go(last.current, false)} scrollEventThrottle={16} onScroll={(e) => settle(e.nativeEvent.contentOffset.x)}
        contentContainerStyle={{ paddingHorizontal: (width - STEP) / 2, height: 84, alignItems: 'center' }}>
        {LOOKS.map((f, i) => {
          const mid = i === on; const size = mid ? 72 : 54;
          return (
            <Press key={f.key || 'none'} onPress={() => { if (mid) onShoot(); else { onChange(f.key); } }} {...(mid && onHold ? { onLongPress: onHold, delayLongPress: 260, onPressOut: onLetGo, pressRetentionOffset: 400 } : {})} scaleTo={0.92} accessibilityLabel={mid ? t('shootWord') : t(f.word)} style={{ width: STEP, height: 84, alignItems: 'center', justifyContent: 'center', opacity: still && !mid ? 0 : 1 }}>
              <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: f.key ? '#8d8d93' : mid ? fill : 'rgba(255,255,255,0.35)' }}>
                {f.key ? <><LinearGradient colors={['#f3d2b0', '#c98d6c', '#41607e']} style={{ flex: 1 }} /><FilterTint filter={f.key} /></> : null}
              </View>
            </Press>
          );
        })}
      </ScrollView>
      {value && !hidden && !bare ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: -76, alignItems: 'center' }}><View style={{ paddingHorizontal: 12, height: 28, borderRadius: 14, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' }}><W size={13.5}>{t(LOOKS[on].word)}</W></View></View> : null}
    </View>
  );
}
