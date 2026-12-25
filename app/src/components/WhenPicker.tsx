// Picking when a wave goes up: a day (today and the next 29) and a time every 15 minutes, never
// sooner than 10 minutes from now. Times are the phone's own.
import { RowScroll } from './WaveSheets';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSettings } from '../lib/settings';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { Icon, Press, T } from './ui';

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function whenLabel(at: Date | string, lang: string) {
  const d = typeof at === 'string' ? new Date(at) : at;
  const locale = lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US';
  try {
    return d.toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  } catch { return d.toISOString().slice(0, 16).replace('T', ' '); }
}

export function WhenPicker({ value, onPick }: { value: Date | null; onPick: (at: Date | null) => void }) {
  const account = useAccount();
  // Where your people are: the best hours, one tap each.
  const [best, setBest] = useState<string[]>([]);
  useEffect(() => { if (account.token) api<{ times: { next: string }[] }>('/api/app/w/best-times', { token: account.token }).then((r) => setBest((r.times || []).map((x) => x.next))).catch(() => {}); }, [account.token]);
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
  const chip = (on: boolean) => ({ paddingHorizontal: 14, height: 36, borderRadius: 18, justifyContent: 'center' as const, backgroundColor: on ? colors.solid : colors.raised });
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ gap: 14, paddingBottom: 8 }}>
      {best.length ? (
        <View style={{ gap: 8 }}>
          <T weight="bold" size={14} style={{ paddingHorizontal: 2 }}>{t('bestTimes')}</T>
          <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
            {best.map((x) => { const at = new Date(x); const on = value?.getTime() === at.getTime(); return (
              <Press key={x} onPress={() => { setDay(startOfDay(at)); onPick(at); }} scaleTo={0.94} style={[chip(Boolean(on)), { flexDirection: dir, alignItems: 'center', gap: 6 }]}>
                <Icon name="flame" size={14} color={colors.brandInk} /><T weight="bold" size={13} style={{ color: on ? colors.solidText : colors.text }}>{whenLabel(at, lang)}</T>
              </Press>
            ); })}
          </View>
        </View>
      ) : null}
      <RowScroll contentContainerStyle={{ gap: 8, flexDirection: dir }}>
        {days.map((d, i) => (
          <Press key={d.getTime()} onPress={() => setDay(d)} scaleTo={0.94} style={chip(d.getTime() === day.getTime())}>
            <T weight="bold" size={13} style={{ color: d.getTime() === day.getTime() ? colors.bg : colors.text }}>{dayName(d, i)}</T>
          </Press>
        ))}
      </RowScroll>
      <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
        {times.map((at) => {
          const on = Boolean(value && value.getTime() === at.getTime());
          return (
            <Press key={at.getTime()} onPress={() => onPick(at)} scaleTo={0.94} style={chip(on)}>
              <T weight="bold" size={13} style={{ color: on ? colors.solidText : colors.text }}>{timeName(at)}</T>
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
