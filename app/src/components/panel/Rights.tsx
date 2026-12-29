// The panel's Rights: what was heard in people's posts, what waits for a look, who disagrees, and whose each recording is.
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import type { WordKey } from '../../lib/i18n';
import { absolute, api } from '../../lib/api';
import { PANEL, useDo, usePages } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { ago } from '../../lib/social';
import { Pills, SearchBox } from '../kit';
import { Icon, Press, T } from '../ui';
import { MenuSheet, Sheet, toast } from '../WaveSheets';
import { AMBER, EDGE, GREEN, None, Pill, Plate, Row, Two, type Who } from './parts';

type Song = { id: number; title: string; artist: string; art: string };
type Match = { id: number; kind: 'wave' | 'story'; item: number; who: Who; art: string; clip: string; song: Song | null; from: number; songAt: number; strength: 'strong' | 'weak' | 'cover'; state: string; at: string; words?: string };
type Owned = Song & { rights: { owner: string; status: 'unconfirmed' | 'confirmed' | 'disputed' } };
type Tab = 'matches' | 'review' | 'disputes' | 'songs';
export const HOW: Record<string, WordKey> = { seen: 'rtSeen', review: 'rtWaiting', linked: 'rtLinked', muted: 'rtMuted', blocked: 'rtBlocked', dismissed: 'rtDismissed' };
const SURE: Record<string, WordKey> = { strong: 'rtSure', weak: 'rtUnsure', cover: 'rtCover' };
const STEP: Record<string, WordKey> = { link: 'rtLinked', mute: 'rtMuted', block: 'rtBlocked', dismiss: 'rtDismissed', dispute: 'rtDispute', 'dispute-accepted': 'rtDisputeYes', 'dispute-refused': 'rtDisputeNo' };
const BY: Record<string, WordKey> = { auto: 'rtAuto', artist: 'artist', maker: 'rtMaker' };
const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

function Clip({ uri, at }: { uri: string; at: number }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.currentTime = at; p.play(); });
  return <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ width: '100%', height: '100%' }} contentFit="contain" nativeControls />;
}
function Steps({ id }: { id: number }) {
  const { t } = useSettings(); const { token } = useDo(); const [rows, setRows] = useState<{ at: string; actor_kind: string; action: string }[] | null>(null); const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); return api<{ steps: { at: string; actor_kind: string; action: string }[] }>(PANEL + '/rights/match/' + id, { token }).then((r) => setRows(r.steps)).catch(() => setFailed(true)); };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows?.length) return <None load={!rows} again={!rows && failed && load} />;
  return <View style={{ paddingHorizontal: EDGE, paddingBottom: 10, gap: 16 }}>{rows.map((s, i) => <View key={i} style={{ gap: 2 }}><T weight="semi" size={16}>{STEP[s.action] ? t(STEP[s.action]) : s.action}</T><T muted size={14}>{[BY[s.actor_kind] ? t(BY[s.actor_kind]) : 'LuKa Studio', ago(s.at)].filter(Boolean).join(' · ')}</T></View>)}</View>;
}

