// About this account: who it is, then what's known of it, a row each.
import { useCallback, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Logo } from '../components/Logo';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { useMain } from '../lib/affiliates';
import { api, keepAnswer, peek } from '../lib/api';
import { countryName } from '../lib/countries';
import { dayMonthYear, monthYear } from '../lib/saudiDate';
import { useSettings } from '../lib/settings';
import type { WaveAuthor } from '../lib/waves';

type About = { author: WaveAuthor; createdAt: string | null; country: string; verified: boolean; verifiedAt: string | null; renamed?: { times: number; last: string | null } };

export default function AccountAbout() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { token } = useAccount();
  const { t, colors, rtl, lang } = useSettings(); const insets = useSafeAreaInsets();
  const path = `/api/app/w/about/${Number(id)}`;
  const [data, setData] = useState<About | null>(() => peek<About>(path, token) || null); const [problem, setProblem] = useState('');
  useFocusEffect(useCallback(() => { api<About>(path, { token }).then((r) => { setData(r); setProblem(''); keepAnswer(path, token, r); }).catch((e: any) => setProblem(e?.message || t('somethingWrong'))); }, [path, token])); // eslint-disable-line react-hooks/exhaustive-deps
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const row = (icon: string, title: string, said?: ReactNode) => (
    <View style={{ flexDirection: dir, alignItems: 'center', gap: 16, minHeight: 62, paddingVertical: 9 }}>
      <Icon name={icon as any} size={24} />
      <View style={{ flex: 1, gap: 2 }}><T weight="bold" size={16} style={side}>{title}</T>{said ? <T muted size={14.5} style={side}>{said}</T> : null}</View>
    </View>
  );
  const a = data?.author; const main = useMain(a); const place = data?.country ? countryName(data.country, lang) : '';
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 8, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('aboutAccount')}</T><View style={{ width: 44 }} />
      </View>
      {data && a ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40, alignSelf: 'center', width: '100%', maxWidth: 560 }}>
          <View style={{ alignItems: 'center', paddingTop: 18, paddingBottom: 26 }}>
            <Avatar name={a.name} uri={a.avatar || undefined} size={104} />
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 6, marginTop: 14, maxWidth: '100%' }}>
              <T weight="bold" size={23} numberOfLines={1} style={{ flexShrink: 1 }}>{a.name}</T>
              {a.verified ? <VerifiedBadge of={a} tone={a.verified} size={20} owner={a.owner} /> : null}
            </View>
            {a.username ? <T muted size={15} style={{ writingDirection: 'ltr' }}>@{a.username}</T> : null}
            <View style={{ marginTop: 18 }}><Logo size={38} /></View>
          </View>
          {place ? row('location-outline', t('madeIn'), place) : null}
          {data.createdAt ? row('calendar-outline', t('madeOn'), dayMonthYear(data.createdAt, lang)) : null}
          {data.verified ? row('checkmark-circle-outline', t('verifiedWord'), data.verifiedAt ? t('sinceWhen', { when: monthYear(data.verifiedAt, lang) }) : undefined) : null}
          {main ? (
            <Press onPress={() => router.push({ pathname: '/wave-profile', params: main.artistId ? { kind: 'artist', id: String(main.artistId) } : { kind: 'person', id: String(main.id) } })} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 16, minHeight: 62, paddingVertical: 9 }}>
              <Avatar name={main.name} uri={main.avatar || undefined} size={26} />
              <T weight="bold" size={16} style={[side, { flex: 1 }]}>{t('affiliateOf')} {'\u2068@' + main.username + '\u2069'}</T>
              <Icon name="chevron-forward" flip size={17} color={colors.muted} />
            </Press>
          ) : null}
          {data.renamed ? row('at-outline', t('handleChanges'), data.renamed.last ? t('handleTimes', { n: data.renamed.times, when: monthYear(data.renamed.last, lang) }) : String(data.renamed.times)) : null}
        </ScrollView>
      ) : problem ? <T muted style={{ textAlign: 'center', marginTop: 60, paddingHorizontal: 30 }}>{problem}</T> : null}
    </View>
  );
}
