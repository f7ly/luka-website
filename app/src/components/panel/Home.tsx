// The panel's first page: how it's going, and everything waiting for someone, each to be done where it stands.
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { LinearTransition, FadeOut } from 'react-native-reanimated';
import Animated from 'react-native-reanimated';
import { ago } from '../../lib/social';
import { by, PANEL, useDo, usePanel } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { Icon, Press, T } from '../ui';
import { toast } from '../WaveSheets';
import { Against, EDGE, Head, Line, n2, None, Pill, Plate, Row, Two, useDir, type Who } from './parts';

export type Todo = { kind: 'ticket' | 'verify' | 'wave' | 'draft'; id: number; who?: Who; text?: string; picture?: string; reason?: string; title?: string; artist?: string; at: string };
export type HomeData = { days: { day: string; listens: number; people: number; visits: number }[]; before: { listens: number; people: number; visits: number }; top: { id: number; title: string; artist: string; art: string; n: number }[]; counts: { tickets: number; verify: number; waves: number; stuck: number }; total: { people: number; songs: number }; todo: Todo[] };
type Metric = 'listens' | 'people' | 'visits';

export function PanelHome({ foot, song, stuck }: { foot: number; song: (id: number) => void; stuck: () => void }) {
  const { t, colors, lang } = useSettings(); const dir = useDir(); const [days, setDays] = useState(30); const [metric, setMetric] = useState<Metric>('listens'); const [at, setAt] = useState<number | null>(null);
  const { data, failed, load } = usePanel<HomeData>(PANEL + '/home?days=' + days); const { run } = useDo(); const [gone, setGone] = useState<string[]>([]);
  if (!data) return <None load={!failed} word={failed ? t('somethingWrong') : undefined} />;
  const points = (data.days || []).map((d) => ({ day: d.day, n: d[metric] })); const sum = points.reduce((a, p) => a + p.n, 0); const read = at === null ? null : points[at];
  const name = (d: string) => { try { return new Date(d + 'T12:00:00').toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long' }); } catch { return d; } };
  // It leaves as it's done; the page is read again behind it.
  const act = async (x: Todo, path: string, method: string, body: unknown, said: string) => { const key = x.kind + x.id; if (!(await run(path, method, body))) return; setGone((g) => [...g, key]); toast(said); load(); };
  const left = data.todo.filter((x) => !gone.includes(x.kind + x.id));
  const card = (x: Todo) => {
    const when = <T muted size={13.5}>{ago(x.at)}</T>;
    if (x.kind === 'ticket') return <><Row who={x.who} title={x.who?.name || ''} under={t('pnTicket') + ' #' + x.id} end={when} />{x.text ? <T size={16} numberOfLines={3} style={{ marginTop: 6 }}>{x.text}</T> : null}<Two><Pill flex label={t('pnReply')} onPress={() => router.push({ pathname: '/panel-ticket', params: { id: String(x.id) } })} /><Pill flex quiet label={t('pnClose')} onPress={() => act(x, by('tickets/' + x.id), 'PUT', { status: 'closed' }, t('pnClosed'))} /></Two></>;
    if (x.kind === 'verify') return <><Row who={x.who} title={x.who?.name || ''} under={t('pnAsk')} end={when} /><Two><Pill flex label={t('pnReview')} onPress={() => router.push({ pathname: '/panel-page', params: { page: 'verify', id: String(x.id) } })} /></Two></>;
    if (x.kind === 'wave') return <><Row who={x.who} title={x.who?.name || ''} under={t('pnReported')} end={when} onPress={() => router.push({ pathname: '/wave', params: { id: String(x.id) } })} />{x.text ? <T size={16} numberOfLines={2} style={{ marginTop: 6 }}>{x.text}</T> : null}<Two><Pill flex label={t('pnOpenIt')} onPress={() => router.push({ pathname: '/wave', params: { id: String(x.id) } })} /><Pill flex quiet label={t('pnKeep')} onPress={() => act(x, by('app/waves/' + x.id), 'PATCH', { status: 'live' }, t('pnDone'))} /><Pill flex quiet label={t('pnRemove')} onPress={() => act(x, by('app/waves/' + x.id), 'PATCH', { status: 'removed' }, t('pnDeleted'))} /></Two></>;
    return <><Row art={x.picture} title={x.title || ''} under={x.artist ? x.artist + ' · ' + t('pnDraft') : t('pnDraft')} end={when} /><Two><Pill flex label={t('pnPublish')} onPress={() => act(x, PANEL + '/songs/' + x.id, 'PATCH', { published: true }, t('pnDone'))} /><Pill flex quiet label={t('pnEdit')} onPress={() => song(x.id)} /></Two></>;
  };
  const words: Record<Metric, any> = { listens: 'pnListens', people: 'pnNew', visits: 'pnVisits' };
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}>
      <View style={{ flexDirection: dir, gap: 22, paddingHorizontal: EDGE, marginTop: 6 }}>
        {(Object.keys(words) as Metric[]).map((m) => <Press key={m} onPress={() => setMetric(m)} scaleTo={0.96} accessibilityRole="tab" accessibilityState={{ selected: m === metric }} style={{ paddingBottom: 7, borderBottomWidth: 2.5, borderColor: m === metric ? colors.text : 'transparent' }}><T weight="semi" size={16} style={{ color: m === metric ? colors.text : colors.muted }}>{t(words[m])}</T></Press>)}
      </View>
      <View style={{ paddingHorizontal: EDGE, marginTop: 18 }}>
        <View style={{ flexDirection: dir, alignItems: 'baseline', gap: 12 }}><T weight="bold" size={50} style={{ lineHeight: 58, letterSpacing: -1.5 }} maxFontSizeMultiplier={1.1}>{n2(read ? read.n : sum)}</T>{read ? null : <Against now={sum} was={data.before?.[metric] || 0} />}</View>
        <T muted size={14.5}>{read ? name(read.day) : t('pnLast', { n: days })}</T>
      </View>
      <Line points={points} onRead={setAt} />
      <View style={{ flexDirection: dir, justifyContent: 'center', gap: 8, marginTop: 4 }}>
        {[7, 30, 90].map((d) => <Press key={d} onPress={() => setDays(d)} scaleTo={0.94} accessibilityState={{ selected: d === days }} style={{ height: 34, paddingHorizontal: 15, borderRadius: 17, justifyContent: 'center', backgroundColor: d === days ? colors.raised : 'transparent' }}><T weight="semi" size={14} style={{ color: d === days ? colors.text : colors.muted }}>{t('pnDays', { n: d })}</T></Press>)}
      </View>
      <View style={{ paddingHorizontal: EDGE }}>
        <Head>{t('pnNeeds')}</Head>
        <View style={{ gap: 12 }}>
          {left.map((x) => <Animated.View key={x.kind + x.id} layout={LinearTransition.duration(220)} exiting={FadeOut.duration(160)}><Plate>{card(x)}</Plate></Animated.View>)}
          {data.counts.stuck ? <Press onPress={stuck} scaleTo={0.985} style={{ flexDirection: dir, alignItems: 'center', gap: 14, minHeight: 58, paddingHorizontal: 16, borderRadius: 22, backgroundColor: colors.raised }}><Icon name="w-song" size={24} /><T weight="semi" size={16} style={{ flex: 1 }}>{t('pnStuck')}</T><T weight="bold" size={16}>{n2(data.counts.stuck)}</T><Icon name="w-next-b" flip size={16} color={colors.muted} /></Press> : null}
          {!left.length && !data.counts.stuck ? <T muted weight="medium" size={16} style={{ paddingVertical: 12 }}>{t('pnClear')}</T> : null}
        </View>
        {data.top.length ? <><Head>{t('pnTop')}</Head>{data.top.slice(0, 10).map((s) => <Row key={s.id} art={s.art} title={s.title} under={s.artist} end={<T weight="semi" size={15.5}>{n2(s.n)}</T>} onPress={() => song(s.id)} />)}</> : null}
      </View>
    </ScrollView>
  );
}
