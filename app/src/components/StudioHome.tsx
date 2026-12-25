// LuKa Studio's first page: who you are, the month in four numbers, what's waiting for you, how the newest
// song is doing against your others, the newest comments and your top listeners.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { Studio, StudioTrack } from '../app/studio';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useSongJobs } from '../lib/songUpload';
import { useFresh } from '../lib/fresh';
import { SongProgress } from './SongProgress';
import { Change } from './StudioChart';
import { StudioComments } from './StudioComments';
import { needs, soundOf } from './StudioContent';
import { FirstWeek, metricName, useReport, type Metric, type SongNumbersData } from './StudioNumbers';
import { TopListeners } from './TopListeners';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export type Todo = { comments: number; questions: number };
export function StudioHome({ data, tracks, todo, go, toMetric, toNeeds, add }: { data: Studio; tracks: StudioTrack[] | null; todo: Todo; go: (tab: 'content' | 'community' | 'tools' | 'customize', part?: string) => void; toMetric: (m: Metric) => void; toNeeds: () => void; add: () => void }) {
  const { t, colors, rtl } = useSettings(); const { token } = useAccount(); const jobs = useSongJobs();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const { data: month } = useReport(28); const a = data.artist;
  const list = tracks || []; const going = Object.values(jobs);
  const missing = list.filter((x) => needs(x) && x.fileState !== 'processing' && !jobs[x.id]).length;
  const ready = list.filter((x) => soundOf(x) && !x.published && !x.fromYoutube).length;
  const jobsToDo: [any, string, () => void][] = [
    ...(todo.comments ? [['chatbubble-outline', t('todoComments', { n: todo.comments }), () => go('community', 'comments')] as [any, string, () => void]] : []),
    ...(todo.questions ? [['help-circle-outline', t('todoQuestions', { n: todo.questions }), () => go('tools')] as [any, string, () => void]] : []),
    ...(missing ? [['alert-circle-outline', t('todoMissing', { n: missing }), toNeeds] as [any, string, () => void]] : []),
    ...(ready ? [['eye-off-outline', t('todoHidden', { n: ready }), () => go('content', 'hidden')] as [any, string, () => void]] : []),
    ...(!a.bio || !a.cover ? [['brush-outline', t(!a.cover ? 'todoCover' : 'todoBio'), () => go('customize')] as [any, string, () => void]] : []),
  ];
  const newest = [...list].filter((x) => x.published && soundOf(x)).sort((x, y) => (y.released || '').localeCompare(x.released || ''))[0];
  const at = newest ? `/api/app/x/studio/song/${newest.id}?days=28` : ''; const [song, setSong] = useState<SongNumbersData | null>(() => (at ? peek<SongNumbersData>(at, token) || null : null));
  useEffect(() => { if (at) api<SongNumbersData>(at, { token }).then(setSong).catch(() => {}); }, [at, token]);
  useFresh(() => { if (at) api<SongNumbersData>(at, { token }).then(setSong).catch(() => {}); }, { every: 30 });
  const card = { borderRadius: 18, backgroundColor: colors.raised };
  return (
    <View style={{ gap: 26 }}>
      <Press onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} scaleTo={0.985} style={{ flexDirection: dir, alignItems: 'center', gap: 16 }}>
        <Avatar name={a.name} uri={a.avatar || undefined} size={84} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}><T weight="bold" size={17} numberOfLines={1} style={{ flexShrink: 1 }}>{a.name}</T>{a.verified || a.owner ? <VerifiedBadge page={a} tone={a.verified} size={15} owner={a.owner} /> : null}</View>
          <T weight="bold" size={34} style={[side, { lineHeight: 44 }]}>{data.stats.followers.toLocaleString('en-US')}</T>
          <T muted size={14} style={side}>{t('studioTotalFollowers')}</T>
        </View>
      </Press>

      {going.length ? <View style={{ gap: 10 }}>{going.map((j) => <Press key={j.id} onPress={() => router.push({ pathname: '/studio-track', params: { id: String(j.id) } })} scaleTo={0.985} style={[card, { padding: 14, gap: 8 }]}><T weight="bold" size={15} numberOfLines={1} style={side}>{j.title}</T><SongProgress job={j} small /></Press>)}</View> : null}

      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'baseline' }}><T weight="bold" size={20}>{t('studioAnalytics')}</T><T muted size={13}>{t('studioLast28Short')}</T></View>
        <View style={[card, { flexDirection: dir, flexWrap: 'wrap', paddingVertical: 6 }]}>
          {(Object.keys(metricName) as Metric[]).map((m) => (
            <Press key={m} onPress={() => toMetric(m)} scaleTo={0.97} style={{ width: '50%', paddingHorizontal: 16, paddingVertical: 12, gap: 2 }}>
              <T muted size={13} style={side}>{t(metricName[m])}</T>
              <View style={{ flexDirection: dir, alignItems: 'baseline', gap: 8 }}><T weight="bold" size={24}>{month ? month.now[m].toLocaleString('en-US') : '—'}</T>{month ? <Change now={month.now[m]} was={month.was[m]} size={12} /> : null}</View>
            </Press>
          ))}
        </View>
      </View>

      {jobsToDo.length ? (
        <View style={{ gap: 6 }}>
          <T weight="bold" size={20} style={side}>{t('waitingForYou')}</T>
          {jobsToDo.map(([icon, said, open]) => (
            <Press key={icon} onPress={open} scaleTo={0.985} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 11 }}>
              <Icon name={icon} size={22} /><T size={15} style={[{ flex: 1 }, side]}>{said}</T><Icon name="chevron-forward" size={17} color={colors.muted} flip />
            </Press>
          ))}
        </View>
      ) : null}

      {newest ? (
        <View style={{ gap: 12 }}>
          <T weight="bold" size={20} style={side}>{t('newestSong')}</T>
          <Press onPress={() => router.push({ pathname: '/studio-track', params: { id: String(newest.id) } })} scaleTo={0.985} style={[card, { padding: 14, gap: 14 }]}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
              <Image source={{ uri: newest.artwork }} style={{ width: 68, height: 68, borderRadius: 9, backgroundColor: colors.bg }} contentFit="cover" />
              <View style={{ flex: 1, gap: 4 }}><T weight="bold" size={16} numberOfLines={2} style={side}>{newest.title}</T><T muted size={13} style={side}>{t('playsN', { n: (song?.plays ?? newest.listens).toLocaleString('en-US') } as any)} · {t('likesN', { n: newest.likes })}</T></View>
            </View>
            {song ? <FirstWeek d={song} /> : null}
          </Press>
        </View>
      ) : tracks ? (
        <View style={[card, { padding: 22, gap: 12, alignItems: 'center' }]}><T weight="bold" size={17} style={{ textAlign: 'center' }}>{t('noSongsYet')}</T><Press onPress={add} style={{ height: 44, paddingHorizontal: 24, borderRadius: 22, backgroundColor: colors.solid, justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: colors.solidText }}>{t('studioAdd')}</T></Press></View>
      ) : null}

      <StudioComments few={3} onAll={() => go('community', 'comments')} />
      <TopListeners />
    </View>
  );
}
