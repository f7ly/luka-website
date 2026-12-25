// A group chat: messages with who said them, songs, photos, voice notes and answers; its page
// (name, people, mute, leave) opens from the top.
import { LinkCard, linkIn } from '../components/LinkCard';
import { LaterSheet, PollBubble, PollSheet, ReadersSheet, starMessage, TimerSheet, timerWord } from '../components/ChatMore';
import { Translated } from '../components/Translated';
import { foreign, translate } from '../lib/translate';
import { stopChatSong } from '../lib/chatSong';
import { ChatSong } from '../components/ChatSong';
import { requestRecordingPermissionsAsync, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, Switch, TextInput, View, Share } from 'react-native';
import Animated, { FadeIn, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ForwardSheet, SongPicker, WaveLink } from '../components/ChatParts';
import { GroupFace } from '../components/GroupFace';
import { EditingBar, messageItems, MessageMenu, PhotoBubble, PhotoView, VideoBubble, FilmView, Quote, Reactions, RecordingBar, SwipeToReply, VoiceBubble } from '../components/MessageParts';
import { Avatar, Cover, GlassIcon, Icon, Press, T } from '../components/ui';
import { MenuSheet, toast, ToastHost } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { groupNote, groupTitle, loadGroups, type GroupMsg, type GroupPage } from '../lib/groups';
import { liveOn, onLive, subscribeLive } from '../lib/live';
import { setOpenLink } from '../lib/notifications';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { refreshUnread } from '../lib/social';
import { put } from '../lib/waveUpload';
import { draftOf, keepDraft } from '../lib/drafts';
import { pickChatVideo, sendChatVideo, type ChatVideo } from '../lib/chatVideo';
import { keepSticker, StickerBubble, StickerSheet, type Sticker } from '../components/Stickers';

const TONES = ['#ff8a65', '#4fc3f7', '#aed581', '#ba68c8', '#ffd54f', '#f06292', '#4db6ac', '#9fa8da'];

