// Offline waves, like TikTok's: fetch some while you have Wi-Fi, watch them with no connection.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { WaveTiles } from '../components/WaveGrid';
import { MenuSheet, toast } from '../components/WaveSheets';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { useCatalog } from '../lib/catalog';
import { ease } from '../lib/motion';
import { checkOffline, clearOffline, fetchOffline, loadOffline, offlineReady, offlineSize, offlineWaves, stopOffline, useOffline } from '../lib/offlineWaves';
import { useSettings } from '../lib/settings';
import { handWaves } from '../lib/waves';

const CHOICES = [10, 25, 50];
export default function WaveOffline() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { list, job } = useOffline();
  const [count, setCount] = useState(25);
  const [sure, setSure] = useState(false);
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  useEffect(() => { loadOffline(account.token).then(() => checkOffline(account.token)).catch(() => {}); }, [account.token]);
  const fill = useSharedValue(0);
  useEffect(() => { fill.value = withTiming(job ? job.done / Math.max(1, job.total) : 0, { duration: 300, easing: ease }); }, [job?.done, Boolean(job)]); // eslint-disable-line react-hooks/exhaustive-deps
  const bar = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  const get = async () => {
    try { const n = await fetchOffline(count, account.token, (id) => catalog.byId(id)?.audioUrl); toast(n ? t('offlineGot', { n }) : t('offlineNone')); } catch { toast(t('offlineNoNet')); }
  };
  const waves = offlineWaves();
  const mb = offlineSize() / 1048576;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 8, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('offlineWaves')}</T>
        {list.length ? <GlassIcon icon="trash-outline" onPress={() => setSure(true)} label={t('delete')} /> : <View style={{ width: 44 }} />}
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 18, gap: 14 }}>
          <T muted size={14} style={{ textAlign: rtl ? 'right' : 'left' }}>{offlineReady ? t('offlineHint') : t('offlineAppOnly')}</T>
          {job ? (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: dir, alignItems: 'center' }}><T weight="bold" size={15} style={{ flex: 1 }}>{t('offlineGetting', { a: job.done, b: job.total })}</T><Press onPress={stopOffline} hitSlop={10}><T weight="bold" size={14} style={{ color: colors.red }}>{t('stopWord')}</T></Press></View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.raised, overflow: 'hidden', flexDirection: dir }}><Animated.View style={[{ height: 6, borderRadius: 3, backgroundColor: colors.brand }, bar]} /></View>
            </View>
          ) : offlineReady ? (
            <>
              <View style={{ flexDirection: dir, gap: 8 }}>
                {CHOICES.map((n) => <Press key={n} onPress={() => setCount(n)} style={{ flex: 1, height: 54, borderRadius: 27, backgroundColor: count === n ? colors.solid : colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={17} style={{ color: count === n ? colors.solidText : colors.text }}>{n}</T></Press>)}
              </View>
              <Press onPress={get} style={{ height: 48, borderRadius: 24, backgroundColor: colors.brand, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}><Icon name="download-outline" size={19} color={colors.brandText} /><T weight="bold" style={{ color: colors.brandText }}>{t('offlineGet')}</T></Press>
            </>
          ) : null}
          {list.length ? (
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
              <T muted size={13} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{t('nWavesWord', { n: list.length })} · {mb < 1 ? '<1' : Math.round(mb)} MB</T>
              <Press onPress={() => router.push({ pathname: '/wave', params: { id: String(waves[0].id), list: 'hand:' + handWaves(waves) } })} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 18, height: 38, borderRadius: 19, backgroundColor: colors.raised }}><Icon name="play" size={14} /><T weight="bold" size={14}>{t('watchWord')}</T></Press>
            </View>
          ) : null}
        </View>
        {waves.length ? <WaveTiles waves={waves} list="" width={width} /> : null}
      </ScrollView>
      <MenuSheet open={sure} onClose={() => setSure(false)} title={t('offlineClearHint')} items={[{ icon: 'trash-outline', label: t('offlineClear'), danger: true, onPress: () => { clearOffline(); } }]} />
    </View>
  );
}
