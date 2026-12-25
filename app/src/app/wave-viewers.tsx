// Who viewed your profile, like TikTok's Profile views: what it means and Turn on; then the people, with a nudge for each,
// and the switch behind the gear.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, View } from 'react-native';
import { Switch } from '../components/Switch';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Avatar, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { Sheet, toast, ToastHost } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, keepAnswer, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';

type Viewer = { id: number; artistId?: number; name: string; username: string; avatar: string; verified?: boolean; owner?: boolean; at: string };
type Views = { people: Viewer[]; off?: boolean; /** Everyone who came in the last 30 days, with a name or not. */ count?: number };
const PATH = '/api/app/w/viewers';
// Nudged since the app opened: once each is enough.
const nudged = new Set<number>();
export default function WaveViewers() {
  const { t, colors, rtl, lang } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const start = rtl ? 'right' as const : 'left' as const;
  const [data, setData] = useState<Views | null>(() => peek<Views>(PATH, account.token) || null);
  const [gear, setGear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, again] = useState(0);
  const put = (d: Views) => { setData(d); keepAnswer(PATH, account.token, d); };
  const load = () => api<Views>(PATH, { token: account.token }).then(setData).catch(() => setData((d) => d || { people: [] }));
  useEffect(() => { load(); }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(load);
  const turn = async (on: boolean) => {
    if (busy) return;
    const was = data; setBusy(true); if (!on) put({ people: [], off: true, count: data?.count });
    try { await api('/api/app/w/settings', { method: 'PATCH', body: { viewer_history: on }, token: account.token }); if (on) put(await api<Views>(PATH, { token: account.token })); }
    catch (problem: any) { if (was) put(was); toast(problem?.message || t('somethingWrong')); }
    finally { setBusy(false); }
  };
  const nudge = (p: Viewer) => {
    if (nudged.has(p.id)) return;
    nudged.add(p.id); again((n) => n + 1);
    api(`/api/app/s/messages/${p.id}`, { method: 'POST', body: { body: '👋' }, token: account.token }).catch((problem: any) => { nudged.delete(p.id); again((n) => n + 1); toast(problem?.message || t('somethingWrong')); });
  };
  const day = (at: string) => { const d = Math.floor((Date.now() - new Date(at).getTime()) / 864e5); return d < 1 ? t('todayPlain') : new Date(at).toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-US', { month: 'short', day: 'numeric' }); };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const n = data?.count || 0; const came = n === 1 ? t('viewedOne') : t('viewedMany', { n: n.toLocaleString('en-US') });
  const line = (icon: any, text: string) => <View key={icon} style={{ flexDirection: dir, gap: 14, alignItems: 'flex-start' }}><Icon name={icon} size={22} color={colors.muted} /><T muted size={15} style={{ flex: 1, lineHeight: 21.5, textAlign: start }}>{text}</T></View>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', height: 44, paddingHorizontal: 12 }}>
        <Press onPress={back} hitSlop={10} accessibilityLabel={t('back')} style={{ width: 44 }}><Icon name="chevron-back" size={28} flip /></Press>
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('profileViews')}</T>
        <View style={{ width: 44, alignItems: rtl ? 'flex-start' : 'flex-end' }}>{data && !data.off ? <Press onPress={() => setGear(true)} hitSlop={10} accessibilityLabel={t('viewerHistory')}><Icon name="settings-outline" size={24} /></Press> : null}</View>
      </View>
      {!data ? <ActivityIndicator color={colors.muted} style={{ marginTop: 120 }} /> : data.off ? (
        <Animated.View key="off" entering={FadeIn.duration(180)} style={{ flex: 1 }}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 32, paddingTop: 26, paddingBottom: 24 }}>
            <Image source={require('../../assets/viewers.png')} style={{ width: 240, height: 152, alignSelf: 'center' }} />
            <T weight="bold" size={20} style={{ textAlign: 'center', marginTop: 26 }}>{t('viewersAsk')}</T>
            <T muted size={15} style={{ textAlign: 'center', marginTop: 8, marginBottom: 24 }}>{came}</T>
            <View style={{ gap: 20 }}>{line('time-outline', t('viewersA'))}{line('lock-closed-outline', t('viewersB'))}{line('shield-checkmark-outline', t('viewersC'))}{line('eye-off-outline', t('viewersD'))}</View>
          </ScrollView>
          <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 12 }}>
            <Press onPress={back} style={{ flex: 1, height: 50, borderRadius: 25, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={16}>{t('notNow')}</T></Press>
            <Press onPress={() => turn(true)} disabled={busy} style={{ flex: 1, height: 50, borderRadius: 25, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color={colors.brandText} /> : <T weight="bold" size={16} style={{ color: colors.brandText }}>{t('turnOn')}</T>}</Press>
          </View>
        </Animated.View>
      ) : (
        <Animated.View key="on" entering={FadeIn.duration(180)} style={{ flex: 1 }}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 30 }}>
            {n ? <T muted size={14} style={{ textAlign: 'center', paddingTop: 4, paddingBottom: 8 }}>{came}</T> : null}
            {data.people.map((p) => {
              const done = nudged.has(p.id);
              return (
                <Press key={p.id} onPress={() => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 13, paddingHorizontal: 16, height: 70 }}>
                  <Avatar name={p.name} uri={p.avatar || undefined} size={52} />
                  <View style={{ flex: 1, gap: 2, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
                    <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={15.5} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={14} owner={p.owner} /> : null}</View>
                    <T muted size={13}>{day(p.at)}</T>
                  </View>
                  <Press onPress={() => nudge(p)} disabled={done} haptic scaleTo={0.93} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 15, borderRadius: 18, backgroundColor: colors.raised, opacity: done ? 0.55 : 1 }}>
                    {done ? <Icon name="checkmark" size={16} /> : <T size={15}>👋</T>}<T weight="bold" size={14}>{t(done ? 'nudged' : 'nudge')}</T>
                  </Press>
                </Press>
              );
            })}
            {data.people.length ? null : <T weight="bold" size={16} style={{ textAlign: 'center', marginTop: 90 }}>{t('noViewersYet')}</T>}
            <T muted size={13.5} style={{ textAlign: 'center', lineHeight: 20, paddingHorizontal: 26, marginTop: 14 }}>{t('viewersNote')}</T>
          </ScrollView>
        </Animated.View>
      )}
      <Sheet open={gear} onClose={() => setGear(false)} title={t('viewersWord')}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingTop: 12 }}>
          <T weight="medium" size={16} style={{ flex: 1, textAlign: start }}>{t('viewerHistory')}</T>
          <Switch value={!data?.off} disabled={busy} onValueChange={(on) => { if (!on) setGear(false); turn(on); }} />
        </View>
        <T muted size={13.5} style={{ lineHeight: 20, marginTop: 8, marginBottom: 26, textAlign: start }}>{t('viewerHistoryHint')}</T>
      </Sheet>
      <ToastHost />
    </View>
  );
}
