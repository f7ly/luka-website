// What you asked to see less of in For You: makers, sounds and hashtags; take any of them back.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from '../components/WaveSheets';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { leave, reflow } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';

type Item = { kind: 'person' | 'sound' | 'tag'; key: string; label: string };
export default function WaveLess() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Item[] | null>(peek<{ items: Item[] }>('/api/app/w/less', account.token)?.items || null);
  useEffect(() => { api<{ items: Item[] }>('/api/app/w/less', { token: account.token }).then((r) => setItems(r.items)).catch(() => setItems((l) => l || [])); }, [account.token]);
  useFresh(() => { api<{ items: Item[] }>('/api/app/w/less', { token: account.token }).then((r) => setItems(r.items)).catch(() => setItems((l) => l || [])); }, { every: 60 });
  const back = (x: Item) => { setItems((l) => (l || []).filter((y) => y !== x)); api('/api/app/w/less', { method: 'DELETE', body: { kind: x.kind, key: x.key }, token: account.token }).catch(() => { setItems((l) => [x, ...(l || [])]); toast(t('somethingWrong')); }); };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 8, flexDirection: dir, alignItems: 'center' }}><GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} /><T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('lessTitle')}</T><View style={{ width: 44 }} /></View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 6 }}>
        <T muted size={13} style={{ marginBottom: 8, textAlign: rtl ? 'right' : 'left' }}>{t('lessHint')}</T>
        {!items ? <ActivityIndicator color={colors.muted} /> : !items.length ? <T muted style={{ textAlign: 'center', marginTop: 40 }}>{t('lessNone')}</T> : items.map((x) => (
          <Animated.View key={x.kind + x.key} layout={reflow} exiting={leave} style={{ flexDirection: dir, alignItems: 'center', gap: 12, minHeight: 52 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name={x.kind === 'person' ? 'person-outline' : x.kind === 'sound' ? 'musical-notes-outline' : 'pricetag-outline'} size={19} /></View>
            <T weight="bold" size={15} numberOfLines={1} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{x.kind === 'tag' ? '#' + x.key : x.label || x.key}</T>
            <Press onPress={() => back(x)} style={{ paddingHorizontal: 14, height: 34, borderRadius: 8, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={13}>{t('undoWord')}</T></Press>
          </Animated.View>
        ))}
      </ScrollView>
    </View>
  );
}
