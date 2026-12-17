// Drawing on a story, like Instagram's pen: a pen, a marker (see-through), neon (glowing) and an
// eraser; the size on the side; colours along the bottom; Undo. Lines are drawn as short pieces of
// line (no extra drawing library needed), and when the story goes up they're kept as one
// see-through picture laid over it.
import { useMemo, useRef, useState } from 'react';
import { PanResponder, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { OVERLAY_COLORS } from './WaveOverlays';
import { Icon, Press, T } from './ui';

export type Brush = 'pen' | 'marker' | 'neon';
export type Stroke = { brush: Brush; color: string; size: number; points: number[] }; // x,y pairs in frame points

/** A drawn line: short pieces from point to point, round at the joins. */
function Line({ s }: { s: Stroke }) {
  const parts: React.ReactNode[] = [];
  const p = s.points;
  const glow = s.brush === 'neon';
  for (let i = 0; i + 1 < p.length; i += 2) {
    const x1 = p[i], y1 = p[i + 1];
    const x2 = i + 3 < p.length ? p[i + 2] : x1, y2 = i + 3 < p.length ? p[i + 3] : y1;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    parts.push(
      <View key={i} style={{
        position: 'absolute', left: (x1 + x2) / 2 - (len + s.size) / 2, top: (y1 + y2) / 2 - s.size / 2, width: len + s.size, height: s.size, borderRadius: s.size / 2,
        backgroundColor: glow ? '#ffffff' : s.color, transform: [{ rotate: angle + 'rad' }],
        ...(glow ? { shadowColor: s.color, shadowOpacity: 1, shadowRadius: s.size * 0.9, shadowOffset: { width: 0, height: 0 }, borderWidth: s.size * 0.18, borderColor: s.color } : {}),
      }} />,
    );
  }
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: s.brush === 'marker' ? 0.55 : 1 }}>{parts}</View>;
}

/** Everything drawn so far. */
export function Drawing({ strokes }: { strokes: Stroke[] }) {
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>{strokes.map((s, i) => <Line key={i} s={s} />)}</View>;
}

/** The pen, over the story's frame (top/w/h: where the frame is). */
export function DrawTool({ top, w, h, start, onDone }: { top: number; w: number; h: number; start: Stroke[]; onDone: (strokes: Stroke[]) => void }) {
  const { t } = useSettings();
  const insets = useSafeAreaInsets();
  const [strokes, setStrokes] = useState<Stroke[]>(start);
  const [brush, setBrush] = useState<Brush | 'eraser'>('pen');
  const [color, setColor] = useState('#ffffff');
  const [size, setSize] = useState(8);
  const [live, setLive] = useState<Stroke | null>(null);
  const now = useRef({ brush, color, size, strokes, live: null as Stroke | null });
  now.current = { ...now.current, brush, color, size, strokes };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      const { locationX: x, locationY: y } = e.nativeEvent;
      const n = now.current;
      if (n.brush === 'eraser') { erase(x, y); return; }
      n.live = { brush: n.brush, color: n.color, size: n.size, points: [x, y] };
      setLive({ ...n.live });
    },
    onPanResponderMove: (e) => {
      const { locationX: x, locationY: y } = e.nativeEvent;
      const n = now.current;
      if (n.brush === 'eraser') { erase(x, y); return; }
      const s = n.live;
      if (!s) return;
      const lx = s.points[s.points.length - 2], ly = s.points[s.points.length - 1];
      if (Math.hypot(x - lx, y - ly) < 3) return; // a point every few points of movement is enough
      s.points.push(x, y);
      setLive({ ...s, points: s.points.slice() });
    },
    onPanResponderRelease: () => {
      const n = now.current;
      if (n.live) { const done = n.live; n.live = null; setLive(null); setStrokes((list) => [...list, done].slice(-80)); }
    },
    onPanResponderTerminate: () => { now.current.live = null; setLive(null); },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  // The eraser takes away whole lines it touches.
  const erase = (x: number, y: number) => {
    const r = now.current.size * 1.5 + 8;
    setStrokes((list) => list.filter((s) => {
      for (let i = 0; i + 1 < s.points.length; i += 2) if (Math.hypot(s.points[i] - x, s.points[i + 1] - y) < r + s.size / 2) return false;
      return true;
    }));
  };
  const bar = useRef({ top: 0, height: 1 });
  const barView = useRef<any>(null);
  const setFrom = (pageY: number) => {
    const part = 1 - Math.max(0, Math.min(1, (pageY - bar.current.top) / bar.current.height));
    setSize(Math.round(3 + part * 37));
  };
  const brushes: { key: Brush | 'eraser'; icon: any; label: string }[] = [
    { key: 'pen', icon: 'pencil', label: t('penWord') },
    { key: 'marker', icon: 'brush', label: t('markerWord') },
    { key: 'neon', icon: 'flash', label: t('neonWord') },
    { key: 'eraser', icon: 'remove-circle-outline', label: t('eraserWord') },
  ];
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {/* Where you draw: the story's frame. */}
      <View {...pan.panHandlers} style={{ position: 'absolute', top, left: 0, width: w, height: h }}>
        <Drawing strokes={live ? [...strokes, live] : strokes} />
      </View>
      <View style={{ position: 'absolute', top: insets.top + 8, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Press onPress={() => setStrokes((list) => list.slice(0, -1))} disabled={!strokes.length} hitSlop={8} accessibilityLabel={t('undoWord')} style={{ opacity: strokes.length ? 1 : 0.4 }}>
          <Icon name="arrow-undo" size={24} color="#fff" />
        </Press>
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 12 }}>
          {brushes.map((b) => (
            <Press key={b.key} onPress={() => setBrush(b.key)} accessibilityLabel={b.label} hitSlop={6}
              style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: brush === b.key ? '#fff' : 'rgba(0,0,0,0.35)' }}>
              <Icon name={b.icon} size={19} color={brush === b.key ? '#000' : '#fff'} />
            </Press>
          ))}
        </View>
        <Press onPress={() => onDone(strokes)} hitSlop={10}><T weight="bold" size={17} style={{ color: '#fff' }}>{t('done')}</T></Press>
      </View>
      {/* Size: a wedge on the side. */}
      <View ref={barView} onLayout={() => barView.current?.measure((_x: number, _y: number, _w: number, hh: number, _px: number, py: number) => { bar.current = { top: py, height: hh || 1 }; })}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => setFrom(e.nativeEvent.pageY)} onResponderMove={(e) => setFrom(e.nativeEvent.pageY)}
        style={{ position: 'absolute', left: 6, top: top + h * 0.25, width: 36, height: 220, alignItems: 'center' }} accessibilityLabel={t('textSize')}>
        <View style={{ width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderTopWidth: 220, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: 'rgba(255,255,255,0.45)' }} />
        <View pointerEvents="none" style={{ position: 'absolute', top: (1 - (size - 3) / 37) * 220 - 9, width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff' }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ position: 'absolute', left: 0, right: 0, top: top + h + 10 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 14, alignItems: 'center', height: 40 }}>
        {OVERLAY_COLORS.map((c) => (
          <Press key={c} onPress={() => { setColor(c); if (brush === 'eraser') setBrush('pen'); }} accessibilityLabel={c}
            style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c, borderWidth: color === c ? 3 : 2, borderColor: '#fff' }}><View /></Press>
        ))}
      </ScrollView>
    </View>
  );
}
