// A hashtag's page, like TikTok's: #tag, how many waves, and its waves in a grid (most watched first).
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { WaveTiles } from '../components/WaveGrid';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { short, type Wave } from '../lib/waves';
import { createPath } from '../lib/waveDraft';

export default function WaveTag() {
  const { tag } = useLocalSearchParams<{ tag: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const name = String(tag || '').replace(/^#/, '').toLowerCase();
  const path = `/api/app/w/tag/${encodeURIComponent(name)}`;
  const [data, setData] = useState<{ count: number; waves: Wave[] } | null>(peek(path, account.token) || null);
  useEffect(() => { api<{ count: number; waves: Wave[] }>(path, { token: account.token }).then(setData).catch(() => setData({ count: 0, waves: [] })); }, [path, account.token]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 60, paddingBottom: insets.bottom + 110 }}>
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, marginBottom: 16 }}>
          <View style={{ width: 84, height: 84, borderRadius: 10, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" size={42}>#</T>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <T weight="bold" size={22} numberOfLines={1}>#{name}</T>
            <T muted size={13}>{short(data?.count || 0)} {t('wavesWord')}</T>
          </View>
        </View>
        {data?.waves.length ? <WaveTiles waves={data.waves} list={`tag:${name}`} width={width} /> : data ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noWavesYet')}</T> : null}
      </ScrollView>
      <View style={{ position: 'absolute', top: insets.top + 6, left: 12 }}><GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} /></View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 16, alignItems: 'center' }}>
        <Press onPress={() => (account.token ? router.push({ pathname: createPath() as any, params: { caption: '#' + name + ' ' } }) : router.push('/account'))} style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 26, height: 50, borderRadius: 25, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="videocam" size={18} color="#fff" /><T weight="bold" size={15} style={{ color: '#fff' }}>{t('joinHashtag')}</T>
        </Press>
      </View>
    </View>
  );
}
