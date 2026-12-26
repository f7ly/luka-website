// Your mixes with others: the ones waiting for your yes first, then the ones you have.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { goBack } from '../lib/goBack';
import { Page } from '../components/Page';
import { Avatar, GlassIcon, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';

type Item = { person: { id: number; name: string; avatar: string }; state: 'on' | 'asked' | 'asks' };
export default function Blends() {
  const { t, colors } = useSettings();
  const account = useAccount(); const row = useRow();
  const [list, setList] = useState<Item[] | null>(peek<{ blends: Item[] }>('/api/app/x/blends', account.token)?.blends || null);
  useFocusEffect(useCallback(() => { if (!account.token) { setList([]); return; } api<{ blends: Item[] }>('/api/app/x/blends', { token: account.token }).then((r) => setList(r.blends)).catch(() => setList((l) => l || [])); }, [account.token]));
  const order = { asks: 0, on: 1, asked: 2 } as const;
  return (
    <Page inTabs={false}>
      <View style={[row, { paddingHorizontal: 12, gap: 10, marginBottom: 14 }]}><GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} /><T weight="bold" size={22} style={{ flex: 1 }}>{t('blendsTitle')}</T></View>
      {!list ? <ActivityIndicator color={colors.muted} /> : !list.length ? (
        <View style={{ alignItems: 'center', gap: 14, padding: 40 }}>
          <Icon name="git-merge-outline" size={50} color={colors.muted} /><T muted style={{ textAlign: 'center' }}>{t('blendsEmpty')}</T>
          <Press onPress={() => router.push('/find-people' as any)} style={{ paddingHorizontal: 24, height: 44, borderRadius: 22, backgroundColor: colors.accent, justifyContent: 'center' }}><T weight="bold" style={{ color: colors.accentText }}>{t('findPeople')}</T></Press>
        </View>
      ) : [...list].sort((a, b) => order[a.state] - order[b.state]).map((x, i) => (
        <Animated.View key={x.person.id} entering={arrive(i)}>
          <Press onPress={() => router.push({ pathname: '/blend' as any, params: { id: String(x.person.id) } })} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 9 }]}>
            <Avatar name={x.person.name} uri={x.person.avatar || undefined} size={54} />
            <View style={{ flex: 1, gap: 2 }}><T weight="bold" size={16} numberOfLines={1}>{t('blendWith', { name: x.person.name })}</T><T size={13} muted={x.state !== 'asks'} style={x.state === 'asks' ? { color: colors.brandInk } : undefined}>{t(x.state === 'on' ? 'blendReady' : x.state === 'asks' ? 'blendAsksShort' : 'blendAskedShort')}</T></View>
            <Icon name="chevron-forward" size={18} flip color={colors.muted} />
          </Press>
        </Animated.View>
      ))}
    </Page>
  );
}
