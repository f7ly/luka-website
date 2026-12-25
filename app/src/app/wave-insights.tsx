// Analytics, like TikTok's. With ?id= one wave: views, watch time, how many saw it through, where people
// stop, and who watched. Without: all your waves over 7, 28 or 60 days against the days before.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bars, dayWord, fillDays, spent } from '../components/Bars';
import { Avatar, GlassIcon, Icon, Press, T } from '../components/ui';
import { WaveTiles } from '../components/WaveGrid';
import { whenLabel } from '../components/WhenPicker';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';
import { short, type Wave } from '../lib/waves';
import { ink } from '../lib/themes';

type Day = { day: string; views: number };
type One = { wave: Wave; views: number; reached: number; seconds: number; finished: number; followers: number; signed: number; days: Day[]; hold: number[]; viewers: { id: number; artistId?: number; name: string; avatar: string }[] };
type All = { range: number; views: number; viewsBefore: number; reached: number; likes: number; likesBefore: number; comments: number; commentsBefore: number; followers: number; days: Day[]; hours: { hour: number; views: number }[]; top: Wave[] };

export default function WaveInsights() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t, colors, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 8, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{id ? t('insightsWord') : t('wavesInsights')}</T>
        <View style={{ width: 44 }} />
      </View>
      {id ? <OneWave id={Number(id)} /> : <Overview />}
    </View>
  );
}

function Card({ title, hint, children }: { title?: string; hint?: string; children: React.ReactNode }) {
  const { colors } = useSettings();
  return (
    <View style={{ marginHorizontal: 14, borderRadius: 14, backgroundColor: colors.surface, padding: 16, gap: 10 }}>
      {title ? <View style={{ gap: 3 }}><T weight="bold" size={16}>{title}</T>{hint ? <T muted size={12}>{hint}</T> : null}</View> : null}
      {children}
    </View>
  );
}
function Figure({ label, value, before, now }: { label: string; value: string; before?: number; now?: number }) {
  const { colors } = useSettings();
  const change = before ? Math.round((((now || 0) - before) / before) * 100) : null;
  return (
    <View style={{ flexGrow: 1, flexBasis: '46%', borderRadius: 12, backgroundColor: colors.surface, padding: 14, gap: 4 }}>
      <T muted size={13} numberOfLines={1}>{label}</T>
      <T weight="bold" size={22} numberOfLines={1}>{value}</T>
      {change !== null ? <T weight="bold" size={12} style={{ color: ink(colors, change >= 0 ? '#20d56b' : '#ff6b6b') }}>{change >= 0 ? '+' : ''}{change}%</T> : null}
    </View>
  );
}

function OneWave({ id }: { id: number }) {
  const { t, colors, rtl, lang } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const path = `/api/app/w/waves/${id}/insights`;
  const [d, setD] = useState<One | null>(peek<One>(path, account.token) || null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { api<One>(path, { token: account.token }).then(setD).catch(() => setFailed(true)); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(() => { api<One>(path, { token: account.token }).then(setD).catch(() => {}); });
  if (!d) return failed ? <T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('somethingWrong')}</T> : <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} />;
  const w = d.wave; const views = d.views || 0;
  const days = fillDays(d.days || [], 14);
  const fans = d.reached ? Math.round((d.followers / d.reached) * 100) : 0;
  const hold = d.hold || [];
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 8, paddingBottom: insets.bottom + 40 }}>
      <Press onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16 }}>
        <Image source={{ uri: w.poster || w.video }} style={{ width: 66, height: 88, borderRadius: 8, backgroundColor: colors.raised }} contentFit="cover" />
        <View style={{ flex: 1, gap: 8 }}>
          <T weight="medium" size={14} numberOfLines={2}>{w.title || w.caption || '—'}</T>
          <View style={{ flexDirection: dir, gap: 14 }}>
            {([['play', w.views], ['heart', w.likes], ['chatbubble', w.comments], ['bookmark', w.saves], ['arrow-redo', w.shares]] as const).map(([icon, n]) => (
              <View key={icon} style={{ alignItems: 'center', gap: 2 }}><Icon name={icon} size={16} color={colors.muted} /><T weight="bold" size={12}>{short(n)}</T></View>
            ))}
          </View>
        </View>
      </Press>
      <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 10, paddingHorizontal: 14 }}>
        <Figure label={t('totalViews')} value={short(views)} />
        <Figure label={t('reachedPeople')} value={short(d.reached || 0)} />
        <Figure label={t('totalPlay')} value={spent(d.seconds, lang)} />
        <Figure label={t('avgWatch')} value={(views ? (d.seconds / views).toFixed(1) : '0') + t('sShort')} />
        <Figure label={t('watchedFull')} value={(views ? Math.round((d.finished / views) * 100) : 0) + '%'} />
        <Figure label={t('followersPart')} value={fans + '%'} />
      </View>
      {views ? (
        <>
          <Card title={t('viewsPerDay')}><Bars values={days.map((x) => x.views)} label={(i) => dayWord(days[i].day, lang)} ends={[dayWord(days[0].day, lang), dayWord(days[days.length - 1].day, lang)]} /></Card>
          {w.kind !== 'photo' && hold.length ? <Card title={t('keptWatching')} hint={t('keptWatchingHint')}><Bars values={hold.map(Number)} color={colors.theme ? colors.brandInk : '#25f4ee'} label={(i) => Math.round((w.duration * i) / 10) + t('sShort') + ' %'} ends={['0', Math.round(w.duration) + t('sShort')]} /></Card> : null}
          <Card title={t('viewerKinds')}>
            <View style={{ flexDirection: dir, height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.raised }}><View style={{ width: `${fans}%`, backgroundColor: colors.brand }} /></View>
            <View style={{ flexDirection: dir, justifyContent: 'space-between' }}><T size={13}>{t('followersPart')} {fans}%</T><T muted size={13}>{t('othersPart')} {100 - fans}%</T></View>
          </Card>
        </>
      ) : <T muted style={{ textAlign: 'center', marginTop: 24, paddingHorizontal: 40 }}>{t('noNumbersYet')}</T>}
      {d.viewers?.length ? (
        <Card title={t('whoWatchedWave')}>
          {d.viewers.map((p) => (
            <Press key={p.id} onPress={() => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
              <Avatar name={p.name} uri={p.avatar || undefined} size={36} /><T weight="bold" size={14} numberOfLines={1}>{p.name}</T>
            </Press>
          ))}
        </Card>
      ) : null}
    </ScrollView>
  );
}

