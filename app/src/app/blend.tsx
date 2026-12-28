// A mix for two: ask, wait for a yes, then one list from what you both play, how close your listening is, and the
// artists you share.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { goBack } from '../lib/goBack';
import { Count } from '../components/Count';
import { Page } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { MenuSheet, RowScroll, toast } from '../components/WaveSheets';
import { Avatar, GlassIcon, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { myPicture } from '../lib/myProfile';
import { api, peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { arrive, part, settle } from '../lib/motion';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';

type Data = { person: { id: number; name: string; avatar: string }; state: 'none' | 'asked' | 'asks' | 'on'; match?: number; tracks?: { id: number; by: 'both' | 'me' | 'them' }[]; artists?: number[] };

export default function BlendPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors } = useSettings();
  const account = useAccount(); const catalog = useCatalog(); const player = usePlayer(); const row = useRow(); const menu = useTrackMenu();
  const path = `/api/app/x/blend/${Number(id)}`;
  const [data, setData] = useState<Data | null>(peek<Data>(path, account.token) || null);
  const [busy, setBusy] = useState(false); const [leaving, setLeaving] = useState(false); const [failed, setFailed] = useState('');
  const load = () => api<Data>(path, { token: account.token }).then(setData).catch((e: any) => setFailed(e?.message || t('somethingWrong')));
  useFresh(load, { every: 60 });
  useEffect(() => { if (!account.token) { router.replace('/account'); return; } load(); }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const say = async () => { setBusy(true); try { await api(path, { method: 'POST', token: account.token }); await load(); } catch (e: any) { toast(e?.message || t('somethingWrong')); } setBusy(false); };
  const leave = () => api(path, { method: 'DELETE', token: account.token }).then(() => goBack()).catch(() => toast(t('somethingWrong')));
  const on = data?.state === 'on';
  // The two faces come together once it's on.
  const near = useSharedValue(on ? 1 : 0);
  useEffect(() => { near.value = withSpring(on ? 1 : 0, settle); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const left = useAnimatedStyle(() => ({ transform: [{ translateX: near.value * 16 }] })); const right = useAnimatedStyle(() => ({ transform: [{ translateX: near.value * -16 }] }));
  const songs = (data?.tracks || []).map((x) => ({ by: x.by, track: catalog.byId(x.id) })).filter((x): x is { by: 'both' | 'me' | 'them'; track: Track } => Boolean(x.track));
  const list = songs.map((x) => x.track);
  const shared = (data?.artists || []).map((a) => catalog.artists.find((y) => y.id === a)).filter(Boolean) as any[];
  const me = account.listener;
  const big = (label: string, go: () => void, quiet = false) => <Press onPress={go} disabled={busy} style={{ alignSelf: 'stretch', height: 50, borderRadius: 25, backgroundColor: quiet ? colors.raised : colors.accent, alignItems: 'center', justifyContent: 'center' }}>{busy && !quiet ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={16} style={{ color: quiet ? colors.text : colors.accentText }}>{label}</T>}</Press>;
  return (
    <Page inTabs={false}>
      <View style={[row, { paddingHorizontal: 12, justifyContent: 'space-between' }]}><GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} />{on ? <GlassIcon icon="ellipsis-horizontal" onPress={() => setLeaving(true)} label={t('moreOptions')} /> : null}</View>
      {!data ? failed ? <T muted style={{ textAlign: 'center', marginTop: 60 }}>{failed}</T> : <ActivityIndicator color={colors.muted} style={{ marginTop: 60 }} /> : (
        <View style={{ gap: 18 }}>
          <View style={{ alignItems: 'center', gap: 14, paddingHorizontal: 24, marginTop: 10 }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Animated.View style={left}><Avatar name={me?.name || ''} uri={myPicture(me)} size={96} /></Animated.View>
              <Animated.View style={[{ borderRadius: 52, borderWidth: 4, borderColor: colors.bg }, right]}><Avatar name={data.person.name} uri={data.person.avatar || undefined} size={96} /></Animated.View>
            </View>
            <T weight="bold" size={26} style={{ textAlign: 'center' }}>{t('blendWith', { name: data.person.name })}</T>
            {on ? <View style={[row, { alignItems: 'baseline', gap: 6 }]}><Count value={data.match || 0} weight="bold" size={44} style={{ lineHeight: 54 }} /><T weight="bold" size={20}>%</T><T muted size={15}>{t('tasteMatch')}</T></View>
              : <T muted size={15} style={{ textAlign: 'center' }}>{t(data.state === 'asked' ? 'blendWaiting' : data.state === 'asks' ? 'blendAsks' : 'blendHint', { name: data.person.name })}</T>}
            {data.state === 'none' ? big(t('blendAsk'), say) : data.state === 'asks' ? big(t('blendAccept'), say) : on && list.length ? big(t('play'), () => player.playList(list)) : null}
            {data.state === 'asks' ? big(t('noThanks'), leave, true) : data.state === 'asked' ? big(t('blendCancel'), leave, true) : null}
          </View>
          {shared.length ? (
            <Animated.View entering={part(1)} style={{ gap: 10 }}>
              <T weight="bold" size={18} style={{ paddingHorizontal: 16 }}>{t('artistsYouShare')}</T>
              <RowScroll contentContainerStyle={{ paddingHorizontal: 16, gap: 14 }}>{shared.map((a) => <Press key={a.id} onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} style={{ width: 76, alignItems: 'center', gap: 6 }}><Avatar name={a.name} uri={a.avatar || a.cover} size={70} /><T size={12} numberOfLines={1}>{a.name}</T></Press>)}</RowScroll>
            </Animated.View>
          ) : null}
          {on && !list.length ? <T muted style={{ textAlign: 'center', paddingHorizontal: 40 }}>{t('blendEmpty')}</T> : null}
          <View>
            {songs.map((x, i) => (
              <Animated.View key={x.track.id} entering={arrive(i)}>
                <View style={[row, { alignItems: 'center' }]}>
                  <View style={{ flex: 1 }}><TrackRow track={x.track} list={list} onMenu={menu.open} /></View>
                  <View style={{ flexDirection: 'row', paddingHorizontal: 12, width: 52, justifyContent: 'center' }}>
                    {x.by !== 'them' ? <Avatar name={me?.name || ''} uri={myPicture(me)} size={20} /> : null}
                    {x.by !== 'me' ? <View style={{ marginLeft: x.by === 'both' ? -6 : 0 }}><Avatar name={data.person.name} uri={data.person.avatar || undefined} size={20} /></View> : null}
                  </View>
                </View>
              </Animated.View>
            ))}
          </View>
        </View>
      )}
      <MenuSheet open={leaving} onClose={() => setLeaving(false)} title={t('blendLeaveHint')} items={[{ icon: 'exit-outline', label: t('blendLeave'), danger: true, onPress: leave }]} />
    </Page>
  );
}
