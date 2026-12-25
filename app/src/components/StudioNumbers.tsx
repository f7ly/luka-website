// LuKa Studio › Analytics: any range against the one before it, a chart to slide a finger on, who's new and
// who came back, the songs that moved, and the cities. And a song's own numbers on its page.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';
import { Change, StudioChart } from './StudioChart';
import { RowScroll } from './WaveSheets';
import { Press, T } from './ui';

export type Metric = 'plays' | 'listeners' | 'followers' | 'likes';
type Sum = Record<Metric | 'comments' | 'saves', number>;
export type Report = { range: number; days: ({ day: string } & Record<Metric, number>)[]; now: Sum; was: Sum; fresh: number; songs: { id: number; plays: number; was: number }[]; cities: { city: string; country: string; plays: number }[] };
type Song = { id: number; title: string; artwork: string };
export const RANGES = [7, 28, 90, 365];
export const metricName: Record<Metric, any> = { plays: 'plays', listeners: 'listenersWord', followers: 'newFollowers', likes: 'studioLikes' };

export function useReport(days: number) {
  const { token } = useAccount(); const at = `/api/app/x/studio/report?days=${days}`;
  const [data, setData] = useState<Report | null>(() => peek<Report>(at, token) || null); const [bad, setBad] = useState(false);
  useEffect(() => {
    let on = true; setBad(false); setData((d) => peek<Report>(at, token) || d);
    api<Report>(at, { token }).then((r) => { if (on) setData(r); }).catch(() => { if (on) setBad(true); });
    return () => { on = false; };
  }, [at, token]);
  return { data, bad };
}
export function Chips<K extends string | number>({ items, value, onPick }: { items: [K, string][]; value: K; onPick: (k: any) => void }) {
  const { colors, rtl } = useSettings();
  return (
    <RowScroll contentContainerStyle={{ gap: 8, flexDirection: rtl ? 'row-reverse' : 'row', flexGrow: 1 }}>
      {items.map(([k, label]) => (
        <Press key={String(k)} onPress={() => onPick(k)} scaleTo={0.95} accessibilityState={{ selected: k === value }} style={{ paddingHorizontal: 15, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: k === value ? colors.solid : colors.raised }}>
          <T weight="bold" size={13} style={{ color: k === value ? colors.solidText : colors.text }}>{label}</T>
        </Press>
      ))}
    </RowScroll>
  );
}

export function StudioNumbers({ songs, metric, onMetric }: { songs: Song[]; metric: Metric; onMetric: (m: Metric) => void }) {
  const { t, colors, rtl } = useSettings();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const [days, setDays] = useState(28);
  const { data, bad } = useReport(days);
  const ranges: [number, string][] = RANGES.map((d) => [d, d === 365 ? t('lastYear') : t('lastDays', { d })]);
  if (!data) return <View style={{ gap: 14 }}><Chips items={ranges} value={days} onPick={setDays} />{bad ? <T muted size={14} style={{ textAlign: 'center', marginTop: 20 }}>{t('tryAgain')}</T> : <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} />}</View>;
  const stale = data.range !== days;
  const all = data.now.listeners; const fresh = Math.min(all, data.fresh); const back = all - fresh;
  const top = Math.max(1, ...data.cities.map((c) => c.plays)); const most = Math.max(1, ...data.songs.map((s) => s.plays));
  const head = (label: string, hint?: string) => <View style={{ gap: 2, marginTop: 10 }}><T weight="bold" size={18} style={side}>{label}</T>{hint ? <T muted size={13} style={side}>{hint}</T> : null}</View>;
  return (
    <View style={{ gap: 16, opacity: stale ? 0.5 : 1 }}>
      <Chips items={ranges} value={days} onPick={setDays} />
      {/* The four numbers; the one picked is drawn under them. */}
      <View style={{ borderRadius: 18, backgroundColor: colors.raised, overflow: 'hidden' }}>
        <View style={{ flexDirection: dir }}>
          {(Object.keys(metricName) as Metric[]).map((m) => (
            <Press key={m} onPress={() => onMetric(m)} scaleTo={0.97} accessibilityState={{ selected: m === metric }} style={{ flex: 1, paddingVertical: 14, alignItems: 'center', gap: 3, borderBottomWidth: 2, borderBottomColor: m === metric ? colors.text : 'transparent' }}>
              <T muted={m !== metric} size={12} numberOfLines={1}>{t(metricName[m])}</T>
              <T weight="bold" size={20}>{data.now[m].toLocaleString('en-US')}</T>
              <Change now={data.now[m]} was={data.was[m]} size={11} />
            </Press>
          ))}
        </View>
        <View style={{ padding: 14 }}><StudioChart key={metric + days} points={data.days.map((d) => ({ day: d.day, n: d[metric] }))} unit={t(metricName[metric])} /></View>
      </View>
      <View style={{ flexDirection: dir, gap: 10 }}>
        {([['comments', 'comments'], ['saves', 'addedToPlaylists']] as const).map(([k, label]) => (
          <View key={k} style={{ flex: 1, padding: 14, borderRadius: 16, backgroundColor: colors.raised, gap: 4 }}>
            <T muted size={13} style={side} numberOfLines={1}>{t(label)}</T>
            <View style={{ flexDirection: dir, alignItems: 'baseline', gap: 8 }}><T weight="bold" size={20}>{data.now[k]}</T><Change now={data.now[k]} was={data.was[k]} size={12} /></View>
          </View>
        ))}
      </View>

      {all ? (
        <>
          {head(t('newAndBack'), t('newAndBackHint'))}
          <View style={{ borderRadius: 16, backgroundColor: colors.raised, padding: 16, gap: 12 }}>
            <View style={{ height: 12, borderRadius: 6, overflow: 'hidden', flexDirection: dir, gap: 2 }}>
              {fresh ? <View style={{ flex: fresh, backgroundColor: colors.solid }} /> : null}{back ? <View style={{ flex: back, backgroundColor: colors.muted }} /> : null}
            </View>
            {([[fresh, 'newOnes', colors.text], [back, 'cameBack', colors.muted]] as const).map(([n, label, color]) => (
              <View key={label} style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} /><T size={14} style={[{ flex: 1 }, side]}>{t(label)}</T>
                <T weight="bold" size={14}>{n}</T><T muted size={13} style={{ width: 42, textAlign: 'center' }}>{Math.round((100 * n) / all)}%</T>
              </View>
            ))}
          </View>
        </>
      ) : null}

      {data.songs.length ? head(t('songsThatMoved')) : null}
      {data.songs.map((s, i) => {
        const x = songs.find((q) => q.id === s.id); if (!x) return null;
        return (
          <Press key={s.id} onPress={() => router.push({ pathname: '/studio-track', params: { id: String(s.id) } })} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
            <T muted size={14} style={{ width: 18, textAlign: 'center' }}>{i + 1}</T>
            <Image source={{ uri: x.artwork }} style={{ width: 46, height: 46, borderRadius: 7, backgroundColor: colors.raised }} contentFit="cover" />
            <View style={{ flex: 1, gap: 6 }}>
              <T size={14} weight="medium" numberOfLines={1} style={side}>{x.title}</T>
              <View style={{ height: 4, flexDirection: dir }}><View style={{ width: `${Math.max(3, (100 * s.plays) / most)}%`, borderRadius: 2, backgroundColor: colors.solid }} /></View>
            </View>
            <View style={{ alignItems: 'center', minWidth: 48, gap: 1 }}><T weight="bold" size={14}>{s.plays.toLocaleString('en-US')}</T><Change now={s.plays} was={s.was} size={11} /></View>
          </Press>
        );
      })}

      {data.cities.length ? head(t('cities')) : null}
      {data.cities.map((c) => (
        <View key={c.city + c.country} style={{ gap: 5 }}>
          <View style={{ flexDirection: dir, justifyContent: 'space-between' }}><T size={14}>{c.city || '—'}</T><T weight="bold" size={14}>{c.plays.toLocaleString('en-US')}</T></View>
          <View style={{ height: 5, borderRadius: 3, backgroundColor: colors.raised, flexDirection: dir, overflow: 'hidden' }}><View style={{ width: `${(100 * c.plays) / top}%`, backgroundColor: colors.solid, borderRadius: 3 }} /></View>
        </View>
      ))}
    </View>
  );
}

