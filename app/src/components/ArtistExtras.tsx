// On an artist page: the pinned song, pre-save countdowns and early songs (top),
// concerts and answered questions (bottom).
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, TextInput, View } from 'react-native';
import { placeOf } from '../lib/coverSize';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { toTrack, useCatalog, type Track } from '../lib/catalog';
import { timeLeft } from '../lib/extras';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { SIDE } from './MusicParts';
import { TrackRow } from './TrackRow';
import { useTrackMenu } from './TrackMenu';
import { Icon, Press, T, useRow, WholeCover } from './ui';

export type Presave = { id: number; title: string; cover: string; releaseAt: string; trackId: number | null; saved: boolean; count: number };
export type Concert = { id: number; title: string; city: string; venue: string; startsAt: string; link: string };
type Extras = { pinned: number | null; presaves: Presave[]; events: Concert[]; questions: { id: number; body: string; answer: string; at: string; from: string }[]; early: any[]; following: boolean };

const cache = new Map<string, Extras>();

export function useArtistExtras(artistId: number) {
  const account = useAccount();
  const key = artistId + ':' + (account.token || '');
  const [data, setData] = useState<Extras | null>(cache.get(key) || null);
  const load = useCallback(() => {
    api<Extras>(`/api/app/x/artist/${artistId}`, { token: account.token }).then((d) => { cache.set(key, d); setData(d); }).catch(() => {});
  }, [artistId, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  return { data, setData, load };
}

function Countdown({ at }: { at: string }) {
  const { t } = useSettings();
  const row = useRow();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const left = timeLeft(at, now);
  if (left.done) return <T weight="bold" size={15}>{t('outNow')}</T>;
  const cell = (n: number, unit: string) => (
    <View style={{ alignItems: 'center', minWidth: 38 }}>
      <T weight="bold" size={22} style={{ fontVariant: ['tabular-nums'] }}>{String(n).padStart(2, '0')}</T>
      <T muted size={11}>{unit}</T>
    </View>
  );
  return <View style={[row, { gap: 4, direction: 'ltr' } as any]}>{cell(left.days, t('dShort'))}{cell(left.hours, t('hShort'))}{cell(left.minutes, t('mShort'))}{cell(left.seconds, t('sShort'))}</View>;
}

export function ArtistTop({ artistId, extras }: { artistId: number; extras: ReturnType<typeof useArtistExtras> }) {
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const menu = useTrackMenu();
  const player = usePlayer();
  const row = useRow();
  const data = extras.data;
  if (!data) return null;
  const pinned = data.pinned ? catalog.byId(data.pinned) : undefined;
  const early: Track[] = (data.early || []).map(toTrack);
  if (!pinned && !early.length && !data.presaves.some((p) => !p.trackId)) return null;

  const toggleSave = async (p: Presave) => {
    if (!account.listener) { router.push('/account'); return; }
    extras.setData({ ...data, presaves: data.presaves.map((x) => (x.id === p.id ? { ...x, saved: !p.saved, count: x.count + (p.saved ? -1 : 1) } : x)) });
    await api(`/api/app/x/presave/${p.id}`, { method: p.saved ? 'DELETE' : 'POST', token: account.token }).catch(() => extras.load());
  };

  return (
    <View style={{ gap: 14, marginBottom: 20 }}>
      {data.presaves.filter((p) => !p.trackId).map((p) => (
        <View key={p.id} style={{ marginHorizontal: SIDE, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.line, gap: 12 }}>
          <View style={[row, { alignItems: 'center', gap: 12 }]}>
            <WholeCover track={p} room={placeOf(58)} radius={14} />
            <View style={{ flex: 1, gap: 2 }}>
              <T muted size={12}>{t('comingSoon')}</T>
              <T weight="bold" size={16} numberOfLines={1}>{p.title}</T>
            </View>
          </View>
          <View style={[row, { alignItems: 'center', justifyContent: 'space-between' }]}>
            <Countdown at={p.releaseAt} />
            <Press onPress={() => toggleSave(p)} scaleTo={0.94} style={{ paddingHorizontal: 18, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: p.saved ? 'transparent' : colors.solid, borderWidth: 1, borderColor: colors.text }}>
              <T weight="bold" size={14} style={{ color: p.saved ? colors.text : colors.solidText }}>{p.saved ? t('presaved') : t('presave')}</T>
            </Press>
          </View>
          <T muted size={12}>{t('presaveHint')}{p.count ? '  ·  ' + t('savers', { n: p.count }) : ''}</T>
        </View>
      ))}

      {pinned ? (
        <Press onPress={() => player.playList([pinned], pinned.id)} scaleTo={0.98} style={[row, { marginHorizontal: SIDE, alignItems: 'center', gap: 12 }]}>
          <WholeCover track={pinned} room={placeOf(58)} radius={14} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={[row, { alignItems: 'center', gap: 5 }]}><Icon name="pin" size={13} color={colors.muted} /><T muted size={12}>{t('pinnedPick')}</T></View>
            <T weight="bold" size={16} numberOfLines={1}>{pinned.title}</T>
          </View>
          <Icon name="play-circle" size={34} />
        </Press>
      ) : null}

      {early.length ? (
        <View>
          <View style={[row, { alignItems: 'center', gap: 6, paddingHorizontal: SIDE, marginBottom: 4 }]}>
            <Icon name="sparkles" size={16} /><T weight="bold" size={17}>{t('earlyAccess')}</T>
          </View>
          {early.map((track) => <TrackRow key={track.id} track={track} list={early} onMenu={menu.open} />)}
        </View>
      ) : null}
    </View>
  );
}

/** `questions`: an artist takes them, a company's page doesn't. */
export function ArtistBottom({ artistId, extras, questions }: { artistId: number; extras: ReturnType<typeof useArtistExtras>; questions: boolean }) {
  const { t, colors, font, lang } = useSettings();
  const account = useAccount();
  const row = useRow();
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const data = extras.data;
  if (!data || (!questions && !data.events.length)) return null;
  const when = (at: string) => new Date(at).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const send = async () => {
    setSending(true);
    try { await api('/api/app/x/questions', { method: 'POST', body: { artist_id: artistId, body: question }, token: account.token }); setQuestion(''); setAsking(false); Alert.alert(t('questionSent')); }
    catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    finally { setSending(false); }
  };
  return (
    <View style={{ gap: 10, marginTop: 24 }}>
      {data.events.length ? (
        <View style={{ paddingHorizontal: SIDE, gap: 10 }}>
          <T weight="bold" size={22}>{t('concerts')}</T>
          {data.events.map((e) => {
            const d = new Date(e.startsAt);
            return (
              <View key={e.id} style={[row, { alignItems: 'center', gap: 14, paddingVertical: 6 }]}>
                <View style={{ width: 52, alignItems: 'center', paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: colors.line }}>
                  <T muted size={11}>{d.toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { month: 'short' })}</T>
                  <T weight="bold" size={20}>{d.getDate()}</T>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="bold" size={15} numberOfLines={1}>{e.title}</T>
                  <T muted size={13} numberOfLines={1}>{[e.city, e.venue].filter(Boolean).join(' · ') || when(e.startsAt)}</T>
                </View>
                {e.link ? <Press onPress={() => Linking.openURL(e.link)} scaleTo={0.94} style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={13}>{t('tickets')}</T></Press> : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {questions ? <View style={{ paddingHorizontal: SIDE, gap: 10, marginTop: 10 }}>
        <View style={[row, { alignItems: 'center', justifyContent: 'space-between' }]}>
          <T weight="bold" size={22}>{t('questionsAnswered')}</T>
          <Press onPress={() => (account.listener ? setAsking(!asking) : router.push('/account'))} hitSlop={8}><T weight="bold" size={14}>{t('askArtist')}</T></Press>
        </View>
        {asking ? (
          <View style={{ gap: 8 }}>
            <TextInput value={question} onChangeText={setQuestion} placeholder={t('askPlaceholder')} placeholderTextColor={colors.faint} multiline maxLength={300} autoFocus
              style={{ minHeight: 70, padding: 12, borderRadius: 12, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 15, textAlignVertical: 'top', writingDirection: 'auto' as any }} />
            <Press onPress={send} disabled={sending || question.trim().length < 3} scaleTo={0.95} style={{ alignSelf: 'flex-end', paddingHorizontal: 20, height: 36, borderRadius: 18, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center', opacity: question.trim().length < 3 ? 0.4 : 1 }}>
              <T weight="bold" size={14} style={{ color: colors.solidText }}>{t('send')}</T>
            </Press>
          </View>
        ) : null}
        {data.questions.map((q) => (
          <View key={q.id} style={{ gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line }}>
            <T muted size={13} style={{ writingDirection: 'auto' as any }}>{q.from ? q.from + ': ' : ''}{q.body}</T>
            <T size={15} style={{ writingDirection: 'auto' as any }}>{q.answer}</T>
          </View>
        ))}
      </View> : null}
    </View>
  );
}
