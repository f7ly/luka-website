// Small charts for the analytics pages: bars by day or hour (touch one to read it), and a falling line.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import { settle } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { T } from './ui';

/** One bar: grows up from the line, each a beat after the one before. */
function Bar({ to, i, color, dim }: { to: number; i: number; color: string; dim: boolean }) {
  const h = useSharedValue(3);
  useEffect(() => { h.value = withDelay(Math.min(i, 30) * 14, withSpring(to, settle)); }, [to]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ height: Math.max(3, h.value) }));
  return <Animated.View pointerEvents="none" style={[{ flex: 1, borderRadius: 3, backgroundColor: color, opacity: dim ? 0.35 : 1 }, style]} />;
}

export function Bars({ values, label, color, height = 130, ends, dark }: { values: number[]; /** What a bar stands for, shown while it's touched. */ label: (i: number) => string; color?: string; height?: number; ends?: string[]; /** Always on a dark panel, whatever the app's theme. */ dark?: boolean }) {
  const { colors } = useSettings(); const paint = color || (dark ? colors.brandOver : colors.brandInk);
  const [at, setAt] = useState<number | null>(null);
  const width = useRef(1);
  const top = Math.max(1, ...values);
  const pick = (x: number) => setAt(Math.max(0, Math.min(values.length - 1, Math.floor((x / width.current) * values.length))));
  return (
    <View style={{ gap: 6 }}>
      <View style={{ height: 18 }}>{at !== null ? <T weight="bold" size={13} style={{ textAlign: 'center', ...(dark ? { color: '#fff' } : {}) }}>{label(at)} · {values[at].toLocaleString('en-US')}</T> : null}</View>
      <View onLayout={(e) => { width.current = e.nativeEvent.layout.width || 1; }} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: values.length > 40 ? 1 : 3, height, direction: 'ltr' } as any}
        onStartShouldSetResponder={() => true} onResponderGrant={(e) => pick(e.nativeEvent.locationX)} onResponderMove={(e) => pick(e.nativeEvent.locationX)} onResponderRelease={() => setAt(null)} onResponderTerminate={() => setAt(null)}>
        {values.map((n, i) => <Bar key={i} i={i} to={Math.max(3, (n / top) * height)} color={n ? paint : dark ? 'rgba(255,255,255,0.16)' : colors.raised} dim={at !== null && at !== i} />)}
      </View>
      {ends ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', direction: 'ltr' } as any}>{ends.map((e, i) => <T key={i} muted size={11} style={dark ? { color: 'rgba(255,255,255,0.6)' } : undefined}>{e}</T>)}</View> : null}
    </View>
  );
}

/** Every day of a range filled in (days nobody watched are zero). */
export function fillDays(days: { day: string; views: number }[], range: number) {
  const have = new Map(days.map((d) => [String(d.day).slice(0, 10), Number(d.views)]));
  return Array.from({ length: range }, (_, i) => {
    const d = new Date(Date.now() - (range - 1 - i) * 864e5 + 3 * 36e5).toISOString().slice(0, 10);
    return { day: d, views: have.get(d) || 0 };
  });
}
export const dayWord = (day: string, lang: string) => new Date(day + 'T12:00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US', { month: 'short', day: 'numeric' });
/** Seconds as "3m 20s" or "1h 5m". */
export function spent(seconds: number, lang: string) {
  const s = Math.round(seconds || 0); const ar = lang === 'ar';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  if (h) return ar ? `${h}س ${m}د` : `${h}h ${m}m`;
  if (m) return ar ? `${m}د ${s % 60}ث` : `${m}m ${s % 60}s`;
  return ar ? `${s}ث` : `${s}s`;
}
