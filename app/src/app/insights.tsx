// Your insights (like SoundCloud): plays over the last 7, 30 or 90 days against the period before,
// likes and comments, a bar for each day, and your top listeners.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TopListeners } from '../components/TopListeners';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';
import { ink } from '../lib/themes';

type Data = { days: number; labels: string[]; series: number[]; plays: number; before: number; likes: number; comments: number };

export default function Insights() {
  const { t, colors, rtl, lang } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(peek(`/api/app/s/insights?days=${days}`, account.token) || null);
  useEffect(() => { setData(peek(`/api/app/s/insights?days=${days}`, account.token) || null); api<Data>(`/api/app/s/insights?days=${days}`, { token: account.token }).then(setData).catch(() => {}); }, [days, account.token]);
  useFresh(() => { api<Data>(`/api/app/s/insights?days=${days}`, { token: account.token }).then(setData).catch(() => {}); }, { every: 30 });
  const change = data && data.before ? Math.round(((data.plays - data.before) / data.before) * 100) : null;
  const top = Math.max(1, ...(data?.series || [1]));
  const label = (d: string) => new Date(d).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { month: 'short', day: 'numeric' });
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: dir, alignItems: 'center', gap: 12 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} />
        <T weight="bold" size={20}>{t('yourInsights')}</T>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: insets.bottom + 120 }}>
        <View style={{ flexDirection: dir, gap: 8 }}>
          {[7, 30, 90].map((d) => (
            <Press key={d} onPress={() => setDays(d)} style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: days === d ? colors.solid : colors.raised }}>
              <T weight="bold" size={13} style={{ color: days === d ? colors.solidText : colors.text }}>{t('lastDays', { d })}</T>
            </Press>
          ))}
        </View>
        {!data ? <ActivityIndicator color={colors.muted} /> : (
          <>
            <T weight="bold" size={28} style={{ lineHeight: 36 }}>
              {t('playsInLast', { n: data.plays.toLocaleString('en-US'), d: data.days })}
              {change !== null ? <T weight="bold" size={28} style={{ color: change >= 0 ? ink(colors, '#4cd964') : colors.red }}>{' (' + (change >= 0 ? '+' : '') + change + '%)'}</T> : null}
            </T>
            <View style={{ flexDirection: dir, gap: 8, flexWrap: 'wrap' }}>
              {[['play', t('playsN', { n: data.plays.toLocaleString('en-US') } as any)], ['heart', t('likesN', { n: data.likes })], ['chatbubble', t('commentsN', { n: data.comments })]].map(([icon, text]) => (
                <View key={icon} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: colors.raised }}>
                  <Icon name={icon as any} size={14} /><T size={13}>{text}</T>
                </View>
              ))}
            </View>
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T muted size={12}>{data.labels.length ? label(data.labels[0]) + ' – ' + label(data.labels[data.labels.length - 1]) : ''}</T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: days > 30 ? 1 : 3, height: 160, direction: 'ltr' } as any}>
                {data.series.map((n, i) => <View key={i} style={{ flex: 1, height: Math.max(2, (n / top) * 160), borderRadius: 2, backgroundColor: '#f5a04a' }} />)}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', direction: 'ltr' } as any}>
                <T muted size={11}>0</T><T muted size={11}>{top}</T>
              </View>
            </View>
            <TopListeners />
          </>
        )}
      </ScrollView>
    </View>
  );
}
