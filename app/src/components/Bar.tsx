import { useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { T } from './ui';

const tick = () => { if (Platform.OS === 'ios') require('../lib/haptics').selectionAsync().catch(() => {}); };
/** A bar to drag along; what it says stands over the finger, and it's set when let go. */
export function Bar({ value, say, onEnd, marks, onBegin, onMove, middle }: { /** Filled from its middle. */ middle?: boolean; /** Told as it's touched, and all along. */ onBegin?: () => void; onMove?: (v: number) => void; value: number; say: (v: number) => string; onEnd: (v: number) => void; marks?: string[] }) {
  const { colors } = useSettings(); const wide = useRef(1); const [now, setNow] = useState<number | null>(null); const v = now ?? value; const live = useRef({ onEnd, onBegin, onMove }); live.current = { onEnd, onBegin, onMove }; const begin = useRef(0); const last = useRef(0);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { begin.current = Math.max(0, Math.min(1, e.nativeEvent.locationX / wide.current)); last.current = begin.current; setNow(begin.current); tick(); live.current.onBegin?.(); live.current.onMove?.(begin.current); },
    onPanResponderMove: (_e, g) => { last.current = Math.max(0, Math.min(1, begin.current + g.dx / wide.current)); setNow(last.current); live.current.onMove?.(last.current); },
    onPanResponderRelease: () => { setNow(null); live.current.onEnd(last.current); }, onPanResponderTerminate: () => setNow(null),
  }), []);
  return (
    <View style={{ paddingHorizontal: 28, paddingTop: 30, paddingBottom: 26 }}>
      <View {...pan.panHandlers} onLayout={(e) => { wide.current = e.nativeEvent.layout.width || 1; }} style={{ height: 40, justifyContent: 'center' }}>
        <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: colors.inSheet }}><View style={{ position: 'absolute', left: `${(middle ? Math.min(v, 0.5) : 0) * 100}%`, width: `${(middle ? Math.abs(v - 0.5) : v) * 100}%`, height: 4, borderRadius: 2, backgroundColor: colors.over }} /></View>
        {marks?.map((_, i) => <View key={i} pointerEvents="none" style={{ position: 'absolute', left: `${(i / (marks.length - 1)) * 100}%`, marginLeft: -1, width: 2, height: 10, backgroundColor: colors.muted }} />)}
        <View pointerEvents="none" style={{ position: 'absolute', left: `${v * 100}%`, marginLeft: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.over }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: `${v * 100}%`, marginLeft: -28, width: 56, top: -20, alignItems: 'center' }}><T weight="bold" size={13} style={{ color: colors.over }}>{say(v)}</T></View>
      </View>
      {marks ? <View pointerEvents="none" style={{ height: 18 }}>{marks.map((m, i) => <T key={m} size={11} style={{ position: 'absolute', left: `${(i / (marks.length - 1)) * 100}%`, marginLeft: -20, width: 40, textAlign: 'center', color: colors.muted }}>{m}</T>)}</View> : null}
    </View>
  );
}