type Best = { people: number; times: { day: number; hour: number; strength: number; next: string }[]; grid: number[] };
/** The hours your people are here, strongest first, each with the next time it comes round. */
function BestTimes() {
  const { t, colors, rtl, lang } = useSettings();
  const account = useAccount();
  const [d, setD] = useState<Best | null>(peek<Best>('/api/app/w/best-times', account.token) || null);
  useEffect(() => { api<Best>('/api/app/w/best-times', { token: account.token }).then(setD).catch(() => {}); }, [account.token]);
  if (!d) return null;
  return (
    <Card title={t('bestTimes')} hint={d.times.length ? t('bestTimesHint') : t('bestTimesFew')}>
      {d.times.map((x, i) => (
        <View key={x.day + '-' + x.hour} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 10 }}>
          <T weight="bold" size={14} numberOfLines={1} style={{ width: 178 }}>{whenLabel(x.next, lang)}</T>
          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.raised, overflow: 'hidden', flexDirection: rtl ? 'row-reverse' : 'row' }}><View style={{ width: `${x.strength}%`, borderRadius: 4, backgroundColor: i ? (colors.theme ? colors.muted : 'rgba(254,44,85,0.55)') : colors.brand }} /></View>
        </View>
      ))}
    </Card>
  );
}

function Overview() {
  const { t, colors, rtl, lang } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [range, setRange] = useState(7);
  const path = `/api/app/w/insights?days=${range}`;
  const [d, setD] = useState<All | null>(peek<All>(path, account.token) || null);
  useEffect(() => { setD(peek<All>(path, account.token) || null); api<All>(path, { token: account.token }).then(setD).catch(() => {}); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(() => { api<All>(path, { token: account.token }).then(setD).catch(() => {}); });
  const days = fillDays(d?.days || [], range);
  const hours = Array.from({ length: 24 }, (_, h) => Number(d?.hours?.find((x) => x.hour === h)?.views || 0));
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 4, paddingBottom: insets.bottom + 40 }}>
      <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 14 }}>
        {[7, 28, 60].map((n) => (
          <Press key={n} onPress={() => setRange(n)} style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: range === n ? colors.solid : colors.raised }}><T weight="bold" size={13} style={{ color: range === n ? colors.solidText : colors.text }}>{t('lastDays', { d: n })}</T></Press>
        ))}
      </View>
      {!d ? <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} /> : (
        <>
          <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 10, paddingHorizontal: 14 }}>
            <Figure label={t('totalViews')} value={short(d.views || 0)} before={d.viewsBefore} now={d.views} />
            <Figure label={t('likesWord')} value={short(d.likes || 0)} before={d.likesBefore} now={d.likes} />
            <Figure label={t('comments')} value={short(d.comments || 0)} before={d.commentsBefore} now={d.comments} />
            <Figure label={t('newFollowersN')} value={'+' + short(d.followers || 0)} />
          </View>
          {d.views ? (
            <>
              <Card title={t('viewsPerDay')}><Bars values={days.map((x) => x.views)} label={(i) => dayWord(days[i].day, lang)} ends={[dayWord(days[0].day, lang), dayWord(days[days.length - 1].day, lang)]} /></Card>
              <Card title={t('activeHours')}><Bars values={hours} height={90} color={colors.theme ? colors.brandInk : '#25f4ee'} label={(i) => String(i).padStart(2, '0') + ':00'} ends={['00:00', '12:00', '23:00']} /></Card>
              <BestTimes />
              {d.top?.length ? <View style={{ gap: 10 }}><T weight="bold" size={16} style={{ paddingHorizontal: 16 }}>{t('topWavesWord')}</T><WaveTiles waves={d.top} list="" width={width} open={(w) => router.push({ pathname: '/wave-insights', params: { id: String(w.id) } })} /></View> : null}
            </>
          ) : <T muted style={{ textAlign: 'center', marginTop: 24, paddingHorizontal: 40 }}>{t('noNumbersYet')}</T>}
        </>
      )}
    </ScrollView>
  );
}
