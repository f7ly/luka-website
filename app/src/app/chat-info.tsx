// A chat's own page: who it's with, mute and the rest. Behind it: its words searched, what was starred, and every photo, song,
// wave, link and voice note that was ever sent in it.
import { TimerSheet, timerWord } from '../components/ChatMore';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { Card, CardRow, PageHead } from '../components/kit';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatSong } from '../components/ChatSong';
import { WaveLink } from '../components/ChatParts';
import { PhotoView, FilmView, VoiceBubble } from '../components/MessageParts';
import { ReportSheet } from '../components/ReportSheet';
import { Chips } from '../components/StudioNumbers';
import { toast, ToastHost } from '../components/WaveSheets';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { activeLine, ago, chatNow, inboxNow, loadInbox, setChat, setInbox } from '../lib/social';

type Kind = 'stars' | 'photos' | 'songs' | 'waves' | 'links' | 'voice';
type Item = { id: number; mine: boolean; by: string; at: string; body: string; trackId: number | null; media: { url: string; w: number; h: number; seconds: number; kind?: string; poster?: string } | null };
const NAMES: Record<Kind, any> = { photos: 'photosWord', songs: 'songsWord', waves: 'onWaves', links: 'linksWord', voice: 'voiceNotesWord', stars: 'starredWord' };

