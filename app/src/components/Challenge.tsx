// A challenge on a hashtag: what to make, the prize, how long is left and who's ahead; the row of the ones running
// now (in search); and the sheet an artist sets one with.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { handWaves, short, type Wave } from '../lib/waves';
import { SoundPicker } from './SoundPicker';
import { MenuSheet, RowScroll, Sheet, toast } from './WaveSheets';
import { Avatar, Cover, Icon, Press, T, VerifiedBadge } from './ui';

export type ChallengeInfo = { id: number; tag: string; title: string; about: string; prize: string; trackId: number | null; endsAt: string; over: boolean; mine: boolean; by: { id: number; artistId?: number; name: string; avatar: string; verified: boolean } | null };

/** "2 days left", "5 hours left", "Ended". */
function useLeft(c?: ChallengeInfo | null) {
  const { t } = useSettings();
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 60000); return () => clearInterval(id); }, []);
  if (!c) return '';
  const m = Math.floor((Date.parse(c.endsAt) - Date.now()) / 60000);
  if (c.over || m <= 0) return t('challengeOver');
  return m >= 2880 ? t('daysLeft', { n: Math.floor(m / 1440) }) : m >= 60 ? t('hoursLeft', { n: Math.floor(m / 60) }) : t('minutesLeft', { n: m });
}