export type SongNumbersData = { days: { day: string; plays: number }[]; plays: number; listeners: number; again: number; likes: number; comments: number; saves: number; reposts: number; waves: number; week: number; typical: number | null; rank: number; of: number };
/** How a song's first week went against the artist's other songs ("3 of 24"). */
export function FirstWeek({ d }: { d: SongNumbersData }) {
  const { t, rtl } = useSettings(); if (!d.plays || d.of < 2) return null;
  const typical = Number(d.typical) || 0;
  return (
    <View style={{ gap: 3 }}>
      <T weight="bold" size={15} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('firstWeekRank', { n: d.rank, of: d.of })}</T>
      <T muted size={13} style={{ textAlign: rtl ? 'right' : 'left' }}>{t(d.week > typical ? 'firstWeekAbove' : d.week < typical ? 'firstWeekBelow' : 'firstWeekSame', { n: d.week, usual: typical })}</T>
    </View>
  );
}
export function SongNumbers({ id }: { id: number }) {
  const { t, colors, rtl } = useSettings(); const { token } = useAccount();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const at = `/api/app/x/studio/song/${id}?days=28`;
  const [d, setD] = useState<SongNumbersData | null>(() => peek<SongNumbersData>(at, token) || null);
  useEffect(() => { api<SongNumbersData>(at, { token }).then(setD).catch(() => {}); }, [at, token]);
  useFresh(() => { api<SongNumbersData>(at, { token }).then(setD).catch(() => {}); }, { every: 30 });
  if (!d) return null;
  const cells: [any, number][] = [['plays', d.plays], ['listenersWord', d.listeners], ['cameBack', d.again], ['studioLikes', d.likes], ['comments', d.comments], ['addedToPlaylists', d.saves], ['repostsWord', d.reposts], ['onWaves', d.waves]];
  return (
    <View style={{ borderRadius: 16, backgroundColor: colors.raised, padding: 16, gap: 16 }}>
      <FirstWeek d={d} />
      <StudioChart points={d.days.map((x) => ({ day: x.day, n: x.plays }))} unit={t('plays')} />
      <View style={{ flexDirection: dir, flexWrap: 'wrap', rowGap: 14 }}>
        {cells.map(([k, n]) => <View key={k} style={{ width: '25%', alignItems: 'center', gap: 2 }}><T weight="bold" size={17}>{n.toLocaleString('en-US')}</T><T muted size={11} numberOfLines={1}>{t(k)}</T></View>)}
      </View>
    </View>
  );
}
