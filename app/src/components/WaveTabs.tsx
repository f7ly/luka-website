// The row at the top of Waves: the one you're on is white with a dot under it, and the dot goes along with the swipe.
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Press, T, tight } from './ui';

type Box = { x: number; w: number };
function Word({ label, i, from, to, slide, slot, width, onPress, onBox, extra, size }: { size: number; label: string; i: number; from: number; /** Where a tap is taking it. */ to: number | null; slide: SharedValue<number>; slot: number; width: number; onPress: () => void; onBox: (b: Box) => void; extra?: React.ReactNode }) {
  const look = useAnimatedStyle(() => { const p = slide.value / width - slot; const next = to ?? from + Math.sign(p); const on = Math.min(1, Math.abs(p)); return { opacity: 0.7 + 0.3 * (i === from ? 1 - (next === from ? 0 : on) : i === next ? on : 0) }; });
  return (
    <Animated.View onLayout={(e) => onBox({ x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width })} style={[{ height: 34, flexDirection: 'row', alignItems: 'center' }, look]}>
      <Press onPress={onPress} hitSlop={{ top: 8, bottom: 6, left: 8, right: extra ? 0 : 8 }} accessibilityLabel={label} accessibilityState={{ selected: i === from }}>
        <T weight="bold" size={size} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ color: '#fff', letterSpacing: tight(label, -0.5), textShadowColor: 'rgba(0,0,0,0.25)', textShadowRadius: 3 }}>{label}</T>
      </Press>
      {extra}
    </Animated.View>
  );
}

export function WaveTabs<K extends string>({ tabs, on, coming, slide, slot, width, pick, room }: { /** Left to right. */ tabs: { key: K; label: string; extra?: React.ReactNode }[]; on: K; coming?: K; slide: SharedValue<number>; slot: number; width: number; pick: (k: K) => void; /** How wide the row's own place is. */ room: number }) {
  const [boxes, setBoxes] = useState<Record<string, Box>>({}); const scroll = useRef<any>(null);
  const from = Math.max(0, tabs.findIndex((x) => x.key === on)); const going = coming ? tabs.findIndex((x) => x.key === coming) : -1; const to = going >= 0 ? going : null;
  const places = tabs.map((x) => boxes[x.key] || null); const shown = places[to ?? from]; const last = places[places.length - 1]; const all = last ? last.x + last.w + 2 : 0;
  const DOT = 6;
  // A little smaller when they'd be cut (a long name of a city); past that, they scroll.
  const [size, setSize] = useState(15.3); const names = tabs.map((x) => x.label).join('|');
  useEffect(() => { setSize(15.3); }, [names, room]);
  useEffect(() => { if (all > room + 1 && size > 13.6) setSize((s) => Math.max(13.6, s - 0.4)); }, [all, room, size]);
  const line = useAnimatedStyle(() => {
    const p = slide.value / width - slot; const a = places[from]; const b = places[to ?? from + Math.sign(p)] || a; if (!a || !b) return { opacity: 0 };
    const by = Math.min(1, Math.abs(p)); const mid = a.x + a.w / 2 + (b.x + b.w / 2 - a.x - a.w / 2) * by;
    return { opacity: 1, transform: [{ translateX: mid - DOT / 2 }] };
  });
  // The one you're on is always in sight.
  const seen = useRef(false);
  useEffect(() => { if (!shown || !last) return; scroll.current?.scrollTo({ x: Math.max(0, Math.min(all - room, shown.x + shown.w / 2 - room / 2)), animated: seen.current }); seen.current = true; }, [shown?.x, shown?.w, all, room]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} style={{ width: room }} contentContainerStyle={{ minWidth: room }}>
      <View style={{ flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 2, height: 44 }}>
        {tabs.map((x, i) => <Word key={x.key} size={size} label={x.label} extra={x.extra} i={i} from={from} to={to} slide={slide} slot={slot} width={width} onPress={() => pick(x.key)} onBox={(b) => setBoxes((m) => (m[x.key]?.x === b.x && m[x.key]?.w === b.w ? m : { ...m, [x.key]: b }))} />)}
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, bottom: 1, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: '#fff', boxShadow: '0px 0px 3px rgba(0,0,0,0.3)' } as any, line]} />
      </View>
    </ScrollView>
  );
}