export function ChallengeBanner({ tag, onSound }: { tag: string; /** The sound taking part needs, so Join opens with it. */ onSound?: (id: number | null) => void }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const path = `/api/app/w/challenges/tag/${encodeURIComponent(tag)}`;
  type Data = { challenge: ChallengeInfo | null; people: number; board: { wave: Wave; points: number }[] };
  const [data, setData] = useState<Data | null>(peek<Data>(path, account.token) || null);
  const [making, setMaking] = useState(false); const [sure, setSure] = useState(false);
  const load = () => api<Data>(path, { token: account.token }).then((r) => { setData(r); onSound?.(r.challenge && !r.challenge.over ? r.challenge.trackId : null); }).catch(() => {});
  useEffect(() => { if (tag) load(); }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const c = data?.challenge;
  const left = useLeft(c);
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const align = { textAlign: rtl ? 'right' : 'left' } as const;
  const sound = c?.trackId ? catalog.byId(c.trackId) : undefined;
  const canMake = Boolean(account.listener?.artist) && (!c || c.over);
  return (
    <>
      {c ? (
        <View style={{ marginHorizontal: 16, marginBottom: 16, borderRadius: 14, backgroundColor: colors.surface, padding: 14, gap: 10 }}>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
            <Icon name="trophy" size={18} color="#f5b301" />
            <T weight="bold" size={17} style={{ flex: 1, ...align }} numberOfLines={2}>{c.title}</T>
            <T weight="bold" size={12} style={{ color: c.over ? colors.muted : colors.brandInk }}>{left}</T>
          </View>
          {c.about ? <T size={14} style={align}>{c.about}</T> : null}
          {c.prize ? <T weight="bold" size={14} style={align}>{t('prizeIs', { prize: c.prize })}</T> : null}
          {sound ? <Press onPress={() => router.push({ pathname: '/sound', params: { id: String(sound.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}><Cover uri={sound.cover} size={30} radius={5} /><T size={13} numberOfLines={1} style={{ flex: 1, ...align }}>{t('useThisSoundFor', { name: sound.title })}</T></Press> : null}
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
            {c.by ? <><Avatar name={c.by.name} uri={c.by.avatar || undefined} size={22} /><T muted size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{c.by.name}</T>{c.by.verified ? <VerifiedBadge of={c.by} tone={c.by.verified} size={12} /> : null}</> : null}
            <View style={{ flex: 1 }} />
            <T muted size={13}>{t('peopleIn', { n: short(data?.people || 0) })}</T>
            {c.mine && !c.over ? <Press onPress={() => setSure(true)} hitSlop={8}><Icon name="ellipsis-horizontal" size={18} /></Press> : null}
          </View>
          {data?.board.length ? (
            <RowScroll contentContainerStyle={{ flexDirection: dir, gap: 8, flexGrow: 1 }}>
              {data.board.map((b, i) => (
                <Animated.View key={b.wave.id} entering={arrive(i)}>
                  <Press onPress={() => router.push({ pathname: '/wave', params: { id: String(b.wave.id), list: 'hand:' + handWaves(data.board.map((x) => x.wave)) } })} style={{ width: 84, gap: 5 }}>
                    <View style={{ width: 84, height: 112, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.raised }}>
                      {b.wave.poster || b.wave.kind === 'photo' ? <Image source={{ uri: b.wave.poster || b.wave.video }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
                      <View style={{ position: 'absolute', top: 5, left: 5, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5, backgroundColor: i === 0 ? '#f5b301' : 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={12} style={{ color: '#fff' }}>{i + 1}</T></View>
                    </View>
                    <T size={12} weight="medium" numberOfLines={1} style={{ textAlign: 'center' }}>{b.wave.author.name}</T>
                  </Press>
                </Animated.View>
              ))}
            </RowScroll>
          ) : null}
        </View>
      ) : null}
      {canMake ? (
        <Press onPress={() => setMaking(true)} style={{ marginHorizontal: 16, marginBottom: 14, height: 44, borderRadius: 10, backgroundColor: colors.raised, flexDirection: dir, gap: 8, alignItems: 'center', justifyContent: 'center' }}><Icon name="trophy-outline" size={18} /><T weight="bold" size={14}>{t('startChallenge')}</T></Press>
      ) : null}
      <ChallengeMaker tag={tag} open={making} onClose={() => setMaking(false)} onMade={load} />
      <MenuSheet open={sure} onClose={() => setSure(false)} title={c?.title} items={[{ icon: 'stop-circle-outline', label: t('endChallenge'), hint: t('endChallengeHint'), danger: true, onPress: () => { if (c) api(`/api/app/w/challenges/${c.id}/end`, { method: 'POST', token: account.token }).then(load).catch(() => toast(t('somethingWrong'))); } }]} />
    </>
  );
}

function ChallengeMaker({ tag, open, onClose, onMade }: { tag: string; open: boolean; onClose: () => void; onMade: () => void }) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const [title, setTitle] = useState(''); const [about, setAbout] = useState(''); const [prize, setPrize] = useState(''); const [days, setDays] = useState(7);
  const [track, setTrack] = useState<number | null>(null); const [picking, setPicking] = useState(false); const [busy, setBusy] = useState(false);
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const field = (value: string, set: (v: string) => void, hint: string, max: number, tall = false) => (
    <TextInput value={value} onChangeText={set} maxLength={max} multiline={tall} placeholder={hint} placeholderTextColor={colors.faint}
      style={{ minHeight: tall ? 84 : 46, borderRadius: 10, backgroundColor: colors.raised, paddingHorizontal: 14, paddingVertical: 12, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlignVertical: 'top', textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
  );
  const song = track ? catalog.byId(track) : undefined;
  const save = async () => {
    if (!title.trim() || busy) return; setBusy(true);
    try { await api('/api/app/w/challenges', { method: 'POST', body: { tag, title, about, prize, days, trackId: track }, token: account.token }); onMade(); onClose(); } catch (e: any) { toast(e?.message || t('somethingWrong')); }
    setBusy(false);
  };
  return (
    <>
      <Sheet open={open && !picking} onClose={onClose} title={t('challengeOn', { tag })}>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 10 }}>
          {field(title, setTitle, t('challengeName'), 60)}
          {field(about, setAbout, t('challengeAbout'), 300, true)}
          {field(prize, setPrize, t('challengePrize'), 80)}
          <Press onPress={() => setPicking(true)} style={{ flexDirection: dir, alignItems: 'center', gap: 10, minHeight: 46 }}><Icon name="musical-notes-outline" size={20} /><T size={15} numberOfLines={1} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{song ? song.title : t('challengeSound')}</T>{song ? <Press onPress={() => setTrack(null)} hitSlop={8}><Icon name="close" size={18} color={colors.muted} /></Press> : <Icon name="chevron-forward" size={16} flip color={colors.faint} />}</Press>
          <View style={{ flexDirection: dir, gap: 8 }}>{[3, 7, 14, 30].map((d) => <Press key={d} onPress={() => setDays(d)} style={{ flex: 1, height: 42, borderRadius: 10, backgroundColor: days === d ? colors.solid : colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: days === d ? colors.solidText : colors.text }}>{t('daysWordN', { n: d })}</T></Press>)}</View>
          <Press onPress={save} disabled={!title.trim() || busy} style={{ height: 48, borderRadius: 10, backgroundColor: title.trim() ? colors.brand : colors.raised, alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color={colors.brandText} /> : <T weight="bold" style={{ color: title.trim() ? colors.brandText : colors.muted }}>{t('startChallenge')}</T>}</Press>
        </ScrollView>
      </Sheet>
      <SoundPicker open={picking} onClose={() => setPicking(false)} selected={track || undefined} onPick={(x) => { setTrack(x.id); setPicking(false); }} />
    </>
  );
}

/** Challenges running now, side by side. */
export function ChallengeRow() {
  const { t, rtl } = useSettings();
  const account = useAccount();
  const [list, setList] = useState<ChallengeInfo[]>(peek<{ challenges: ChallengeInfo[] }>('/api/app/w/challenges', account.token)?.challenges || []);
  useEffect(() => { api<{ challenges: ChallengeInfo[] }>('/api/app/w/challenges', { token: account.token }).then((r) => setList(r.challenges)).catch(() => {}); }, [account.token]);
  if (!list.length) return null;
  return (
    <View style={{ gap: 10 }}>
      <T weight="bold" size={16} style={{ paddingHorizontal: 16 }}>{t('challengesNow')}</T>
      <RowScroll contentContainerStyle={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 10, paddingHorizontal: 16 }}>{list.map((c, i) => <Animated.View key={c.id} entering={arrive(i)}><Tile c={c} /></Animated.View>)}</RowScroll>
    </View>
  );
}
function Tile({ c }: { c: ChallengeInfo }) {
  const { colors, rtl } = useSettings();
  const catalog = useCatalog();
  const left = useLeft(c); const cover = c.trackId ? catalog.byId(c.trackId)?.cover : ''; const align = { textAlign: rtl ? 'right' : 'left' } as const;
  return (
    <Press onPress={() => router.push({ pathname: '/wave-tag', params: { tag: c.tag } })} style={{ width: 230, minHeight: 104, borderRadius: 14, backgroundColor: colors.raised, padding: 14, gap: 6, overflow: 'hidden' }}>
      {cover ? <Image source={{ uri: cover }} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, opacity: 0.18 }} contentFit="cover" blurRadius={12} /> : null}
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 6 }}><Icon name="trophy" size={15} color="#f5b301" /><T weight="bold" size={12} style={{ color: colors.brandInk }}>{left}</T></View>
      <T weight="bold" size={16} numberOfLines={1} style={align}>{c.title}</T>
      <T muted size={13} numberOfLines={1} style={align}>#{c.tag}{c.prize ? ' · ' + c.prize : ''}</T>
    </Press>
  );
}
