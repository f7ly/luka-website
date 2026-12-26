// Your mixes with others: the ones waiting for your yes first, then the ones you have.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { BackArrow, BackTop, FaceTile, PlaceRow, SmallTitle } from '../components/MusicParts';
import { Page } from '../components/Page';
import { Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';

type Item = { person: { id: number; name: string; avatar: string }; state: 'on' | 'asked' | 'asks' };
export default function Blends() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const [list, setList] = useState<Item[] | null>(peek<{ blends: Item[] }>('/api/app/x/blends', account.token)?.blends || null);
  useFocusEffect(useCallback(() => { if (!account.token) { setList([]); return; } api<{ blends: Item[] }>('/api/app/x/blends', { token: account.token }).then((r) => setList(r.blends)).catch(() => setList((l) => l || [])); }, [account.token]));
  const order = { asks: 0, on: 1, asked: 2 } as const;
  return (
    <Page inTabs={false} wave={{ crest: 60, side: <BackArrow />, title: <SmallTitle>{t('blendsTitle')}</SmallTitle>, top: <BackTop title={t('blendsTitle')} /> }}>
      <View style={{ height: 14 }} />
      {!list ? <ActivityIndicator color={colors.muted} /> : !list.length ? (
        <View style={{ alignItems: 'center', gap: 14, padding: 40 }}>
          <Icon name="git-merge-outline" size={50} color={colors.muted} /><T muted style={{ textAlign: 'center' }}>{t('blendsEmpty')}</T>
          <Press onPress={() => router.push('/find-people' as any)} style={{ paddingHorizontal: 24, height: 44, borderRadius: 22, backgroundColor: colors.accent, justifyContent: 'center' }}><T weight="bold" style={{ color: colors.accentText }}>{t('findPeople')}</T></Press>
        </View>
      ) : [...list].sort((a, b) => order[a.state] - order[b.state]).map((x, i) => (
        <Animated.View key={x.person.id} entering={arrive(i)}>
          <PlaceRow art={<FaceTile name={x.person.name} uri={x.person.avatar || undefined} />} title={t('blendWith', { name: x.person.name })} end={<Icon name="chevron-forward" size={20} flip />} onPress={() => router.push({ pathname: '/blend' as any, params: { id: String(x.person.id) } })}
            under={<T size={14} muted={x.state !== 'asks'} weight={x.state === 'asks' ? 'semi' : undefined}>{t(x.state === 'on' ? 'blendReady' : x.state === 'asks' ? 'blendAsksShort' : 'blendAskedShort')}</T>} />
        </Animated.View>
      ))}
    </Page>
  );
}
