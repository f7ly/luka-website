// The top of Waves: today, this week or this month; the waves in order, and the people behind them.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { FollowButton } from '../components/SuggestedPeople';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { handWaves, short, type Wave, type WaveAuthor } from '../lib/waves';

type Data = { days: number; waves: Wave[]; people: (WaveAuthor & { waves: number; points: number })[] };
export default function WaveTop() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [days, setDays] = useState(7);
  const [tab, setTab] = useState<'waves' | 'people'>('waves');
  const path = `/api/app/w/top?days=${days}`;
  const [all, setAll] = useState<Record<number, Data>>(() => { const p = peek<Data>(path, account.token); return p ? { 7: p } : {}; });
  useEffect(() => { let old = false; api<Data>(path, { token: account.token }).then((r) => { if (!old) setAll((a) => ({ ...a, [days]: r })); }).catch(() => { if (!old) setAll((a) => (a[days] ? a : { ...a, [days]: { days, waves: [], people: [] } })); }); return () => { old = true; }; }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = all[days];
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const chip = (on: boolean, label: string, go: () => void) => <Press key={label} onPress={go} style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: on ? colors.solid : colors.raised, justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: on ? colors.solidText : colors.text }}>{label}</T></Press>;
  const place = (i: number) => <T weight="bold" size={i < 3 ? 26 : 17} style={{ width: 36, textAlign: 'center', color: i < 3 ? colors.brandInk : colors.muted }}>{i + 1}</T>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('topWaves')}</T><View style={{ width: 44 }} />
      </View>
      <View style={{ flexDirection: dir, borderBottomWidth: 0.5, borderBottomColor: colors.line, marginTop: 6 }}>
        {(['waves', 'people'] as const).map((k) => <Press key={k} onPress={() => setTab(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: tab === k ? colors.text : 'transparent' }}><T weight="bold" size={15} muted={tab !== k}>{t(k === 'waves' ? 'wavesTab' : 'accountsTab')}</T></Press>)}
      </View>
      <View style={{ flexDirection: dir, gap: 8, padding: 12 }}>{([[1, 'todayWord'], [7, 'thisWeekWord'], [30, 'thisMonthWord']] as [number, any][]).map(([d, l]) => chip(days === d, t(l), () => setDays(d)))}</View>
      <ScrollView showsVerticalScrollIndicator={false} key={tab + days} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {!data ? <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} /> : (tab === 'waves' ? !data.waves.length : !data.people.length) ? <T muted style={{ textAlign: 'center', marginTop: 50 }}>{t('nothingInThisTime')}</T> : tab === 'waves' ? data.waves.map((w, i) => (
          <Animated.View key={w.id} entering={arrive(i)}>
            <Press onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id), list: 'hand:' + handWaves(data.waves) } })} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 7 }}>
              {place(i)}
              <View style={{ width: 66, height: 88, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.raised }}>{w.poster || w.kind === 'photo' ? <Image source={{ uri: w.poster || w.video }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}</View>
              <View style={{ flex: 1, gap: 4 }}>
                <T weight="bold" size={14} numberOfLines={2} style={{ textAlign: rtl ? 'right' : 'left' }}>{w.title || w.caption || w.author.name}</T>
                <T muted size={12} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{w.title || w.caption ? w.author.name : w.author.username ? '@' + w.author.username : ''}</T>
                <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>{([['play-outline', w.views], ['heart-outline', w.likesHidden ? -1 : w.likes]] as [any, number][]).filter(([, n]) => n >= 0).map(([icon, n]) => <View key={icon} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}><Icon name={icon} size={13} color={colors.muted} /><T muted size={12}>{short(n)}</T></View>)}</View>
              </View>
            </Press>
          </Animated.View>
        )) : data.people.map((p, i) => (
          <Animated.View key={(p.artistId ? 'a' + p.artistId : 'p' + p.id)} entering={arrive(i)}>
            <Press onPress={() => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
              {place(i)}<Avatar name={p.name} uri={p.avatar || undefined} size={50} />
              <View style={{ flex: 1, gap: 2 }}><View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} owner={p.owner} /> : null}</View><T muted size={12} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('nWavesWord', { n: p.waves })}</T></View>
              {p.id !== Number(account.listener?.id) ? <FollowButton person={p as any} /> : null}
            </Press>
          </Animated.View>
        ))}
      </ScrollView>
    </View>
  );
}