export default function ChatInfo() {
  const p = useLocalSearchParams<{ id?: string; group?: string; find?: string; /** What's behind it: every photo and the rest, or what was starred. */ show?: 'photos' | 'stars' }>(); const group = Number(p.group) || 0; const id = group || Number(p.id);
  const { t, colors, font, rtl } = useSettings(); const { token } = useAccount(); const insets = useSafeAreaInsets(); const { width } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const base = `/api/app/s/shared/${group ? 'group' : 'chat'}/${id}`;
  const convo = group ? null : chatNow(id); const person = convo?.person || inboxNow()?.find((x) => x.person.id === id)?.person || null;
  const [muted, setMuted] = useState(Boolean(convo?.muted));
  const [kind, setKind] = useState<Kind>(p.show === 'stars' ? 'stars' : 'photos'); const [q, setQ] = useState(''); const [finding, setFinding] = useState(p.find === '1');
  const word = finding ? q.trim() : ''; const at = finding ? `${base}?q=${encodeURIComponent(word)}` : `${base}?kind=${kind}`;
  const [page, setPage] = useState<{ at: string; items: Item[]; more: boolean; last: number } | null>(null); const [looking, setLooking] = useState<string | null>(null); const [film, setFilm] = useState<string | null>(null);
  const load = useCallback((before = 0) => api<{ items: Item[]; more: boolean; last: number }>(at + (before ? '&before=' + before : ''), { token }).then((r) => setPage((o) => ({ at, more: r.more, last: r.last, items: before && o?.at === at ? [...o.items, ...r.items] : r.items }))).catch(() => setPage((o) => (o?.at === at ? o : { at, items: [], more: false, last: 0 }))), [at, token]);
  const listed = finding || Boolean(p.show) || Boolean(group);
  useEffect(() => { if (!listed || (finding && word.length < 2)) return; const w = setTimeout(() => load(), finding ? 260 : 0); return () => clearTimeout(w); }, [load, finding, word]);
  const now = page?.at === at ? page : null; const items = now?.items || []; const cell = (width - 4) / 3;
  const mute = () => {
    const on = !muted; setMuted(on);
    api(`/api/app/s/messages/${id}/mute`, { method: on ? 'POST' : 'DELETE', token }).then(() => { if (convo) setChat(id, { ...convo, muted: on }); toast(t(on ? 'chatMuted' : 'chatUnmuted')); loadInbox(); }).catch((e: any) => { setMuted(!on); toast(e?.message || t('somethingWrong')); });
  };
  const [timing, setTiming] = useState(false); const [hours, setHours] = useState(convo?.timer || 0);
  // Someone's chat: pinned, blocked, put away or reported from here.
  const [pinned, setPinned] = useState(Boolean(convo?.pinned)); const [blocked, setBlocked] = useState(Boolean(convo?.blocked)); const [report, setReport] = useState(false);
  const send = (what: string, on: boolean, undo?: () => void) => api(`/api/app/s/messages/${id}/${what}`, { method: on ? 'POST' : 'DELETE', token }).catch((e: any) => { undo?.(); toast(e?.message || t('somethingWrong')); throw e; });
  const keep = (x: object) => { const c = chatNow(id); if (c) setChat(id, { ...c, ...x }); };
  const pin = (on: boolean) => { setPinned(on); send('pin', on, () => setPinned(!on)).then(() => { keep({ pinned: on }); toast(t(on ? 'chatPinned' : 'chatUnpinned')); loadInbox(); }).catch(() => {}); };
  const block = () => {
    const on = !blocked; const go = () => { setBlocked(on); send('block', on, () => setBlocked(!on)).then(() => keep({ blocked: on })).catch(() => {}); };
    if (!on) go(); else Alert.alert(t('blockChat'), t('blockConfirm'), [{ text: t('cancel'), style: 'cancel' }, { text: t('blockChat'), style: 'default', onPress: go }]);
  };
  const archive = () => { send('archive', true).then(() => { const list = inboxNow(); if (list) setInbox(list.filter((x) => x.person.id !== id)); if (router.canDismiss()) router.dismiss(2); toast(t('archivedDone')); }).catch(() => {}); };
  const profile = () => { if (person) router.push({ pathname: '/wave-profile', params: person.artistId ? { kind: 'artist', id: String(person.artistId) } : { kind: 'person', id: String(person.id) } }); };
  const open = (m: Item) => { if (p.show && !group && router.canDismiss()) router.dismiss(2); else if (router.canGoBack()) router.back(); setTimeout(() => router.replace((group ? `/group?id=${group}&at=${m.id}` : `/chat?id=${id}&at=${m.id}`) as any), 30); };
  const tile = (icon: any, label: string, go: () => void) => <Press key={icon} onPress={go} scaleTo={0.95} accessibilityLabel={label} style={{ flex: 1, height: 76, borderRadius: 22, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', gap: 6 }}><Icon name={icon} size={25} /><T size={13} weight="semi" numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</T></Press>;
  const who = (m: Item) => <T muted size={12} style={side}>{m.mine ? t('youWord') : m.by} · {ago(m.at)}</T>;
  const linkOf = (b: string) => (b.match(/https?:\/\/\S+/) || [''])[0];

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {listed && !finding ? <PageHead title={t(kind === 'stars' ? 'starredWord' : 'photosAndMore')} onBack={() => router.back()} /> : <View pointerEvents="box-none" style={{ paddingTop: insets.top + 4, paddingHorizontal: 14, paddingBottom: 10, flexDirection: dir, alignItems: 'center', gap: 11, zIndex: 2, ...(finding ? {} : { position: 'absolute', top: 0, left: 0, right: 0 }) }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (finding && !p.find ? (setFinding(false), setQ('')) : router.back())} label={t('back')} />
        {finding ? (
          <View style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: colors.raised, flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 14 }}>
            <Icon name="search" size={17} color={colors.muted} />
            <TextInput autoFocus value={q} onChangeText={setQ} placeholder={t('searchThisChat')} placeholderTextColor={colors.muted} style={[{ flex: 1, height: 44, color: colors.text, ...font.medium, fontSize: 15 }, side]} />
            {q ? <Press onPress={() => setQ('')} hitSlop={10}><Icon name="close-circle" size={18} color={colors.muted} /></Press> : null}
          </View>
        ) : null}
      </View>}
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 50 }}>
        {listed ? null : (
          <>
            <View style={{ alignItems: 'center', marginTop: insets.top + 16, paddingHorizontal: 60 }}>
              <View><Avatar name={person?.name || ''} uri={person?.avatar || undefined} size={104} />{convo?.active?.now && !blocked ? <View style={{ position: 'absolute', right: 1, bottom: 1, width: 30, height: 30, borderRadius: 15, backgroundColor: '#2bd467', borderWidth: 4, borderColor: colors.bg, transform: [{ scale: 0.87 }] }} /> : null}</View>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 5, marginTop: 9 }}><T weight="bold" size={23} numberOfLines={1} style={{ flexShrink: 1 }}>{person?.name}</T>{person?.verified ? <VerifiedBadge of={person} tone={person.verified} size={18} owner={person.owner} /> : null}</View>
              <T muted size={14}>{activeLine(convo?.active, t) || (person?.username ? '@' + person.username : '')}</T>
            </View>
            <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 14, paddingTop: 15, paddingBottom: 12 }}>
              {tile('w-person', t('profileWord'), profile)}{tile('w-search', t('search'), () => setFinding(true))}
              {person?.gone ? null : <>{tile('w-song', t('jam'), () => router.push('/jam'))}{tile('people-outline', t('groupShort'), () => router.push({ pathname: '/new-message', params: { with: String(id) } }))}</>}
            </View>
            <View style={{ paddingHorizontal: 14, gap: 10 }}>
              <Card>
                <CardRow icon="w-mute" label={t('muteMessages')} on={muted} onSwitch={mute} />
                <CardRow icon="w-pin" label={t('pinToTop')} on={pinned} onSwitch={() => pin(!pinned)} />
                <CardRow icon="w-timer" label={t('timerWord')} value={timerWord(hours, t)} onPress={() => setTiming(true)} last />
              </Card>
              <Card>
                <CardRow icon="w-photo" label={t('photosAndMore')} onPress={() => router.push({ pathname: '/chat-info', params: { id: String(id), show: 'photos' } })} />
                <CardRow icon="w-star" label={t('starredWord')} onPress={() => router.push({ pathname: '/chat-info', params: { id: String(id), show: 'stars' } })} last />
              </Card>
              <Card>
                <CardRow icon="w-archive" label={t('archiveChat')} chevron={false} onPress={archive} />
                <CardRow icon="w-report" label={t('reportChat')} chevron={false} onPress={() => setReport(true)} />
                <CardRow icon="w-block" label={t(blocked ? 'unblockChat' : 'blockChat')} chevron={false} danger={!blocked} onPress={block} last />
              </Card>
            </View>
          </>
        )}
        {listed && !finding && kind !== 'stars' ? <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}><Chips items={(Object.keys(NAMES) as Kind[]).filter((k) => k !== 'stars').map((k) => [k, t(NAMES[k])] as [Kind, string])} value={kind} onPick={setKind} /></View> : null}
        {!listed ? null : !now && !(finding && word.length < 2) ? <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} /> : !items.length && !(finding && word.length < 2) ? <T muted size={15} style={{ textAlign: 'center', marginTop: 40, paddingHorizontal: 30 }}>{t(finding ? 'nothingFound' : 'nothingSharedYet')}</T> : null}
        {!listed ? null : !finding && kind === 'photos' ? (
          <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 2 }}>
            {items.map((m) => <Press key={m.id} onPress={() => (m.media?.kind === 'video' ? setFilm(m.media.url) : setLooking(m.media?.url || null))} onLongPress={() => open(m)} scaleTo={0.98}><Image source={{ uri: m.media?.kind === 'video' ? m.media.poster || undefined : m.media?.url }} style={{ width: cell, height: cell, backgroundColor: colors.raised }} contentFit="cover" cachePolicy="memory-disk" recyclingKey={String(m.id)} />{m.media?.kind === 'video' ? <View style={{ position: 'absolute', right: 6, top: 6 }}><Icon name="play" size={16} color="#fff" /></View> : null}</Press>)}
          </View>
        ) : (
          <View style={{ paddingHorizontal: 16, gap: 16 }}>
            {(finding && word.length < 2 ? [] : items).map((m) => (
              finding ? (
                <Press key={m.id} onPress={() => open(m)} scaleTo={0.985} style={{ gap: 3 }}>{who(m)}<T size={15} numberOfLines={3} style={[side, { writingDirection: 'auto' as any }]}>{m.body}</T></Press>
              ) : (
                <View key={m.id} style={{ gap: 6, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
                  {kind === 'stars' && m.body ? <Press onPress={() => open(m)}><T size={15} numberOfLines={6} style={[side, { writingDirection: 'auto' as any }]}>{m.body}</T></Press> : null}
                  {kind === 'stars' && (m.media?.kind === 'photo' || m.media?.kind === 'video') ? <Press onPress={() => open(m)}><Image source={{ uri: m.media.kind === 'video' ? m.media.poster || undefined : m.media.url }} style={{ width: 110, height: 140, borderRadius: 12, backgroundColor: colors.raised }} contentFit="cover" /></Press> : null}
                  {(kind === 'songs' || kind === 'stars') && m.trackId ? <ChatSong id={m.trackId} onLong={() => open(m)} /> : null}
                  {kind === 'waves' ? <WaveLink id={Number((m.body.match(/\/wave\?id=(\d+)/) || [])[1]) || 0} /> : null}
                  {(kind === 'voice' || (kind === 'stars' && m.media?.kind === 'voice')) && m.media ? <View style={{ borderRadius: 20, backgroundColor: colors.raised, paddingHorizontal: 14, paddingVertical: 9 }}><VoiceBubble url={m.media.url} seconds={m.media.seconds} seed={m.id % 23} mine={false} /></View> : null}
                  {kind === 'links' ? <Press onPress={() => Linking.openURL(linkOf(m.body)).catch(() => {})} onLongPress={() => open(m)} style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}><View style={{ width: 42, height: 42, borderRadius: 10, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="link" size={19} /></View><T size={14} numberOfLines={2} style={{ flexShrink: 1 }}>{linkOf(m.body).replace(/^https?:\/\/(www\.)?/, '')}</T></Press> : null}
                  {who(m)}
                </View>
              )
            ))}
          </View>
        )}
        {listed && now?.more ? <Press onPress={() => load(now.last)} style={{ alignSelf: 'center', marginTop: 20, height: 40, paddingHorizontal: 22, borderRadius: 20, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={14}>{t('seeMore')}</T></Press> : null}
      </ScrollView>
      <ReportSheet open={report} onClose={() => setReport(false)} onSend={(reasons, note) => { setReport(false); api(`/api/app/s/messages/${id}/report`, { method: 'POST', body: { reasons, note }, token }).catch(() => {}); toast(t('reportSent')); }} />
      <TimerSheet kind="chat" id={id} open={timing} onClose={() => setTiming(false)} hours={hours} onSet={(h) => { setHours(h); keep({ timer: h }); }} />
      <FilmView url={film} onClose={() => setFilm(null)} />
      <PhotoView url={looking} onClose={() => setLooking(null)} />
      <ToastHost />
    </View>
  );
}
