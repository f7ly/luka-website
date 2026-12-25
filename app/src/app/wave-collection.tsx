// One collection of saved waves: its name, how many, and the waves; yours can be renamed, made public or deleted.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Share, useWindowDimensions, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CollectionForm } from '../components/Collections';
import { GlassIcon, Icon, T } from '../components/ui';
import { WaveTiles } from '../components/WaveGrid';
import { MenuSheet } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { API_BASE, api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import type { Wave } from '../lib/waves';

type Data = { collection: { id: number; name: string; public: boolean; mine: boolean }; waves: Wave[] };

export default function WaveCollection() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const path = `/api/app/w/collections/${Number(id)}`;
  const [data, setData] = useState<Data | null>(peek<Data>(path, account.token) || null);
  const [gone, setGone] = useState(false);
  const [menu, setMenu] = useState<'' | 'menu' | 'sure'>('');
  const [editing, setEditing] = useState(false);
  const load = () => api<Data>(path, { token: account.token }).then(setData).catch(() => setGone(true));
  useEffect(() => { load(); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { if (data) load(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const c = data?.collection;
  const link = `${API_BASE}/wave-collection?id=${Number(id)}`;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 10, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} label={t('back')} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <T weight="bold" size={17} numberOfLines={1}>{c?.name || name || ''}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>{c && !c.public ? <Icon name="lock-closed" size={11} color={colors.muted} /> : null}<T muted size={12}>{t('nWavesWord', { n: data?.waves.length || 0 })}</T></View>
        </View>
        {c?.mine || c?.public ? <GlassIcon icon="ellipsis-horizontal" onPress={() => setMenu('menu')} label={t('moreOptions')} /> : <View style={{ width: 44 }} />}
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {data?.waves.length ? <WaveTiles waves={data.waves} list="" width={width} /> : data || gone ? <T muted style={{ textAlign: 'center', marginTop: 60, paddingHorizontal: 40 }}>{t('emptyCollection')}</T> : <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} />}
      </ScrollView>
      <MenuSheet open={menu === 'menu'} onClose={() => setMenu('')} title={c?.name} items={[
        ...(c?.public ? [{ icon: 'share-outline', label: t('share'), onPress: () => { Share.share({ message: c.name + '\n' + link, url: link }).catch(() => {}); } }] : []),
        ...(c?.mine ? [{ icon: 'pencil-outline', label: t('editCollection'), onPress: () => setEditing(true) }, { icon: 'trash-outline', label: t('deleteCollection'), danger: true, onPress: () => setMenu('sure') }] : []),
      ]} />
      <MenuSheet open={menu === 'sure'} onClose={() => setMenu('')} title={t('deleteCollectionHint')} items={[{ icon: 'trash-outline', label: t('deleteCollection'), danger: true, onPress: () => { api(path, { method: 'DELETE', token: account.token }).catch(() => {}); router.back(); } }]} />
      <CollectionForm open={editing} onClose={() => setEditing(false)} start={c ? { name: c.name, public: c.public } : undefined}
        onSave={async (v) => { await api(path, { method: 'PATCH', body: v, token: account.token }); setData((d) => (d ? { ...d, collection: { ...d.collection, ...v } } : d)); }} />
    </View>
  );
}
