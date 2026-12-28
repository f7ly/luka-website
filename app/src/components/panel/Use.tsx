// What's behind a number on an account's page: its listens, who it follows, its likes and comments, the reports against it, its tickets.
import { router } from 'expo-router';
import { FlatList, View } from 'react-native';
import { PANEL, usePages } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { ago } from '../../lib/social';
import { AMBER, EDGE, n2, None, Row, type Who } from './parts';

export type Use = 'listens' | 'following' | 'likes' | 'comments' | 'reports' | 'tickets';
type Item = { id: number; kind: 'song' | 'person' | 'artist' | 'wave' | 'comment' | 'report' | 'chat' | 'ticket'; ref: number; at: string; who?: Who; title: string; under: string; art: string; text: string; n?: number; wave?: number; open?: boolean; live?: boolean; reason?: string; handled?: boolean; status?: string };
const REASON: Record<string, any> = { spam: 'reportSpam', abuse: 'reportAbuse', nudity: 'reportNudity', violence: 'reportViolence', rights: 'reportRights', other: 'reportOther', fake: 'reportFake' };

export function PanelUse({ id, use, foot }: { id: number; use: Use; foot: number }) {
  const { t, rtl } = useSettings(); const { rows, failed, again, next } = usePages<Item>(PANEL + '/people/' + id + '/' + use + '?x=1', 'rows');
  const why = (v = '') => v.split(',').map((x) => x.replace(/^auto\W*/, '').trim()).filter(Boolean).map((x) => (REASON[x] ? t(REASON[x]) : x)).join(rtl ? '، ' : ', ');
  const line = (x: Item) => {
    const wave = x.wave && x.live && x.open ? () => router.push({ pathname: '/wave', params: { id: String(x.wave) } }) : undefined; const when = ago(x.at); const shut = x.wave && !x.open ? t('pnNotPublic') : ''; const join = (...l: (string | undefined)[]) => l.filter(Boolean).join(' · ');
    if (x.kind === 'song') return <Row art={x.art} title={x.title} under={join(x.n ? t('pnTimes', { n: n2(x.n) }) : '', when, x.under)} onPress={() => router.push({ pathname: '/panel-song', params: { id: String(x.ref) } })} />;
    if (x.kind === 'person' || x.kind === 'artist') return <Row who={x.who || { name: '—' }} title={x.who?.name || '—'} under={join(x.kind === 'artist' ? t('artistLabel') : '', when)} onPress={() => (x.kind === 'artist' ? router.push({ pathname: '/artist', params: { id: String(x.ref) } }) : router.push({ pathname: '/panel-person', params: { id: String(x.ref) } }))} />;
    if (x.kind === 'comment') return <Row art={x.art} title={x.text || shut || t('pnComment')} under={join(when, x.who?.name)} onPress={wave} />;
    if (x.kind === 'report' || x.kind === 'chat') return <Row art={x.art} title={why(x.reason) || t('pnReported')} under={join(t(x.kind === 'chat' ? 'pnMessage' : 'pnWave'), when, shut || x.text)} dot={x.handled ? undefined : AMBER} onPress={wave} />;
    if (x.kind === 'ticket') return <Row who={{ name: '#' + x.ref }} title={x.text || t('pnTicket')} under={join('#' + x.ref, t(x.status === 'closed' ? 'pnClosed' : 'pnOpened'), when)} onPress={() => router.push({ pathname: '/panel-ticket', params: { id: String(x.ref) } })} />;
    return <Row art={x.art} title={x.who?.name || t('pnWave')} under={join(when, shut || x.text)} onPress={wave} />;
  };
  return <FlatList data={rows || []} keyExtractor={(x) => x.kind + x.ref} onEndReached={next} onEndReachedThreshold={0.8} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }} ListEmptyComponent={<None load={!rows} again={!rows && failed && again} />} renderItem={({ item }) => <View style={{ paddingHorizontal: EDGE }}>{line(item)}</View>} />;
}
