// The Studio's chart: a bar for each day (or week, over long ranges). Slide a finger along it to read any
// day; the same day before it is the faint line behind, when it's asked for.
import { useMemo, useState } from 'react';
import { PanResponder, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { T } from './ui';
import { ink } from '../lib/themes';

export type Point = { day: string; n: number };
const H = 132;
export function StudioChart({ points, unit }: { points: Point[]; unit: string }) {
  const { t, colors, lang, rtl } = useSettings();
  const [at, setAt] = useState<number | null>(null);
  const [w, setW] = useState(0);
  const wide = points.length > 100;
  const bars = useMemo(() => {
    if (!wide) return points.map((p) => ({ from: p.day, to: p.day, n: p.n }));
    const out: { from: string; to: string; n: number }[] = [];
    // Weeks, counted back from today so the last one is whole.
    for (let e = points.length; e > 0; e -= 7) { const part = points.slice(Math.max(0, e - 7), e); out.unshift({ from: part[0].day, to: part[part.length - 1].day, n: part.reduce((a, p) => a + p.n, 0) }); }
    return out;
  }, [points, wide]);
  const pan = useMemo(() => {
    const pick = (x: number) => { if (w) setAt(Math.max(0, Math.min(bars.length - 1, Math.floor((x / w) * bars.length)))); };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: (e) => pick(e.nativeEvent.locationX), onPanResponderMove: (e) => pick(e.nativeEvent.locationX),
      onPanResponderTerminationRequest: () => true,
    });
  }, [w, bars.length]);
  const top = Math.max(1, ...bars.map((b) => b.n)); const gap = bars.length > 45 ? 1 : bars.length > 20 ? 2 : 5;
  const name = (d: string) => { try { return new Date(d + 'T12:00:00').toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { day: 'numeric', month: 'short', ...(points.length > 300 ? { year: '2-digit' } : {}) } as any); } catch { return d; } };
  const b = at === null ? null : bars[Math.min(at, bars.length - 1)];
  const empty = bars.every((x) => !x.n);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ height: 20, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        {b ? <><T weight="bold" size={14}>{b.n.toLocaleString('en-US')} {unit}</T><T muted size={13}>{b.from === b.to ? name(b.from) : name(b.from) + ' – ' + name(b.to)}</T></> : <T muted size={12}>{empty ? t('chartEmpty') : t('chartHint')}</T>}
      </View>
      <View {...pan.panHandlers} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H, direction: 'ltr' } as any} accessibilityLabel={t('chartHint')}>
        <View pointerEvents="none" style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap }}>
          {bars.map((x, i) => <View key={x.from} style={{ flex: 1, height: x.n ? Math.max(4, (x.n / top) * H) : 2, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: x.n ? colors.solid : colors.line, opacity: at === null || at === i ? 1 : 0.28 }} />)}
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', direction: 'ltr', borderTopWidth: 0.5, borderTopColor: colors.line, paddingTop: 6 } as any}>
        <T muted size={11}>{bars[0] ? name(bars[0].from) : ''}</T>
        {bars.length > 8 ? <T muted size={11}>{name(bars[Math.floor(bars.length / 2)].from)}</T> : null}
        <T muted size={11}>{bars.length ? name(bars[bars.length - 1].to) : ''}</T>
      </View>
    </View>
  );
}
/** "+12%" against the same length before (or "new" when there was nothing). */
export function Change({ now, was, size = 13 }: { now: number; was: number; size?: number }) {
  const { t, colors } = useSettings();
  if (!was) return now ? <T weight="bold" size={size} style={{ color: ink(colors, '#30a14e') }}>{t('changeNew')}</T> : <T muted size={size}>—</T>;
  const p = Math.round(((now - was) / was) * 100);
  return <T weight="bold" size={size} style={{ color: p > 0 ? ink(colors, '#30a14e') : p < 0 ? ink(colors, '#e5484d') : colors.muted, writingDirection: 'ltr' } as any}>{p > 0 ? '▲ ' : p < 0 ? '▼ ' : ''}{Math.abs(p)}%</T>;
}
