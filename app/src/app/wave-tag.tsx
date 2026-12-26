// A hashtag's page, like TikTok's: #tag, how many waves, and its waves in a grid (most watched first).
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { ChallengeBanner } from '../components/Challenge';
import { toast, ToastHost } from '../components/WaveSheets';
import { WaveTiles } from '../components/WaveGrid';
import { LoadFailed } from '../components/LoadFailed';
import { isDrop } from '../lib/net';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { short, type Wave } from '../lib/waves';
import { startWave } from '../lib/waveDraft';
import { useFresh } from '../lib/fresh';

export default function WaveTag() {
  const { tag } = useLocalSearchParams<{ tag: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const name = String(tag || '').replace(/^#/, '').toLowerCase();
  const path = `/api/app/w/tag/${encodeURIComponent(name)}`;
  const [data, setData] = useState<{ count: number; waves: Wave[] } | null>(peek(path, account.token) || null);
  const [failed, setFailed] = useState(false);
  const load = () => { api<{ count: number; waves: Wave[] }>(path, { token: account.token }).then((r) => { setFailed(false); setData(r); }).catch((e) => { if (isDrop(e)) setFailed(true); else setData({ count: 0, waves: [] }); }); };
  useEffect(load, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(load);
  const at = `/api/app/w/tags/${encodeURIComponent(name)}/follow`;
  const [follow, setFollow] = useState<{ following: boolean; followers: number } | null>(peek(at, account.token) || null);
  const [sort, setSort] = useState<'top' | 'new'>('top');
  // The challenge's own sound, on already when you join.
  const [sound, setSound] = useState<number | null>(null);
  useEffect(() => { if (name) api<{ following: boolean; followers: number }>(at, { token: account.token }).then(setFollow).catch(() => {}); }, [at, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(() => { if (name) api<{ following: boolean; followers: number }>(at, { token: account.token }).then(setFollow).catch(() => {}); }, { every: 30 });
  const flip = () => {
    if (!account.token) { router.push('/account'); return; }
    const was = follow; const on = !follow?.following;
    setFollow({ following: on, followers: Math.max(0, (follow?.followers || 0) + (on ? 1 : -1)) });
    api(at, { method: on ? 'PUT' : 'DELETE', token: account.token }).then(() => { if (on) toast(t('tagFollowed')); }).catch((e: any) => { setFollow(was); toast(e?.message || t('somethingWrong')); });
  };
  const waves = sort === 'top' ? data?.waves || [] : [...(data?.waves || [])].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 60, paddingBottom: insets.bottom + 110 }}>
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, marginBottom: 16 }}>
          <View style={{ width: 84, height: 84, borderRadius: 10, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" size={42}>#</T>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <T weight="bold" size={22} numberOfLines={1}>#{name}</T>
            <T muted size={13}>{t('nWavesWord', { n: short(data?.count || 0) })}{follow?.followers ? ' · ' + t('tagFollowers', { n: short(follow.followers) }) : ''}</T>
          </View>
          <Press onPress={flip} haptic style={{ paddingHorizontal: 18, height: 38, borderRadius: 19, backgroundColor: follow?.following ? colors.raised : colors.brand, justifyContent: 'center' }}>
            <T weight="bold" size={14} style={{ color: follow?.following ? colors.text : colors.brandText }}>{follow?.following ? t('followingBtn') : t('followTag')}</T>
          </Press>
        </View>
        <ChallengeBanner tag={name} onSound={setSound} />
        {(data?.waves.length || 0) > 2 ? (
          <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 10 }}>
            {(['top', 'new'] as const).map((k) => <Press key={k} onPress={() => setSort(k)} style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: sort === k ? colors.solid : colors.raised, justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: sort === k ? colors.solidText : colors.text }}>{t(k === 'top' ? 'sortPopular' : 'sortLatest')}</T></Press>)}
          </View>
        ) : null}
        {data?.waves.length ? <WaveTiles waves={waves} list={sort === 'top' ? `tag:${name}` : ''} width={width} /> : data ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noWavesYet')}</T> : failed ? <LoadFailed again={load} /> : null}
      </ScrollView>
      <View style={{ position: 'absolute', top: insets.top + 6, ...(rtl ? { right: 12 } : { left: 12 }) }}><GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} /></View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 16, alignItems: 'center' }}>
        <Press onPress={() => (account.token ? startWave(router.push, { caption: '#' + name + ' ', ...(sound ? { sound: String(sound) } : {}) }) : router.push('/account'))} style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 26, height: 50, borderRadius: 25, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="videocam" size={18} color={colors.brandText} /><T weight="bold" size={15} style={{ color: colors.brandText }}>{t('joinHashtag')}</T>
        </Press>
      </View>
      <ToastHost />
    </View>
  );
}