function Matches({ tab, foot, top }: { tab: Tab; foot: number; top: React.ReactElement }) {
  const { t, colors } = useSettings(); const { run, busy } = useDo(); const { rows, failed, again, next } = usePages<Match>(PANEL + '/rights?tab=' + tab, 'rows');
  const [one, setOne] = useState<Match | null>(null); const kept = useRef<Match | null>(null); if (one) kept.current = one; const m = one || kept.current; const [look, setLook] = useState<Match | null>(null); const [steps, setSteps] = useState(0);
  const act = async (x: Match, what: string) => { if (await run(PANEL + '/rights/match/' + x.id, 'POST', { act: what })) { toast(t('pnDone')); again(); } };
  const answer = async (x: Match, accept: boolean) => { if (await run(PANEL + '/rights/dispute/' + x.id, 'POST', { accept })) { toast(t('pnDone')); again(); } };
  const song = (x: Match) => (x.song ? [x.song.title, x.song.artist].filter(Boolean).join(' · ') : '');
  const row = (x: Match) => <Row art={x.art || x.song?.art} title={song(x)} under={[x.who.name, t(tab === 'review' ? SURE[x.strength] : HOW[x.state]), ago(x.at)].filter(Boolean).join(' · ')} dot={x.state === 'review' ? AMBER : x.state === 'dismissed' ? colors.faint : undefined} onPress={() => setOne(x)} end={<Icon name="w-more" size={18} color={colors.muted} />} />;
  return (
    <>
      <FlatList data={rows || []} keyExtractor={(x) => String(x.id)} onEndReached={next} onEndReachedThreshold={0.8} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }} ListHeaderComponent={top}
        ListEmptyComponent={<None load={!rows} again={!rows && failed && again} word={tab === 'matches' ? undefined : t('pnClear')} />}
        renderItem={({ item: x }) => (tab === 'matches' ? <View style={{ paddingHorizontal: EDGE }}>{row(x)}</View> : (
          <View style={{ paddingHorizontal: EDGE, paddingBottom: 12 }}><Plate>{row(x)}{x.words ? <T size={16} style={{ marginTop: 6 }}>{x.words}</T> : null}
            {tab === 'disputes' ? <Two><Pill flex quiet busy={busy} label={t('rtRefuse')} onPress={() => answer(x, false)} /><Pill flex busy={busy} label={t('rtAccept')} onPress={() => answer(x, true)} /></Two>
              : <Two><Pill flex quiet busy={busy} label={t('rtUnlink')} onPress={() => act(x, 'dismiss')} /><Pill flex busy={busy} label={t('rtLink')} onPress={() => act(x, 'policy')} /></Two>}
          </Plate></View>))} />
      {m ? <MenuSheet open={Boolean(one)} onClose={() => setOne(null)} header={<View style={{ paddingHorizontal: EDGE, paddingBottom: 6 }}><Row art={m.song?.art || m.art} title={song(m)} under={`${clock(m.from)} → ${clock(m.songAt)}`} /></View>} items={[
        ...(m.clip ? [{ icon: 'w-play-line' as const, label: t('rtHear'), onPress: () => setLook(m) }] : []),
        { icon: 'w-song', label: t('rtOpenSong'), onPress: () => { if (m.song) router.push(`/track/${m.song.id}`); } },
        { icon: 'w-person', label: t('pnProfile'), onPress: () => router.push({ pathname: '/panel-person', params: { id: String(m.who.id) } }) },
        ...(m.song ? [{ icon: 'w-licence' as const, label: t('rtOwner'), onPress: () => router.push({ pathname: '/song-rights', params: { id: String(m.song!.id), staff: '1' } }) }] : []),
        { icon: 'w-history', label: t('rtSteps'), onPress: () => setSteps(m.id) },
        ...(['linked', 'muted', 'blocked'].includes(m.state) ? [{ icon: 'w-close' as const, label: t('rtUnlink'), onPress: () => { act(m, 'dismiss'); } }] : m.state === 'review' ? [] : [{ icon: 'w-link' as const, label: t('rtLink'), onPress: () => { act(m, 'link'); } }])]} /> : null}
      <Sheet open={Boolean(look)} onClose={() => setLook(null)} title={look ? song(look) : ''}>{look ? <View style={{ height: 460, marginHorizontal: EDGE, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' }}><Clip uri={absolute(look.clip) || ''} at={look.from} /></View> : null}</Sheet>
      <Sheet open={Boolean(steps)} onClose={() => setSteps(0)} title={t('rtSteps')}>{steps ? <Steps id={steps} /> : null}</Sheet>
    </>
  );
}

function Owners({ foot, top }: { foot: number; top: React.ReactElement }) {
  const { t, colors } = useSettings(); const [status, setStatus] = useState(''); const { q, setQ, rows, failed, again, next } = usePages<Owned>(PANEL + '/rights?tab=songs&status=' + status, 'rows');
  const word = { unconfirmed: 'rtUnconfirmed', confirmed: 'rtConfirmed', disputed: 'rtDisputed' } as const;
  return (
    <FlatList data={rows || []} keyExtractor={(x) => String(x.id)} onEndReached={next} onEndReachedThreshold={0.8} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}
      ListHeaderComponent={<View style={{ paddingBottom: 8, gap: 12 }}>{top}<SearchBox value={q} onChange={setQ} placeholder={t('search')} style={{ marginHorizontal: EDGE }} /><Pills small pad={EDGE} value={status} onPick={(k) => setStatus(String(k))} items={[{ key: '', label: t('pnAll') }, { key: 'confirmed', label: t('rtConfirmed') }, { key: 'disputed', label: t('rtDisputed') }]} /></View>}
      ListEmptyComponent={<None load={!rows} again={!rows && failed && again} />}
      renderItem={({ item: x }) => <View style={{ paddingHorizontal: EDGE }}><Row art={x.art} title={x.title} under={[x.rights.owner || x.artist, t(word[x.rights.status])].filter(Boolean).join(' · ')} dot={x.rights.status === 'confirmed' ? GREEN : x.rights.status === 'disputed' ? AMBER : undefined} onPress={() => router.push({ pathname: '/song-rights', params: { id: String(x.id), staff: '1' } })} end={<Icon name="w-next-b" flip size={17} color={colors.muted} />} /></View>} />
  );
}

export function PanelRights({ foot }: { foot: number }) {
  const { t } = useSettings(); const [tab, setTab] = useState<Tab>('matches');
  const top = <Pills pad={EDGE} style={{ paddingTop: 6, paddingBottom: 10 }} value={tab} onPick={(k) => setTab(k as Tab)} items={[{ key: 'matches', label: t('rtMatches') }, { key: 'review', label: t('rtReview') }, { key: 'disputes', label: t('rtDisputes') }, { key: 'songs', label: t('rtOwners') }]} />;
  return <View style={{ flex: 1 }}>{tab === 'songs' ? <Owners foot={foot} top={top} /> : <Matches key={tab} tab={tab} foot={foot} top={top} />}</View>;
}
