// The panel's Waves: everyone's, found as you write; one is hidden, shown or deleted from its sheet, or several at once.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { absolute } from '../../lib/api';
import { PANEL, sure, useDo, usePages } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { ago } from '../../lib/social';
import { Pills, SearchBox } from '../kit';
import { Icon } from '../ui';
import { MenuSheet, Sheet, toast } from '../WaveSheets';
import { AMBER, EDGE, n2, None, PickBar, Row, type Who } from './parts';

type Wave = { id: number; who: Who; photo: boolean; art: string; file: string; text: string; state: 'on' | 'off' | 'review'; views: number; likes: number; comments: number; reports: number; at: string };
type State = '' | 'on' | 'off' | 'review';

function Clip({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.play(); });
  return <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ width: '100%', height: '100%' }} contentFit="contain" nativeControls />;
}

export function PanelWaves({ foot, account }: { foot: number; /** One person's alone. */ account?: number }) {
  const { t, colors } = useSettings(); const { run, busy } = useDo(); const [state, setState] = useState<State>(''); const { q, setQ, rows, failed, again, next, picked, flip, clear } = usePages<Wave>(PANEL + '/waves?state=' + state + (account ? '&account=' + account : ''), 'waves');
  const [one, setOne] = useState<Wave | null>(null); const kept = useRef<Wave | null>(null); if (one) kept.current = one; const w = one || kept.current; const [look, setLook] = useState<Wave | null>(null);
  const act = async (ids: number[], what: 'hide' | 'show' | 'delete') => { if (await run(PANEL + '/waves', 'POST', { ids, act: what, ...(what === 'delete' ? { sure: true } : {}) })) { toast(t(what === 'delete' ? 'pnDeleted' : 'pnDone')); clear(); again(); } };
  const drop = (ids: number[]) => sure(ids.length > 1 ? t('pnDelWaves', { n: ids.length }) : t('pnDelWave'), t('pnDelete'), t('cancel'), () => { act(ids, 'delete'); });
  return (
    <View style={{ flex: 1 }}>
      <FlatList data={rows || []} extraData={picked} keyExtractor={(x) => String(x.id)} onEndReached={next} onEndReachedThreshold={0.8} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}
        ListHeaderComponent={<View style={{ paddingTop: 6, paddingBottom: 8, gap: 12 }}><SearchBox value={q} onChange={setQ} placeholder={t('search')} style={{ marginHorizontal: EDGE }} /><Pills small pad={EDGE} value={state} onPick={(k) => setState(k as State)} items={[{ key: '', label: t('pnAll') }, { key: 'on', label: t('pnOn') }, { key: 'off', label: t('pnHidden') }, { key: 'review', label: t('pnHeld') }]} /></View>}
        ListEmptyComponent={<None load={!rows} again={!rows && failed && again} />}
        renderItem={({ item: x }) => { const on = picked.includes(x.id); return <View style={{ paddingHorizontal: EDGE }}><Row art={x.art} title={x.who.name} under={[x.reports ? t('pnReports1') : '', ago(x.at), x.text].filter(Boolean).join(' · ')} dot={x.state === 'review' || x.reports ? AMBER : x.state === 'off' ? colors.faint : undefined} onHold={() => flip(x.id)} onPress={() => (picked.length ? flip(x.id) : setOne(x))} end={<Icon name={!picked.length ? 'w-more' : on ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={on ? colors.text : colors.muted} />} /></View>; }} />
      {picked.length ? <PickBar n={picked.length} bottom={foot - 22} busy={busy} onClear={clear} acts={[{ icon: 'w-eye', label: t('pnShow'), go: () => act(picked, 'show') }, { icon: 'w-eye-off', label: t('pnHide'), go: () => act(picked, 'hide') }, { icon: 'w-bin', label: t('pnDelete'), red: true, go: () => drop(picked) }]} /> : null}
      {w ? <MenuSheet open={Boolean(one)} onClose={() => setOne(null)} header={<View style={{ paddingHorizontal: EDGE, paddingBottom: 6 }}><Row art={w.art} title={w.who.name} under={`${n2(w.views)} ${t('viewsWord')} · ${n2(w.likes)} ${t('likesWord')} · ${n2(w.comments)} ${t('commentsWord')}`} /></View>} items={[
        { icon: 'w-play-line', label: t('pnOpenIt'), onPress: () => (w.state === 'on' ? router.push({ pathname: '/wave', params: { id: String(w.id) } }) : setLook(w)) },
        ...(account ? [] : [{ icon: 'w-person' as const, label: t('pnProfile'), onPress: () => router.push({ pathname: '/panel-person', params: { id: String(w.who.id) } }) }]),
        w.state === 'on' ? { icon: 'w-eye-off', label: t('pnHide'), onPress: () => { act([w.id], 'hide'); } } : { icon: 'w-eye', label: t('pnShow'), onPress: () => { act([w.id], 'show'); } },
        { icon: 'w-bin', label: t('pnDelete'), danger: true, onPress: () => drop([w.id]) }]} /> : null}
      <Sheet open={Boolean(look)} onClose={() => setLook(null)} title={look?.who.name || ''}>{look ? <View style={{ height: 480, marginHorizontal: EDGE, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' }}>{look.photo ? <Image source={{ uri: absolute(look.file || look.art) }} style={{ width: '100%', height: '100%' }} contentFit="contain" /> : <Clip uri={absolute(look.file) || ''} />}</View> : null}</Sheet>
    </View>
  );
}
