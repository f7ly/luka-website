// Your waves waiting for their time: each with its cover, words and when it goes up. Post it now,
// pick another time, or delete it.
import { goBack } from '../lib/goBack';
import { Empty } from '../components/Empty';
import { startWave } from '../lib/waveDraft';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DragSheet } from '../components/DragSheet';
import { GlassIcon, Press, T } from '../components/ui';
import { WhenPicker, whenLabel } from '../components/WhenPicker';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';

type Waiting = { id: number; kind: string; poster: string; caption: string; publishAt: string };

export default function WaveScheduled() {
  const account = useAccount();
  const { t, colors, lang, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Waiting[] | null>(peek<{ waves: Waiting[] }>('/api/app/w/scheduled', account.token)?.waves || null);
  const [moving, setMoving] = useState<Waiting | null>(null);
  const load = () => api<{ waves: Waiting[] }>('/api/app/w/scheduled', { token: account.token }).then((r) => setList(r.waves)).catch(() => setList((x) => x || []));
  useFresh(load, { every: 30 });
  useEffect(() => { load(); }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const dir = rtl ? 'row-reverse' as const : 'row' as const;

  const postNow = async (w: Waiting) => {
    setList((l) => (l || []).filter((x) => x.id !== w.id));
    try { await api(`/api/app/w/scheduled/${w.id}`, { method: 'POST', body: { now: true }, token: account.token }); router.push({ pathname: '/wave', params: { id: String(w.id) } }); }
    catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); load(); }
  };
  const remove = (w: Waiting) => Alert.alert(t('cancelSchedule'), undefined, [
    { text: t('cancel'), style: 'cancel' },
    { text: t('cancelSchedule'), style: 'default', onPress: async () => { setList((l) => (l || []).filter((x) => x.id !== w.id)); await api(`/api/app/w/scheduled/${w.id}`, { method: 'DELETE', token: account.token }).catch(() => load()); } },
  ]);
  const move = async (w: Waiting, at: Date | null) => {
    setMoving(null);
    if (!at) { postNow(w); return; }
    setList((l) => (l || []).map((x) => (x.id === w.id ? { ...x, publishAt: at.toISOString() } : x)));
    try { await api(`/api/app/w/scheduled/${w.id}`, { method: 'POST', body: { publishAt: at.toISOString() }, token: account.token }); }
    catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); load(); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('scheduledWaves')}</T>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}>
        {!list ? <ActivityIndicator style={{ marginTop: 30 }} /> : !list.length ? <Empty icon="time-outline" title={t('noScheduled')} said={t('noScheduledSaid')} action={t('makeWave')} onPress={() => startWave(router.push)} /> : list.map((w) => (
          <View key={w.id} style={{ flexDirection: dir, gap: 12 }}>
            <View style={{ width: 72, height: 96, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.raised }}>
              {w.poster ? <Image source={{ uri: w.poster }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <T weight="bold" size={14}>{whenLabel(w.publishAt, lang)}</T>
              {w.caption ? <T muted size={13} numberOfLines={2}>{w.caption}</T> : null}
              <View style={{ flexDirection: dir, gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                <Press onPress={() => postNow(w)} style={{ paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: colors.solid, justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: colors.solidText }}>{t('postNowWord')}</T></Press>
                <Press onPress={() => setMoving(w)} style={{ paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={13}>{t('changeTime')}</T></Press>
                <Press onPress={() => remove(w)} style={{ paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: colors.danger }}>{t('cancelSchedule')}</T></Press>
              </View>
            </View>
          </View>
        ))}
      </ScrollView>
      <DragSheet visible={Boolean(moving)} onClose={() => setMoving(null)} header={<T weight="bold" size={16} style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 }}>{t('changeTime')}</T>}>
        <View style={{ paddingHorizontal: 20 }}>
          {moving ? <WhenPicker value={new Date(moving.publishAt)} onPick={(at) => move(moving, at)} /> : null}
        </View>
      </DragSheet>
    </View>
  );
}
