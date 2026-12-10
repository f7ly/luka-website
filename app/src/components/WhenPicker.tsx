// Picking when a wave goes up: a day (today and the next 29) and a time every 15 minutes, never
// sooner than 10 minutes from now. Times are the phone's own.
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { Press, T } from './ui';

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function whenLabel(at: Date | string, lang: string) {
  const d = typeof at === 'string' ? new Date(at) : at;
  const locale = lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US';
  try {
    return d.toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  } catch { return d.toISOString().slice(0, 16).replace('T', ' '); }
}

export function WhenPicker({ value, onPick }: { value: Date | null; onPick: (at: Date | null) => void }) {
  const { t, colors, lang, rtl } = useSettings();
  const soonest = useMemo(() => new Date(Date.now() + 10 * 60e3), []);
  const days = useMemo(() => Array.from({ length: 30 }, (_, i) => { const d = startOfDay(new Date()); d.setDate(d.getDate() + i); return d; }), []);
  const [day, setDay] = useState(() => startOfDay(value || soonest));
  const times = useMemo(() => {
    const out: Date[] = [];
    for (let m = 0; m < 24 * 60; m += 15) {
      const at = new Date(day); at.setMinutes(m);
      if (at >= soonest) out.push(at);
    }
    return out;
  }, [day, soonest]);
  const locale = lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US';
  const dayName = (d: Date, i: number) => (i === 0 ? t('todayWord') : i === 1 ? t('tomorrowWord') : (() => { try { return d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }); } catch { return d.toDateString(); } })());
  const timeName = (d: Date) => { try { return d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }); } catch { return d.toTimeString().slice(0, 5); } };
  const chip = (on: boolean) => ({ paddingHorizontal: 14, height: 36, borderRadius: 18, justifyContent: 'center' as const, backgroundColor: on ? colors.text : colors.raised });
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ gap: 14, paddingBottom: 8 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, flexDirection: dir }}>
        {days.map((d, i) => (
          <Press key={d.getTime()} onPress={() => setDay(d)} scaleTo={0.94} style={chip(d.getTime() === day.getTime())}>
            <T weight="bold" size={13} style={{ color: d.getTime() === day.getTime() ? colors.bg : colors.text }}>{dayName(d, i)}</T>
          </Press>
        ))}
      </ScrollView>
      <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
        {times.map((at) => {
          const on = Boolean(value && value.getTime() === at.getTime());
          return (
            <Press key={at.getTime()} onPress={() => onPick(at)} scaleTo={0.94} style={chip(on)}>
              <T weight="bold" size={13} style={{ color: on ? colors.bg : colors.text }}>{timeName(at)}</T>
            </Press>
          );
        })}
      </View>
      {value ? (
        <Press onPress={() => onPick(null)} style={{ alignSelf: 'flex-start', paddingVertical: 6 }}>
          <T weight="bold" size={14} style={{ color: colors.danger }}>{t('postNowInstead')}</T>
        </Press>
      ) : null}
    </View>
  );
}
