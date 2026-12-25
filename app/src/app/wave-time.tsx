// Screen time in Waves: today, the week, and the rules you set for yourself. Stays on this phone.
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bars, dayWord } from '../components/Bars';
import { GlassIcon, Press, T } from '../components/ui';
import { dayKey, setRules, useScreenTime, weekOf } from '../lib/screenTime';
import { useSettings } from '../lib/settings';

export default function WaveTime() {
  const { t, colors, rtl, lang } = useSettings();
  const insets = useSafeAreaInsets();
  const { days, opens, rules } = useScreenTime();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const week = weekOf(days);
  const today = days[dayKey()] || 0;
  const lived = week.filter((x) => x.seconds > 0);
  const usual = lived.length ? lived.reduce((n, x) => n + x.seconds, 0) / lived.length : 0;
  const spent = (s: number) => long(Math.round(s / 60));
  const long = (m: number) => (m < 60 ? t('minutesN', { n: m }) : m % 60 ? t('hoursMinutes', { h: Math.floor(m / 60), m: m % 60 }) : m === 60 ? t('oneHour') : t('hoursN', { n: m / 60 }));
  const card = { marginHorizontal: 14, borderRadius: 14, backgroundColor: colors.surface, padding: 16, gap: 12 };
  const hour = (h: number) => { try { return new Date(2026, 0, 1, h).toLocaleTimeString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { hour: 'numeric' }); } catch { return h + ':00'; } };
  const choose = (title: string, hint: string, value: number, list: [number, string][], pick: (n: number) => void) => (
    <View style={card}>
      <View style={{ gap: 3 }}><T weight="bold" size={16}>{title}</T><T muted size={13}>{hint}</T></View>
      <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
        {list.map(([n, label]) => (
          <Press key={n} onPress={() => pick(n)} scaleTo={0.94} style={{ height: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: value === n ? colors.solid : colors.raised }}>
            <T weight="bold" size={13} style={{ color: value === n ? colors.solidText : colors.text }}>{label}</T>
          </Press>
        ))}
      </View>
    </View>
  );
  const mins = (n: number): [number, string] => [n, long(n)];
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 8, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('screenTime')}</T>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 6, paddingBottom: insets.bottom + 40 }}>
        <View style={card}>
          <View style={{ flexDirection: dir, justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}><T muted size={13}>{t('todayWord')}</T><T weight="bold" size={26}>{spent(today)}</T></View>
            <View style={{ gap: 2, alignItems: rtl ? 'flex-start' : 'flex-end' }}><T muted size={13}>{t('usualDay')}</T><T weight="bold" size={18}>{spent(usual)}</T><T muted size={12}>{t('opensToday', { n: opens[dayKey()] || 0 })}</T></View>
          </View>
          {rules.limit ? <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.raised, overflow: 'hidden', flexDirection: dir }}><View style={{ width: `${Math.min(100, (today / (rules.limit * 60)) * 100)}%`, backgroundColor: today >= rules.limit * 60 ? colors.red : '#20d56b' }} /></View> : null}
          <Bars values={week.map((x) => Math.round(x.seconds / 60))} label={(i) => dayWord(week[i].day, lang)} ends={[dayWord(week[0].day, lang), t('todayWord')]} color={colors.theme ? colors.brandInk : '#25f4ee'} />
        </View>
        {choose(t('dailyLimit'), t('dailyLimitHint'), rules.limit, [[0, t('off')], mins(20), mins(40), mins(60), mins(90), mins(120)], (n) => setRules({ limit: n }))}
        {choose(t('restEvery'), t('restEveryHint'), rules.rest, [[0, t('off')], mins(10), mins(20), mins(30), mins(60)], (n) => setRules({ rest: n }))}
        {choose(t('sleepFrom'), t('sleepFromHint'), rules.sleep, [[-1, t('off')], ...[21, 22, 23, 0, 1, 2].map((h) => [h, hour(h)] as [number, string])], (n) => setRules({ sleep: n }))}
        <T muted size={12} style={{ textAlign: 'center', paddingHorizontal: 30 }}>{t('screenTimeLocal')}</T>
      </ScrollView>
    </View>
  );
}