export default function Group() {
  const params = useLocalSearchParams<{ id: string; /** A line found by searching. */ at?: string }>(); const id = Number(params.id);
  const path = `/api/app/s/groups/${id}`;
  useFocusEffect(useCallback(() => { setOpenLink(`/group?id=${id}`); return () => setOpenLink(''); }, [id]));
  const { t, colors, font, rtl, lang } = useSettings();
  const account = useAccount(); const token = account.token; const me = Number(account.listener?.id);
  const catalog = useCatalog(); const player = usePlayer();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [d, setD] = useState<GroupPage | null>(peek<GroupPage>(path, token) || null);
  const [gone, setGone] = useState(false);
  const [waiting, setWaiting] = useState<GroupMsg[]>([]);
  const [draft, setDraft] = useState(() => draftOf(me + ':g' + id)); const [attach, setAttach] = useState<number | null>(null);
  const [answering, setAnswering] = useState<GroupMsg | null>(null); const [holding, setHolding] = useState<GroupMsg | null>(null);
  const [looking, setLooking] = useState<string | null>(null); const [film, setFilm] = useState<string | null>(null);
  const [adding, setAdding] = useState(false); const [picker, setPicker] = useState(false); const [info, setInfo] = useState(false);
  const [away, setAway] = useState(false); const [typing, setTyping] = useState('');
  const scroll = useRef<any>(null); const box = useRef<any>(null); const near = useRef(!params.at); const settled = useRef(false); const opened = useRef(Date.now());
  const spots = useRef(new Map<number, number>());

  // On the way from one account only: never shown to the next one.
  useEffect(() => { setWaiting([]); }, [token]);
  const load = useCallback(() => api<GroupPage>(path, { token }).then((r) => { setD(r); refreshUnread(); }).catch((e: any) => { if (e?.status === 404) setGone(true); }), [path, token]);
  const live = useSyncExternalStore(subscribeLive, liveOn, liveOn);
  useEffect(() => { load(); const timer = setInterval(load, live ? 20000 : 3000); return () => clearInterval(timer); }, [load, live]);
  const typingOff = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => onLive((note) => {
    if (note.id !== id) return;
    if (note.t === 'group') { setTyping(''); load(); }
    if (note.t === 'group-typing') { setTyping(note.name || ''); if (typingOff.current) clearTimeout(typingOff.current); typingOff.current = setTimeout(() => setTyping(''), 4500); }
  }), [id, load]);
  useEffect(() => () => { if (typingOff.current) clearTimeout(typingOff.current); }, []);
  const told = useRef(0);
  const onDraft = (v: string) => { setDraft(v); if (v.trim() && Date.now() - told.current > 3000) { told.current = Date.now(); api(path + '/typing', { method: 'POST', token }).catch(() => {}); } };

  const mineNow = (extra: Partial<GroupMsg>): GroupMsg => ({ id: -Date.now() - Math.random(), mine: true, body: '', trackId: null, at: new Date().toISOString(), note: '', by: { id: me, name: '', avatar: '' }, ...(answering ? { replyTo: { id: answering.id, mine: answering.mine, gone: false, body: answering.body, trackId: answering.trackId, media: answering.media?.kind || '' } } : {}), ...extra });
  const push = async (m: GroupMsg, make: () => Promise<any>) => {
    near.current = true; setWaiting((l) => [...l, m]); setAnswering(null);
    try { const extra = await make(); await api(path, { method: 'POST', body: { body: m.body, track_id: m.trackId, ...(m.replyTo ? { reply_to: m.replyTo.id } : {}), ...(extra || {}) }, token }); await load(); }
    catch (e: any) { toast(e?.message || t('somethingWrong')); if (m.body) setDraft((v) => v || m.body); }
    setWaiting((l) => l.filter((x) => x.id !== m.id)); loadGroups(token);
  };
  const send = () => { const body = draft.trim(); if (editing) { const m = editing; if (!body) return; stopEditing(); if (body !== m.body) { put1(m.id, { body, edited: true }); api(`${path}/message/${m.id}`, { method: 'PATCH', body: { body }, token }).catch(oops); } return; } if (!body && !attach) return; setDraft(''); const trackId = attach; setAttach(null); push(mineNow({ body, trackId }), async () => null); };
  const sendFile = (f: { uri: string; kind: 'photo' | 'voice'; w?: number; h?: number; seconds?: number }) => push(mineNow({ media: { kind: f.kind, url: f.uri, w: f.w || 0, h: f.h || 0, seconds: f.seconds || 0 } }), async () => {
    const photo = f.kind === 'photo';
    const slot = await api<{ url: string; path: string }>('/api/app/s/message-upload', { method: 'POST', body: { ext: photo ? 'jpg' : 'm4a' }, token });
    await put(slot.url, { uri: f.uri, type: photo ? 'image/jpeg' : 'audio/mp4' } as any, () => {});
    return { media: { kind: f.kind, path: slot.path, w: f.w, h: f.h, seconds: f.seconds } };
  });
  const [sticking, setSticking] = useState(false);
  const sendSticker = (st: Sticker) => push(mineNow({ media: { kind: 'sticker', url: st.url, w: st.width, h: st.height, seconds: 0 } }), async () => ({ media: { kind: 'sticker', path: st.path } }));
  const pickVideo = async () => {
    let v: ChatVideo | null = null; try { v = await pickChatVideo(t('videoTooHeavy')); } catch (e: any) { toast(e?.message || t('somethingWrong')); } if (!v) return; const film = v;
    push(mineNow({ media: { kind: 'video', url: film.uri, poster: film.poster, w: film.w, h: film.h, seconds: film.seconds } }), async () => ({ media: await sendChatVideo(film, token) }));
  };
  const [polling, setPolling] = useState(false); const [later, setLater] = useState(false); const [readers, setReaders] = useState<GroupMsg | null>(null);
  const sendPoll = (p: { question: string; options: string[] }) => push(mineNow({ media: { kind: 'poll', url: '', w: 0, h: 0, seconds: 0, ...p, results: p.options.map(() => 0), total: 0, voted: null } }), async () => ({ media: { kind: 'poll', ...p } }));
  const star = (m: GroupMsg) => { put1(m.id, { starred: !m.starred }); starMessage('group', id, m, token).then(() => toast(t(m.starred ? 'unstarred' : 'starredNow'))).catch(() => load()); };
  const pickPhotos = async (from: 'library' | 'camera' = 'library') => {
    if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) { toast(t('cameraAccess')); return; }
    const r = from === 'camera' ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 } as any) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 5, orderedSelection: true, quality: 0.9 } as any);
    if (r.canceled) return;
    for (const a of (r.assets || []).slice(0, 5)) {
      let out = { uri: a.uri, width: a.width || 0, height: a.height || 0 };
      try { const IM = require('expo-image-manipulator'); out = await IM.manipulateAsync(a.uri, (a.width || 0) > 1600 ? [{ resize: { width: 1600 } }] : [], { compress: 0.82, format: IM.SaveFormat.JPEG }); } catch { /* as it is */ }
      await sendFile({ uri: out.uri, kind: 'photo', w: out.width, h: out.height });
    }
  };
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [since, setSince] = useState<number | null>(null); const [talked, setTalked] = useState(0);
  const talk = async () => {
    try {
      if (!(await requestRecordingPermissionsAsync()).granted) { toast(t('micAccess')); return; }
      stopChatSong(); if (player.playing) player.toggle();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync(); recorder.record(); setTalked(0); setSince(Date.now());
    } catch (e: any) { toast(e?.message || t('somethingWrong')); }
  };
  const hush = async (keep: boolean) => {
    const seconds = since ? (Date.now() - since) / 1000 : 0; setSince(null);
    try { await recorder.stop(); } catch { /* not recording */ }
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    if (keep && recorder.uri && seconds > 0.8) sendFile({ uri: recorder.uri, kind: 'voice', seconds: Math.min(180, Math.round(seconds * 10) / 10) });
  };
  const hushRef = useRef(hush); hushRef.current = hush; const on = useRef(false); on.current = since !== null;
  useEffect(() => { if (since === null) return; const timer = setInterval(() => { const s = (Date.now() - since) / 1000; setTalked(s); if (s >= 180) hushRef.current(true); }, 250); return () => clearInterval(timer); }, [since]);
  useEffect(() => () => { if (on.current) hushRef.current(false); }, []);

  const hold = (m: GroupMsg) => { if (m.id > 0) { if (Platform.OS !== 'web') require('expo-haptics').impactAsync().catch(() => {}); setHolding(m); } };
  const [editing, setEditing] = useState<GroupMsg | null>(null); const [passing, setPassing] = useState<GroupMsg | null>(null); const before = useRef('');
  const edit = (m: GroupMsg) => { before.current = draft; setAnswering(null); setEditing(m); setDraft(m.body); setTimeout(() => box.current?.focus(), 60); };
  const stopEditing = () => { if (editing) { setEditing(null); setDraft(before.current); before.current = ''; } };
  useEffect(() => { if (!editing) keepDraft(me + ':g' + id, draft); }, [draft, editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const put1 = (id: number, patch: Partial<GroupMsg>) => setD((x) => (x ? { ...x, messages: x.messages.map((y) => (y.id === id ? { ...y, ...patch } : y)) } : x));
  const oops = (e: any) => { toast(e?.message || t('somethingWrong')); load(); };
  const hide = (m: GroupMsg) => { setD((x) => (x ? { ...x, messages: x.messages.filter((y) => y.id !== m.id) } : x)); api(`${path}/hide/${m.id}`, { method: 'POST', token }).catch(oops); };
  const answer = (m: GroupMsg) => { if (m.id > 0) { stopEditing(); setAnswering(m); setTimeout(() => box.current?.focus(), 60); } };
  const react = (m: GroupMsg, emoji: string) => {
    if (m.id < 0) return;
    const off = m.reactions?.find((r) => r.mine)?.emoji === emoji;
    setD((x) => (x ? { ...x, messages: x.messages.map((y) => (y.id === m.id ? { ...y, reactions: [...(y.reactions || []).filter((r) => !r.mine), ...(off ? [] : [{ emoji, mine: true }])] } : y)) } : x));
    api(`${path}/react/${m.id}`, { method: off ? 'DELETE' : 'POST', ...(off ? {} : { body: { emoji } }), token }).catch(() => load());
  };
  const goTo = (mid: number) => { const y = spots.current.get(mid); if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 140), animated: true }); };
  const takeBack = (m: GroupMsg) => { setD((x) => (x ? { ...x, messages: x.messages.filter((y) => y.id !== m.id) } : x)); api(`${path}/message/${m.id}`, { method: 'DELETE', token }).catch((e: any) => { toast(e?.message || t('somethingWrong')); load(); }); };

  const place = lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US';
  const dayOf = (at: string) => { const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5); return days === 0 ? t('todayWord') : days === 1 ? t('yesterdayWord') : new Date(at).toLocaleDateString(place, { day: 'numeric', month: 'short' }); };
  const noteLine = (m: GroupMsg) => groupNote(t, m.note, m.mine, m.by.name, m.body);
  const song = (tid: number | null, mine: boolean) => {
    const x = tid ? catalog.byId(tid) : undefined; if (!x) return null; const ink = mine ? colors.mineText : colors.text;
    return (
      <Press onPress={() => { player.playList([x], x.id); router.push('/player'); }} style={{ flexDirection: dir, alignItems: 'center', gap: 10, minWidth: 200 }}>
        <Cover uri={x.cover} size={40} radius={6} />
        <View style={{ flexShrink: 1, flexGrow: 1 }}><T weight="bold" size={13} numberOfLines={1} style={{ color: ink }}>{x.title}</T><T size={12} numberOfLines={1} style={{ color: ink, opacity: 0.7 }}>{catalog.artistOf(x).name}</T></View>
        <Icon name="play-circle" size={26} color={ink} />
      </Press>
    );
  };
  const rows = useMemo(() => [...(d?.messages || []), ...waiting].map((m, i, all) => {
    const prev = all[i - 1]; const next = all[i + 1];
    const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
    const day = newDay ? <T muted size={12} weight="medium" style={{ alignSelf: 'center', marginTop: i ? 14 : 2, marginBottom: 4 }}>{dayOf(m.at)}</T> : null;
    if (m.note) return <Fragment key={m.id}>{day}<T muted size={12} style={{ alignSelf: 'center', textAlign: 'center', marginVertical: 6, paddingHorizontal: 20 }}>{noteLine(m)}</T></Fragment>;
    const first = newDay || !prev || Boolean(prev.note) || prev.by.id !== m.by.id; const last = !next || Boolean(next.note) || next.by.id !== m.by.id;
    const waveId = Number(((m.body || '').match(/\/wave\?id=(\d+)\s*$/) || [])[1]) || 0;
    const just = Date.parse(m.at) > opened.current - 1500;
    return (
      <Fragment key={m.id < 0 ? 'w' + i : m.id}>
        {day}
        <Animated.View entering={just && (m.id < 0 || !m.mine) ? FadeIn.duration(110) : undefined} onLayout={(e) => { spots.current.set(m.id, e.nativeEvent.layout.y); if (params.at === String(m.id)) { near.current = false; scroll.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 160), animated: false }); } }}
          style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '84%', flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: first ? 10 : 2, opacity: m.id < 0 && m.media ? 0.55 : 1 }}>
          {!m.mine ? <View style={{ width: 28 }}>{last ? <Press onPress={() => router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(m.by.id) } })}><Avatar name={m.by.name} uri={m.by.avatar || undefined} size={28} /></Press> : null}</View> : null}
          <View style={{ flexShrink: 1, gap: 3, alignItems: m.mine ? 'flex-end' : 'flex-start' }}>
            {first && !m.mine ? <T weight="bold" size={12} style={{ color: TONES[m.by.id % TONES.length], paddingHorizontal: 6 }}>{m.by.name}</T> : null}
            <SwipeToReply mine={m.mine} off={m.id < 0} onReply={() => answer(m)} onHeart={() => react(m, '❤️')}>
              {m.media?.kind === 'photo' ? (
                <View style={{ gap: 6 }}>{m.replyTo ? <Quote to={m.replyTo} onPress={() => goTo(m.replyTo!.id)} /> : null}<PhotoBubble url={m.media.url} w={m.media.w} h={m.media.h} onOpen={() => setLooking(m.media!.url)} onLong={() => hold(m)} /></View>
              ) : m.media?.kind === 'poll' ? (
                <PollBubble kind="group" id={id} m={m} onLong={() => hold(m)} />
              ) : m.media?.kind === 'video' ? (
                <View style={{ gap: 6, alignItems: m.mine ? 'flex-end' : 'flex-start' }}>{m.replyTo ? <Quote to={m.replyTo} onPress={() => goTo(m.replyTo!.id)} /> : null}<VideoBubble m={m.media} onOpen={() => { if (player.playing) player.toggle(); setFilm(m.media!.url); }} onLong={() => hold(m)} /></View>
              ) : m.media?.kind === 'sticker' ? (
                <View style={{ gap: 6 }}>{m.replyTo ? <Quote to={m.replyTo} onPress={() => goTo(m.replyTo!.id)} /> : null}<StickerBubble url={m.media.url} w={m.media.w} h={m.media.h} onLong={() => hold(m)} /></View>
              ) : waveId ? <WaveLink id={waveId} /> : (
                <View style={{ gap: 5, alignItems: m.mine ? 'flex-end' : 'flex-start' }}>
                {m.trackId ? <ChatSong id={m.trackId} onLong={() => hold(m)} /> : null}
                {m.body || m.replyTo || m.media ? (
                <Press onLongPress={() => hold(m)} delayLongPress={350} scaleTo={0.98} style={{ gap: 6, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 18, [m.mine ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: last ? 5 : 18, backgroundColor: m.mine ? colors.mine : colors.raised }}>
                  {m.replyTo ? <Quote to={m.replyTo} dark={m.mine} onPress={() => goTo(m.replyTo!.id)} /> : null}
                  {m.media?.kind === 'voice' ? <VoiceBubble url={m.media.url} seconds={m.media.seconds} seed={Math.abs(Math.round(m.id)) % 23} mine={m.mine} /> : null}
                  {m.body ? <><T size={15} style={{ color: m.mine ? colors.mineText : colors.text, writingDirection: 'auto' as any }}>{m.body}</T><Translated text={m.body} link={false} size={15} color={m.mine ? colors.mineText : colors.text} faint={m.mine ? colors.mineText : colors.muted} /></> : null}
                </Press>
                ) : null}
                {m.id > 0 && linkIn(m.body) ? <LinkCard url={linkIn(m.body)} onLong={() => hold(m)} /> : null}
                </View>
              )}
            </SwipeToReply>
            {m.edited || m.starred ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6 }}>{m.starred ? <Icon name="star" size={11} color="#f5b301" /> : null}{m.edited ? <T muted size={11}>{t('editedWord')}</T> : null}</View> : null}
            {m.reactions?.length ? <Reactions list={m.reactions} mine={m.mine} /> : null}
          </View>
        </Animated.View>
      </Fragment>
    );
  }), [d, waiting, colors, lang, catalog.tracks]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = (d?.group.people || []).filter((p) => p.id !== me);

  if (gone) return (
    <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 30 }}>
      <T muted style={{ textAlign: 'center' }}>{t('groupGone')}</T>
      <Press onPress={() => (router.canGoBack() ? router.back() : router.replace('/messages'))}><T weight="bold">{t('back')}</T></Press>
    </View>
  );
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: dir, alignItems: 'center', gap: 12, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/messages'))} label={t('back')} />
        <Press onPress={() => setInfo(true)} style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <GroupFace faces={others} size={38} />
          <View style={{ flex: 1 }}>
            <T weight="bold" size={16} numberOfLines={1}>{d ? groupTitle(d.group, me) : ''}</T>
            <T muted size={12} numberOfLines={1}>{typing ? t('someoneTyping', { name: typing }) : d ? t('peopleN', { n: d.group.people.length }) : ''}</T>
          </View>
        </Press>
        <GlassIcon icon="information-circle-outline" size={40} iconSize={21} onPress={() => setInfo(true)} label={t('groupInfo')} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} ref={scroll} keyboardShouldPersistTaps="handled" scrollEventThrottle={64} contentContainerStyle={{ padding: 14, paddingBottom: 18, flexGrow: 1 }}
        onContentSizeChange={() => { if (near.current) scroll.current?.scrollToEnd({ animated: settled.current }); setTimeout(() => { settled.current = true; }, 500); }}
        onScroll={(e) => { const { contentOffset: o, contentSize: c, layoutMeasurement: l } = e.nativeEvent; const close = o.y + l.height > c.height - 160; near.current = close; setAway(!close && c.height > l.height * 1.4); }}>
        {rows}
      </ScrollView>
      {away ? <Animated.View entering={ZoomIn.duration(160)} exiting={ZoomOut.duration(120)} style={{ position: 'absolute', alignSelf: 'center', bottom: insets.bottom + 74, zIndex: 4 }}><GlassIcon icon="chevron-down" size={40} iconSize={20} onPress={() => { near.current = true; scroll.current?.scrollToEnd({ animated: true }); }} label={t('toNewest')} /></Animated.View> : null}
      <ToastHost />
      <View style={{ padding: 10, paddingBottom: insets.bottom + 10, gap: 8, borderTopWidth: 0.5, borderTopColor: colors.line }}>
        {attach ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 6 }}><View style={{ flex: 1 }}>{song(attach, false)}</View><Press onPress={() => setAttach(null)} hitSlop={8}><Icon name="close" size={20} color={colors.muted} /></Press></View> : null}
        {editing ? <EditingBar body={editing.body} onCancel={stopEditing} /> : null}
        {answering ? (
          <Animated.View entering={FadeIn.duration(110)} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 6 }}>
            <Icon name="arrow-undo" size={17} color={colors.muted} />
            <View style={{ flex: 1 }}><Quote to={{ id: answering.id, mine: answering.mine, gone: false, body: answering.body, trackId: answering.trackId, media: answering.media?.kind || '' }} /></View>
            <Press onPress={() => setAnswering(null)} hitSlop={10}><Icon name="close" size={20} color={colors.muted} /></Press>
          </Animated.View>
        ) : null}
        {since !== null ? <RecordingBar seconds={talked} onCancel={() => hush(false)} onSend={() => hush(true)} /> : (
          <View style={{ flexDirection: dir, alignItems: 'flex-end', gap: 8 }}>
            <GlassIcon icon="add" size={42} iconSize={22} onPress={() => setAdding(true)} label={t('shareSong')} />
            <TextInput ref={box} value={draft} onChangeText={onDraft} placeholder={t('writeMessage')} placeholderTextColor={colors.faint} multiline maxLength={1000}
              style={{ flex: 1, minHeight: 42, maxHeight: 120, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 10, borderRadius: 21, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto' } as any} />
            {draft.trim() || attach ? <Press onPress={send} hitSlop={8} accessibilityLabel={t('sendWord')}><Icon name={editing ? 'checkmark-circle' : 'arrow-up-circle'} size={40} /></Press> : <GlassIcon icon="mic-outline" size={42} iconSize={21} onPress={talk} label={t('voiceNoteWord')} />}
          </View>
        )}
      </View>
      <MenuSheet open={adding} onClose={() => setAdding(false)} items={[
        { icon: 'image-outline', label: t('photosWord'), onPress: () => { setTimeout(() => pickPhotos(), 250); } },
        { icon: 'camera-outline', label: t('cameraWord'), onPress: () => { setTimeout(() => pickPhotos('camera'), 300); } },
        { icon: 'videocam-outline', label: t('videoOne'), onPress: () => { setTimeout(pickVideo, 250); } },
        { icon: 'happy-outline', label: t('stickersWord'), onPress: () => { setTimeout(() => setSticking(true), 300); } },
        { icon: 'musical-notes-outline', label: t('shareSong'), onPress: () => setPicker(true) },
        { icon: 'stats-chart-outline', label: t('pollWord'), onPress: () => { setTimeout(() => setPolling(true), 320); } },
        { icon: 'time-outline', label: t('laterWord'), onPress: () => { setTimeout(() => setLater(true), 320); } },
      ]} />
      <MessageMenu message={holding} onClose={() => setHolding(null)} onReact={(e) => { if (holding) react(holding, e); }} items={holding ? [
        ...messageItems(holding, t, { keep: () => { const x = holding.media!; keepSticker(token, x.path!, x.w, x.h).then(() => toast(t('stickerKept'))).catch((e: any) => toast(e?.message || t('somethingWrong'))); }, answer: () => answer(holding), edit: () => edit(holding), forward: () => setPassing(holding), hide: () => hide(holding), takeBack: () => takeBack(holding), star: () => star(holding), readers: holding.mine ? () => { const m = holding; setTimeout(() => setReaders(m), 320); } : undefined, translate: foreign(holding.body, lang) ? () => { translate(holding.body, lang, token).catch((e: any) => toast(e?.message || t('somethingWrong'))); } : undefined, copied: () => toast(t('copied')) }),
        ...(holding.mine ? [] : [{ icon: 'flag-outline' as const, label: t('reportChat'), danger: true, onPress: () => { api(`${path}/report/${holding.id}`, { method: 'POST', token }).catch(() => {}); toast(t('reportSent')); } }]),
      ] : []} />
      <StickerSheet open={sticking} onClose={() => setSticking(false)} onPick={sendSticker} />
      <ForwardSheet message={passing} group onClose={() => setPassing(null)} />
      <PollSheet open={polling} onClose={() => setPolling(false)} onDone={sendPoll} />
      <LaterSheet kind="group" id={id} open={later} onClose={() => setLater(false)} draft={draft} track={attach} onSaved={() => { setDraft(''); setAttach(null); }} />
      <ReadersSheet m={readers} onClose={() => setReaders(null)} people={d?.group.people || []} read={d?.read || []} me={me} />
      <FilmView url={film} onClose={() => setFilm(null)} />
      <PhotoView url={looking} onClose={() => setLooking(null)} />
      <SongPicker open={picker} onClose={() => setPicker(false)} onPick={(tid) => { setAttach(tid); setPicker(false); }} />
      {d ? <Info open={info} onClose={() => setInfo(false)} page={d} me={me} path={path} token={token} reload={load} /> : null}
    </KeyboardAvoidingView>
  );
}

