// One account in the control panel: who it is, its numbers, and what can be done to it.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MenuRow, PageHead } from '../components/kit';
import { n2, None, Pill, useDir } from '../components/panel/parts';
import type { Someone } from '../components/panel/People';
import { Avatar, Press, T, VerifiedBadge } from '../components/ui';
import { MenuSheet, reportReasons, toast } from '../components/WaveSheets';
import { absolute } from '../lib/api';
import { useAccount } from '../lib/account';
import { PersonInfo, type Info } from '../components/panel/PersonInfo';
import { goBack } from '../lib/goBack';
import { PANEL, sure, useDo, usePanel } from '../lib/panel';
import { useSettings } from '../lib/settings';

type Can = { verify?: 'verify' | 'unverify'; label?: 'label' | 'unlabel'; ban?: 'ban' | 'unban'; delete?: 'delete' };
export default function PanelPerson() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { t, colors } = useSettings(); const dir = useDir(); const insets = useSafeAreaInsets(); const me = useAccount().listener; const { run, busy } = useDo(); const [why, setWhy] = useState(false);
  const all = usePanel<{ people: Someone[] }>(PANEL + '/people', 60); const more = usePanel<{ artistId: number | null; followers: number; waves: number; songs: number; can: Can; info?: Info }>(PANEL + '/people/' + id, 30); const p = all.data?.people.find((x) => x.id === Number(id)); const can = more.data?.can || {};
  const act = async (what: string, body: object = {}) => { const r = await run<{ can?: Can; gone?: boolean }>(PANEL + '/people/' + id, 'POST', { act: what, ...body }); if (!r) return; toast(t(r.gone ? 'pnDeleted' : 'pnDone')); all.load(); if (r.gone) { goBack(); return; } if (more.data && r.can) more.set({ ...more.data, can: r.can }); };
  const page = () => (p?.artistId ? router.push({ pathname: '/artist', params: { id: String(p.artistId) } }) : router.push({ pathname: '/person', params: { id: String(id) } }));
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title="" onBack={() => goBack()} />
      {!p ? <None load={!all.data} again={!all.data && all.failed && all.load} /> : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}>
          <View style={{ alignItems: 'center', gap: 3, paddingHorizontal: 20 }}>
            <Press onPress={page}><Avatar name={p.name} uri={absolute(p.avatar) || undefined} size={104} /></Press>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 7, marginTop: 12 }}><T weight="bold" size={25} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge tone={p.verified} size={19} /> : null}</View>
            {p.username ? <T muted size={16}>{'\u2066@' + p.username + '\u2069'}</T> : null}
            {can.ban === 'unban' ? <T weight="semi" size={15} style={{ marginTop: 6 }}>{t('pnBanned')}</T> : null}
          </View>
          <View style={{ flexDirection: dir, gap: 9, paddingHorizontal: 20, marginTop: 20 }}>
            {can.verify ? <Pill flex busy={busy} quiet={can.verify === 'unverify'} label={t(can.verify === 'verify' ? 'pnVerify' : 'pnUnverify')} onPress={() => act(can.verify!)} /> : null}
            {p.id === me?.id ? null : <Pill flex quiet label={t('pnMessage')} onPress={() => router.push({ pathname: '/chat', params: { id: String(p.id) } })} />}
            <Pill flex quiet label={t('pnProfile')} onPress={page} />
          </View>
          <View style={{ flexDirection: dir, marginVertical: 24 }}>{([[more.data?.followers, 'pnFollowers'], [more.data?.waves, 'pnWaves'], ...(p.artistId ? [[more.data?.songs, 'pnSongsN']] : [])] as [number | undefined, any][]).map(([n, w]) => <View key={w} style={{ flex: 1, alignItems: 'center' }}><T weight="bold" size={23}>{n === undefined ? '—' : n2(n)}</T><T muted size={14.5}>{t(w)}</T></View>)}</View>
          {can.label ? <MenuRow icon="w-song" label={t('pnLabel')} on={can.label === 'unlabel'} onSwitch={() => act(can.label!)} /> : null}
          {p.artistId ? <MenuRow icon="w-mic" label={t('pnSongs')} onPress={() => router.push({ pathname: '/panel-page', params: { page: 'songs', id: String(p.artistId), name: p.name } })} /> : null}
          {more.data?.waves ? <MenuRow icon="w-clip" label={t('pnWaves')} onPress={() => router.push({ pathname: '/panel-page', params: { page: 'waves', id: String(p.id), name: p.name } })} /> : null}
          {can.ban ? <MenuRow icon="w-block" label={t(can.ban === 'ban' ? 'pnBan' : 'pnUnban')} danger={can.ban === 'ban'} onPress={() => (can.ban === 'ban' ? setWhy(true) : act('unban'))} /> : null}
          {can.delete ? <MenuRow icon="w-bin" label={t('pnGone')} danger onPress={() => sure(t('pnGoneSure', { name: p.name }), t('pnDelete'), t('cancel'), () => act('delete', { sure: true }))} /> : null}
          {more.data?.info ? <PersonInfo x={more.data.info} onUse={(use) => router.push({ pathname: '/panel-page', params: { page: 'use', id: String(p.id), use } })} /> : null}
        </ScrollView>)}
      <MenuSheet open={why} onClose={() => setWhy(false)} title={t('pnBanWhy')} items={reportReasons(t, (reason) => act('ban', { reason }))} />
    </View>
  );
}