/** The group's own page: its name, who is in it, mute and leave. */
function Info({ open, onClose, page, me, path, token, reload }: { open: boolean; onClose: () => void; page: GroupPage; me: number; path: string; token: string | null; reload: () => Promise<unknown> }) {
  const { t, colors, font, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const g = page.group;
  const [name, setName] = useState(g.name); const [muted, setMuted] = useState(g.muted); const [timing, setTiming] = useState(false); const [hours, setHours] = useState(page.timer || 0);
  useEffect(() => { setHours(page.timer || 0); }, [page.timer]);
  useEffect(() => { if (open) { setName(g.name); setMuted(g.muted); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (p: string, method: 'POST' | 'DELETE' | 'PATCH', body?: any) => api(path + p, { method, ...(body ? { body } : {}), token }).then(() => { reload(); loadGroups(token); }).catch((e: any) => toast(e?.message || t('somethingWrong')));
  const saveName = () => { if (name.trim() !== g.name) act('', 'PATCH', { name: name.trim() }); };
  const sure = (title: string, yes: string, go: () => void) => Alert.alert(title, undefined, [{ text: t('cancel'), style: 'cancel' }, { text: yes, style: 'destructive', onPress: go }]);
  const line = { flexDirection: dir, alignItems: 'center' as const, gap: 12, paddingHorizontal: 16, paddingVertical: 12 };
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { saveName(); onClose(); }}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={{ flexDirection: dir, alignItems: 'center', padding: 16 }}>
          <T weight="bold" size={18} style={{ flex: 1 }}>{t('groupInfo')}</T>
          <Press onPress={() => { saveName(); onClose(); }} hitSlop={8}><T weight="bold" size={15}>{t('done')}</T></Press>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 40, gap: 18 }}>
          <View style={{ alignItems: 'center', gap: 14 }}>
            <GroupFace faces={g.people.filter((p) => p.id !== me)} size={92} />
            <TextInput value={name} onChangeText={setName} onSubmitEditing={saveName} maxLength={40} placeholder={t('groupName')} placeholderTextColor={colors.faint} returnKeyType="done"
              style={{ alignSelf: 'stretch', height: 46, borderRadius: 14, backgroundColor: colors.raised, color: colors.text, fontFamily: font.bold, fontSize: 16, textAlign: 'center', outlineStyle: 'none' } as any} />
          </View>
          <View style={{ borderRadius: 14, backgroundColor: colors.raised, overflow: 'hidden' }}>
            {([['images-outline', 'sharedHere', ''], ['search', 'searchThisChat', '1']] as const).map(([icon, label, find]) => <Press key={icon} onPress={() => { saveName(); onClose(); setTimeout(() => router.push({ pathname: '/chat-info', params: { group: String(g.id), ...(find ? { find } : {}) } }), 300); }} style={line}><Icon name={icon} size={20} /><T weight="medium" size={15} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{t(label)}</T><Icon name="chevron-forward" size={17} color={colors.muted} flip /></Press>)}
            <View style={line}><Icon name="notifications-off-outline" size={20} /><T weight="medium" size={15} style={{ flex: 1 }}>{t('muteChat')}</T><Switch value={muted} onValueChange={(v) => { setMuted(v); act('/mute', v ? 'POST' : 'DELETE'); }} /></View>
            <Press onPress={() => api<{ code: string }>(path + '/invite', { method: 'POST', token }).then((r) => { const link = 'https://app.lukahere.com/g/' + r.code; Share.share({ message: link, url: link }).catch(() => {}); }).catch((e: any) => toast(e?.message || t('somethingWrong')))} style={line}><Icon name="link-outline" size={20} /><T weight="medium" size={15} style={{ flex: 1 }}>{t('groupLink')}</T></Press>
            <Press onPress={() => setTiming(true)} style={line}><Icon name="timer-outline" size={20} /><T weight="medium" size={15} style={{ flex: 1 }}>{t('timerWord')}</T><T muted size={14}>{timerWord(hours, t)}</T></Press>
            {g.runs ? <Press onPress={() => sure(t('groupLinkOffAsk'), t('groupLinkOff'), () => { act('/invite', 'DELETE'); toast(t('done')); })} style={line}><Icon name="unlink-outline" size={20} /><T weight="medium" size={15} style={{ flex: 1 }}>{t('groupLinkOff')}</T></Press> : null}
            <Press onPress={() => { saveName(); onClose(); setTimeout(() => router.push({ pathname: '/new-message', params: { group: String(g.id), have: g.people.map((p) => p.id).join(',') } }), 300); }} style={line}><Icon name="person-add-outline" size={20} /><T weight="medium" size={15} style={{ flex: 1 }}>{t('addPeople')}</T></Press>
          </View>
          <View style={{ gap: 8 }}>
            <T muted weight="bold" size={12} style={{ paddingHorizontal: 4 }}>{t('peopleN', { n: g.people.length })}</T>
            <View style={{ borderRadius: 14, backgroundColor: colors.raised, overflow: 'hidden' }}>
              {g.people.map((p) => (
                <Press key={p.id} onPress={() => { onClose(); setTimeout(() => router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(p.id) } }), 250); }} style={{ ...line, paddingVertical: 9 }}>
                  <Avatar name={p.name} uri={p.avatar || undefined} size={40} />
                  <View style={{ flex: 1 }}><T weight="bold" size={14} numberOfLines={1}>{p.id === me ? t('youWord') : p.name}</T>{p.id === g.owner ? <T muted size={12}>{t('groupOwner')}</T> : g.admins?.includes(p.id) ? <T muted size={12}>{t('groupAdmin')}</T> : null}</View>
                  {g.mine && p.id !== me ? <Press onPress={() => act('/people/' + p.id, 'PATCH', { admin: !g.admins?.includes(p.id) })} hitSlop={8} accessibilityLabel={t(g.admins?.includes(p.id) ? 'adminOff' : 'adminOn')} style={{ height: 30, paddingHorizontal: 11, borderRadius: 15, backgroundColor: colors.bg, justifyContent: 'center' }}><T weight="bold" size={12}>{t(g.admins?.includes(p.id) ? 'adminOff' : 'adminOn')}</T></Press> : null}
                  {p.id !== me && (g.mine || (g.runs && p.id !== g.owner && !g.admins?.includes(p.id))) ? <Press onPress={() => sure(t('removeFromGroup', { name: p.name }), t('remove'), () => act('/people/' + p.id, 'DELETE'))} hitSlop={8} accessibilityLabel={t('remove')}><Icon name="close" size={19} color={colors.muted} /></Press> : null}
                </Press>
              ))}
            </View>
          </View>
          <Press onPress={() => sure(t('leaveGroupQ'), t('leaveGroup'), () => { api(path + '/leave', { method: 'POST', token }).then(() => { loadGroups(token); onClose(); setTimeout(() => (router.canGoBack() ? router.back() : router.replace('/messages')), 250); }).catch((e: any) => toast(e?.message || t('somethingWrong'))); })} style={{ height: 48, borderRadius: 14, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" size={15} style={{ color: colors.danger }}>{t('leaveGroup')}</T>
          </Press>
        </ScrollView>
        <TimerSheet kind="group" id={g.id} open={timing} onClose={() => setTiming(false)} hours={hours} onSet={setHours} />
        <ToastHost />
      </View>
    </Modal>
  );
}
