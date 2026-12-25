// One conversation (like SoundCloud): messages and shared songs, a "+" to share a song, "Say Hi 👋"
// when it's empty, and a menu to report, block or archive. It shows at once from memory and refreshes
// every two seconds while open.
import { LinkCard, linkIn } from '../components/LinkCard';
import { LaterSheet, OnceBubble, PollBubble, PollSheet, starMessage } from '../components/ChatMore';
import { Translated } from '../components/Translated';
import { foreign, translate } from '../lib/translate';
import { requestRecordingPermissionsAsync, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, View } from 'react-native';
import { MenuSheet, toast, ToastHost } from '../components/WaveSheets';
import Animated, { FadeIn, ZoomIn, ZoomOut, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Cover, Glass, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { stopChatSong } from '../lib/chatSong';
import { ChatSong } from '../components/ChatSong';
import { Streak } from '../components/Streak';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { setOpenLink } from '../lib/notifications';
import { oneWave, type Wave } from '../lib/waves';
import { liveOn, onLive, subscribeLive } from '../lib/live';
import { bringAhead } from '../lib/momentAhead';
import { activeLine, chatNow, inboxNow, loadInbox, refreshUnread, setChat, setInbox, withWaiting, type Conversation, type Msg, type StoryRef } from '../lib/social';
import { handStories, oneStory, storiesOf } from '../lib/stories';
import { ChatBar } from '../components/ChatBar';
import { RequestBar } from '../components/RequestBar';
import { isMade, MomentView, type Made, type Run } from '../components/ChatMoment';
import { onLanded, useGoing } from '../lib/chatMoment';
import { EditingBar, messageItems, MessageMenu, PhotoBubble, PhotoView, VideoBubble, FilmView, Quote, Reactions, RecordingBar, SwipeToReply, VoiceBubble } from '../components/MessageParts';
import { ForwardSheet, SongPicker, WaveLink } from '../components/ChatParts';
import { put } from '../lib/waveUpload';
import { draftOf, keepDraft } from '../lib/drafts';
import { pickChatVideo, sendChatVideo, type ChatVideo } from '../lib/chatVideo';
import { keepSticker, StickerBubble, StickerSheet, type Sticker } from '../components/Stickers';
import { STORY_GRADIENT } from '../components/StoryLayers';
import { ink } from '../lib/themes';


export default function Chat() {
  const { id, track, at: foundAt, photo } = useLocalSearchParams<{ id: string; /** Opened from the camera beside a chat: straight to choosing a photo. */ photo?: string; track?: string; /** A line found by searching: the chat opens there. */ at?: string }>();
  // No banner for this chat's own new messages while it's open.
  useFocusEffect(useCallback(() => { setOpenLink(`/chat?id=${id}`); return () => setOpenLink(''); }, [id]));
  const other = Number(id);
  const { t, colors, font, rtl, lang } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  // What the list already knows about this person, so the header is right from the first frame.
  const known = chatNow(other) || { person: inboxNow()?.find((x) => x.person.id === other)?.person || null, messages: [], blocked: false, blockedBy: false };
  const [convo, setConvo] = useState<Conversation>(known);
  const [loaded, setLoaded] = useState(Boolean(chatNow(other)));
  const [draft, setDraft] = useState(() => draftOf((account.listener?.id || 0) + ':p' + other));
  const [attach, setAttach] = useState<number | null>(track ? Number(track) : null);
  const [picker, setPicker] = useState(false);
  const [adding, setAdding] = useState(false);
  const scroll = useRef<any>(null);
  // Reading further up: a new message doesn't pull you down; a button takes you back to the end.
  const near = useRef(true); const settled = useRef(false);
  const [away, setAway] = useState(false);
  const opened = useRef(Date.now());
  // A long press on a message: emoji, answer, copy, take back. Answering shows the message over the box.
  const [holding, setHolding] = useState<Msg | null>(null);
  const [answering, setAnswering] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [passing, setPassing] = useState<Msg | null>(null);
  const [looking, setLooking] = useState<string | null>(null); const [film, setFilm] = useState<string | null>(null); const [made, setMade] = useState<Run | null>(null);
  const [lit, setLit] = useState(0);
  const box = useRef<any>(null); const spots = useRef(new Map<number, number>());
  /** From them: who it's from and a place to answer. Your own is only shown. */
  const watch = (m: Msg, x: Made, once?: boolean): Run => ({ person: m.mine || convoRef.current.request ? null : person, shots: [{ id: m.id, at: m.at, once, made: x }], round: !once });
  const bodyMenu = (m: Msg) => { if (m.id < 0 || convoRef.current.request) return; if (Platform.OS !== 'web') require('expo-haptics').impactAsync().catch(() => {}); setHolding(m); };
  const answer = (m: Msg) => { if (m.id < 0) return; stopEditing(); setAnswering(m); setTimeout(() => box.current?.focus(), 60); };
  const goTo = (id: number) => { const y = spots.current.get(id); if (y === undefined) return; scroll.current?.scrollTo({ y: Math.max(0, y - 140), animated: true }); setLit(id); setTimeout(() => setLit(0), 1400); };
  const react = (m: Msg, emoji: string) => {
    if (m.id < 0) return;
    const had = m.reactions?.find((r) => r.mine)?.emoji; const off = had === emoji;
    update({ ...convoRef.current, messages: convoRef.current.messages.map((x) => (x.id === m.id ? { ...x, reactions: [...(x.reactions || []).filter((r) => !r.mine), ...(off ? [] : [{ emoji, mine: true }])] } : x)) });
    api(`/api/app/s/message/${m.id}/react`, { method: off ? 'DELETE' : 'POST', ...(off ? {} : { body: { emoji } }), token: account.token }).catch(() => load());
  };
  // Changing what was said: the words go back in the box; sending puts them in place.
  const before = useRef('');
  const edit = (m: Msg) => { before.current = draft; setAnswering(null); setEditing(m); setDraft(m.body); setTimeout(() => box.current?.focus(), 60); };
  const stopEditing = () => { if (editing) { setEditing(null); setDraft(before.current); before.current = ''; } };
  useEffect(() => { if (!editing) keepDraft((account.listener?.id || 0) + ':p' + other, draft); }, [draft, editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (m: Msg, body: string) => {
    if (body === m.body) return;
    update({ ...convoRef.current, messages: convoRef.current.messages.map((x) => (x.id === m.id ? { ...x, body, edited: true } : x)) });
    api(`/api/app/s/message/${m.id}`, { method: 'PATCH', body: { body }, token: account.token }).then(() => loadInbox()).catch((e: any) => { toast(e?.message || t('somethingWrong')); load(); });
  };
  const hide = (m: Msg) => {
    update({ ...convoRef.current, messages: convoRef.current.messages.filter((x) => x.id !== m.id) });
    api(`/api/app/s/message/${m.id}/hide`, { method: 'POST', token: account.token }).then(() => loadInbox()).catch(() => load());
  };
  const takeBack = (m: Msg) => {
    update({ ...convoRef.current, messages: convoRef.current.messages.filter((x) => x.id !== m.id) });
    api(`/api/app/s/message/${m.id}`, { method: 'DELETE', token: account.token }).then(() => loadInbox()).catch((e: any) => { toast(e?.message || t('somethingWrong')); load(); });
  };
  const pending = useRef(0);
  const convoRef = useRef(convo); convoRef.current = convo;
  const update = (next: Conversation) => { convoRef.current = next; setChat(other, next); setConvo(next); };
  // How many messages back are read (more when you reach the top, or open one that's older).
  const far = useRef(200); const [deeper, setDeeper] = useState(false);
  const load: () => Promise<void> = useCallback(() => api<Conversation>(`/api/app/s/messages/${other}` + (far.current > 200 ? '?n=' + far.current : ''), { token: account.token }).then((r) => {
    setDeeper(r.messages.length >= far.current * 0.9 && far.current < 1000);
    // A line found by searching that's further back than this page.
    if (foundAt && far.current < 1000 && r.messages.length > 150 && !r.messages.some((m) => String(m.id) === foundAt)) { far.current = 1000; setTimeout(() => load(), 0); }
    if (pending.current) return; // a message on its way: keep it on screen until it lands
    update(withWaiting(other, r)); setLoaded(true); refreshUnread();
    // The camera's photos and videos of this chat come onto the phone before they're touched.
    if (!r.request) bringAhead(other, r.messages.filter((m) => !m.mine && (m.media?.once ? !m.media.opened : isMade(m.media) && ['photo', 'video'].includes(m.media!.kind))).slice(-5).reverse(), account.token).catch(() => {});
  }).catch(() => setLoaded(true)), [other, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // New messages, "Seen" and typing come live the moment they happen; the chat also checks every
  // 2 seconds when the live connection is down (every 20 when it is up, just in case).
  const live = useSyncExternalStore(subscribeLive, liveOn, liveOn);
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { load(); const timer = setInterval(load, live ? 20000 : 2000); return () => clearInterval(timer); }, [load, live]);
  useEffect(() => onLive((note) => {
    if (note.t === 'typing' && note.from === other) {
      setTyping(true);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 4500);
      return;
    }
    if (note.t === 'message' && (note.from === other || note.to === other)) { if (note.from === other) setTyping(false); load(); }
    if (note.t === 'seen' && note.by === other) load();
  }), [other, load]);
  useEffect(() => () => { if (typingTimer.current) clearTimeout(typingTimer.current); }, []);
  // Telling them you're typing: at most once every 3 seconds, nothing is stored.
  const toldTyping = useRef(0);
  const onDraft = (next: string) => {
    setDraft(next);
    const now = Date.now();
    if (next.trim() && now - toldTyping.current > 3000 && account.token) {
      toldTyping.current = now;
      api(`/api/app/s/messages/${other}/typing`, { method: 'POST', token: account.token }).catch(() => {});
    }
  };

  const send = async (text?: string) => {
    const body = (text ?? draft).trim();
    if (text === undefined && editing) { const m = editing; if (!body) return; stopEditing(); change(m, body); return; }
    if (!body && !attach) return;
    if (text === undefined) setDraft('');
    const trackId = text === undefined ? attach : null;
    if (text === undefined) setAttach(null);
    const to = text === undefined ? answering : null; setAnswering(null);
    const mine: Msg = { id: -Date.now(), mine: true, body, trackId, at: new Date().toISOString(), ...(to ? { replyTo: { id: to.id, mine: to.mine, gone: false, body: to.body, trackId: to.trackId, media: to.media?.kind || '' } } : {}) };
    near.current = true;
    update({ ...convo, messages: [...convo.messages, mine] });
    // The conversation goes to the top of Messages straight away.
    const list = inboxNow();
    if (list && convo.person) setInbox([{ person: convo.person, body: body || '🎵', trackId, at: mine.at, mine: true, unread: 0 }, ...list.filter((x) => x.person.id !== other)]);
    pending.current += 1;
    // With no connection it waits on the phone (and shows here as on its way) until it can go.
    let queued = false;
    try { queued = Boolean((await api<any>(`/api/app/s/messages/${other}`, { method: 'POST', body: { body, track_id: trackId, ...(to ? { reply_to: to.id } : {}) }, token: account.token }))?.queued); }
    catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
    finally { pending.current -= 1; }
    if (queued) return;
    load(); loadInbox();
  };

  // Photos and voice notes: they show at once from the phone, faded, until they're up.
  const [rising, setRising] = useState<Msg[]>([]);
  // What was made in the camera goes up by itself; shown here until it's in.
  const going = useGoing(other, false); useEffect(() => onLanded(other, false, async () => { near.current = true; await load(); loadInbox(); }), [other, load]);
  const toCamera = () => { stopChatSong(); router.push({ pathname: '/story-create', params: { chat: String(other), name: person?.name || '', face: person?.avatar || '' } }); };
  const sendFile = async (file: { uri: string; kind: 'photo' | 'voice'; w?: number; h?: number; seconds?: number }) => {
    const mine: Msg = { id: -Date.now() - Math.random(), mine: true, body: '', trackId: null, at: new Date().toISOString(), media: { kind: file.kind, url: file.uri, w: file.w || 0, h: file.h || 0, seconds: file.seconds || 0 } };
    near.current = true; setRising((l) => [...l, mine]);
    const to = answering; setAnswering(null);
    try {
      const photo = file.kind === 'photo';
      const slot = await api<{ url: string; path: string }>('/api/app/s/message-upload', { method: 'POST', body: { ext: photo ? 'jpg' : 'm4a' }, token: account.token });
      await put(slot.url, { uri: file.uri, type: photo ? 'image/jpeg' : 'audio/mp4' }, () => {});
      await api(`/api/app/s/messages/${other}`, { method: 'POST', body: { body: '', media: { kind: file.kind, path: slot.path, w: file.w, h: file.h, seconds: file.seconds }, ...(to ? { reply_to: to.id } : {}) }, token: account.token });
      await load();
    } catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
    setRising((l) => l.filter((x) => x.id !== mine.id)); loadInbox();
  };
  useEffect(() => { if (!photo) return; const w = setTimeout(() => { pickPhotos(); }, 450); return () => clearTimeout(w); }, [photo]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sticking, setSticking] = useState(false);
  const sendSticker = async (st: Sticker) => {
    const mine: Msg = { id: -Date.now() - Math.random(), mine: true, body: '', trackId: null, at: new Date().toISOString(), media: { kind: 'sticker', url: st.url, w: st.width, h: st.height, seconds: 0 } };
    near.current = true; setRising((l) => [...l, mine]); const to = answering; setAnswering(null);
    try { await api(`/api/app/s/messages/${other}`, { method: 'POST', body: { body: '', media: { kind: 'sticker', path: st.path }, ...(to ? { reply_to: to.id } : {}) }, token: account.token }); await load(); }
    catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
    setRising((l) => l.filter((x) => x.id !== mine.id)); loadInbox();
  };
  const pickVideo = async () => {
    let v: ChatVideo | null = null; try { v = await pickChatVideo(t('videoTooHeavy')); } catch (problem: any) { toast(problem?.message || t('somethingWrong')); } if (!v) return;
    const mine: Msg = { id: -Date.now() - Math.random(), mine: true, body: '', trackId: null, at: new Date().toISOString(), media: { kind: 'video', url: v.uri, poster: v.poster, w: v.w, h: v.h, seconds: v.seconds } };
    near.current = true; setRising((l) => [...l, mine]); const to = answering; setAnswering(null);
    try { const media = await sendChatVideo(v, account.token); await api(`/api/app/s/messages/${other}`, { method: 'POST', body: { body: '', media, ...(to ? { reply_to: to.id } : {}) }, token: account.token }); await load(); }
    catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
    setRising((l) => l.filter((x) => x.id !== mine.id)); loadInbox();
  };
  const [polling, setPolling] = useState(false); const [later, setLater] = useState(false);
  const sendPoll = async (p: { question: string; options: string[] }) => {
    const mine: Msg = { id: -Date.now() - Math.random(), mine: true, body: '', trackId: null, at: new Date().toISOString(), media: { kind: 'poll', url: '', w: 0, h: 0, seconds: 0, ...p, results: p.options.map(() => 0), total: 0, voted: null } };
    near.current = true; setRising((l) => [...l, mine]);
    try { await api(`/api/app/s/messages/${other}`, { method: 'POST', body: { body: '', media: { kind: 'poll', ...p } }, token: account.token }); await load(); } catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
    setRising((l) => l.filter((x) => x.id !== mine.id)); loadInbox();
  };
  const star = (m: Msg) => { update({ ...convoRef.current, messages: convoRef.current.messages.map((x) => (x.id === m.id ? { ...x, starred: !m.starred } : x)) }); starMessage('chat', other, m, account.token).then(() => toast(t(m.starred ? 'unstarred' : 'starredNow'))).catch(() => load()); };
  const pickPhotos = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 5, orderedSelection: true, quality: 0.9 } as any);
    if (r.canceled || !r.assets?.length) return;
    for (const a of r.assets.slice(0, 5)) {
      let out = { uri: a.uri, width: a.width || 0, height: a.height || 0 };
      try { const IM = require('expo-image-manipulator'); out = await IM.manipulateAsync(a.uri, (a.width || 0) > 1600 ? [{ resize: { width: 1600 } }] : [], { compress: 0.82, format: IM.SaveFormat.JPEG }); } catch { /* as it is */ }
      await sendFile({ uri: out.uri, kind: 'photo', w: out.width, h: out.height });
    }
  };
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [talkSince, setTalkSince] = useState<number | null>(null); const [talked, setTalked] = useState(0);
  const startTalking = async () => {
    try {
      if (!(await requestRecordingPermissionsAsync()).granted) { toast(t('micAccess')); return; }
      stopChatSong(); if (player.playing) player.toggle();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync(); recorder.record(); setTalked(0); setTalkSince(Date.now());
    } catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
  };
  const stopTalking = async (keep: boolean) => {
    const seconds = talkSince ? (Date.now() - talkSince) / 1000 : 0; setTalkSince(null);
    try { await recorder.stop(); } catch { /* not recording */ }
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    if (keep && recorder.uri && seconds > 0.8) sendFile({ uri: recorder.uri, kind: 'voice', seconds: Math.min(180, Math.round(seconds * 10) / 10) });
  };
  const stopRef = useRef(stopTalking); stopRef.current = stopTalking; const talkingNow = useRef(false); talkingNow.current = talkSince !== null;
  useEffect(() => { if (talkSince === null) return; const timer = setInterval(() => { const s = (Date.now() - talkSince) / 1000; setTalked(s); if (s >= 180) stopRef.current(true); }, 250); return () => clearInterval(timer); }, [talkSince]);
  useEffect(() => () => { if (talkingNow.current) stopRef.current(false); }, []);
  const unblock = () => { update({ ...convo, blocked: false }); api(`/api/app/s/messages/${other}/block`, { method: 'DELETE', token: account.token }).catch(() => {});   };

  const song = (tid: number | null, mine?: boolean) => {
    const x = tid ? catalog.byId(tid) : undefined;
    if (!x) return null;
    return (
      <Press onPress={() => { player.playList([x], x.id); router.push('/player'); }} style={{ flexDirection: dir, alignItems: 'center', gap: 10, padding: 8, borderRadius: 12, backgroundColor: mine ? 'rgba(0,0,0,0.08)' : 'rgba(127,127,127,0.18)' }}>
        <Cover uri={x.cover} size={40} radius={6} />
        <View style={{ flex: 1 }}><T weight="bold" size={13} numberOfLines={1} style={mine ? { color: colors.mineText } : undefined}>{x.title}</T><T size={12} numberOfLines={1} style={{ color: mine ? colors.mineText : colors.muted, opacity: mine ? 0.7 : 1 }}>{catalog.artistOf(x).name}</T></View>
        <Icon name="play-circle" size={26} color={mine ? colors.mineText : undefined} />
      </Press>
    );
  };

  const dayOf = (at: string) => {
    const d = new Date(at); const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5); const ar = lang === 'ar'; const place = ar ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US';
    const time = d.toLocaleTimeString(place, { hour: 'numeric', minute: '2-digit' });
    return (days === 0 ? t('todayWord') : days === 1 ? t('yesterdayWord') : days < 7 ? d.toLocaleDateString(place, { weekday: 'long' }) : d.toLocaleDateString(place, { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) })) + ' · ' + time;
  };
  const person = convo.person;
  const shut = convo.blocked || convo.blockedBy;
  const [shown, setShown] = useState<number[]>([]);
  // Drawn again only when the messages change, not with every letter typed.
  const rows = useMemo(() => [...convo.messages, ...rising, ...going].map((m, i, all) => {
          // Safe mode: a link from someone you don't follow stays covered until you tap it.
          // A wave sent from its share sheet shows as the wave itself (like TikTok), never covered.
          const waveId = Number(((m.body || '').match(/\/wave\?id=(\d+)\s*$/) || [])[1]) || 0;
          const covered = !waveId && !m.mine && convo.safeMode !== false && !convo.trusted && /(https?:\/\/|www\.)/i.test(m.body || '') && !shown.includes(m.id);
          const last = i === all.length - 1;
          // A reaction to a story is just the emoji, big (like Instagram).
          const bigEmoji = m.story?.kind === 'react';
          // The day over the first message of each day; messages in a row from the same person sit close.
          const prev = all[i - 1]; const next = all[i + 1];
          const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
          const joined = Boolean(prev && prev.mine === m.mine && !newDay && Date.parse(m.at) - Date.parse(prev.at) < 5 * 6e4);
          const joins = Boolean(next && next.mine === m.mine && Date.parse(next.at) - Date.parse(m.at) < 5 * 6e4);
          const just = Date.parse(m.at) > opened.current - 1500;
          return (
            <Fragment key={m.id < 0 ? 'w' + (m.media ? m.id : m.body) + i : m.id}>
            {newDay ? <T muted size={12} weight="medium" style={{ alignSelf: 'center', marginTop: i ? 14 : 2, marginBottom: 4 }}>{dayOf(m.at)}</T> : null}
            <Animated.View entering={just && (m.id < 0 || !m.mine) ? FadeIn.duration(110) : undefined} onLayout={(e) => { spots.current.set(m.id, e.nativeEvent.layout.y); if (foundAt === String(m.id)) scroll.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 160), animated: false }); }}
              style={{ transform: [{ scale: lit === m.id ? 1.04 : 1 }], alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '80%', gap: 4, opacity: m.id < 0 && m.media ? 0.55 : 1, marginTop: joined && !prev?.reactions?.length ? -5 : 0, alignItems: m.mine ? 'flex-end' : 'flex-start' }}>
              {m.story ? <StoryAbout s={m.story} mine={m.mine} emoji={bigEmoji ? m.body : ''} /> : null}
              <SwipeToReply mine={m.mine} off={m.id < 0 || shut} onReply={() => answer(m)} onHeart={() => react(m, '❤️')}>
              {m.media?.once ? (
                <OnceBubble id={other} m={m} onShow={(x) => { if (player.playing) player.toggle(); setMade(watch(m, x, true)); }} onLong={() => bodyMenu(m)} />
              ) : m.media?.kind === 'photo' ? (
                <View style={{ gap: 6, alignItems: m.mine ? 'flex-end' : 'flex-start' }}>{m.replyTo ? <Quote to={m.replyTo} onPress={() => goTo(m.replyTo!.id)} /> : null}<PhotoBubble url={m.media.url} w={m.media.w} h={m.media.h} onOpen={() => (isMade(m.media) ? setMade(watch(m, m.media!)) : setLooking(m.media!.url))} onLong={() => bodyMenu(m)} /></View>
              ) : m.media?.kind === 'poll' ? (
                <PollBubble kind="chat" id={other} m={m} onLong={() => bodyMenu(m)} />
              ) : m.media?.kind === 'video' ? (
                <View style={{ gap: 6, alignItems: m.mine ? 'flex-end' : 'flex-start' }}>{m.replyTo ? <Quote to={m.replyTo} onPress={() => goTo(m.replyTo!.id)} /> : null}<VideoBubble m={m.media} onOpen={() => { if (player.playing) player.toggle(); if (isMade(m.media)) setMade(watch(m, m.media!)); else setFilm(m.media!.url); }} onLong={() => bodyMenu(m)} /></View>
              ) : m.media?.kind === 'sticker' ? (
                <View style={{ gap: 6, alignItems: m.mine ? 'flex-end' : 'flex-start' }}>{m.replyTo ? <Quote to={m.replyTo} onPress={() => goTo(m.replyTo!.id)} /> : null}<StickerBubble url={m.media.url} w={m.media.w} h={m.media.h} onLong={() => bodyMenu(m)} /></View>
              ) : bigEmoji ? <T size={44} style={{ lineHeight: 54 }}>{m.body}</T> : (
              <View style={{ gap: 5, alignItems: m.mine ? 'flex-end' : 'flex-start' }}>
              {m.trackId ? <ChatSong id={m.trackId} onLong={() => bodyMenu(m)} /> : null}
              {m.body || m.replyTo || m.media ? (
              <Press onLongPress={() => bodyMenu(m)} delayLongPress={350} scaleTo={0.98} style={{ gap: 6, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 18, [m.mine ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: joins ? 6 : 18, [m.mine ? 'borderTopRightRadius' : 'borderTopLeftRadius']: joined ? 6 : 18, backgroundColor: m.mine ? colors.mine : colors.raised, opacity: m.id < 0 ? 0.75 : 1, ...(foundAt === String(m.id) ? { borderWidth: 2, borderColor: colors.solidInk } : {}) }}>
                {m.replyTo ? <Quote to={m.replyTo} dark={m.mine} onPress={() => goTo(m.replyTo!.id)} /> : null}
                {m.media?.kind === 'voice' ? <VoiceBubble url={m.media.url} seconds={m.media.seconds} seed={Math.abs(Math.round(m.id)) % 23} mine={m.mine} /> : null}
                {covered ? (
                  <Press onPress={() => setShown((x) => [...x, m.id])} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Icon name="eye-off-outline" size={16} />
                    <T size={14} muted>{t('safeModeHidden')}</T>
                  </Press>
                ) : waveId ? <WaveLink id={waveId} /> : m.body ? <><T size={15} style={{ color: m.mine ? colors.mineText : colors.text, writingDirection: 'auto' as any }}>{m.body}</T><Translated text={m.body} link={false} size={15} color={m.mine ? colors.mineText : colors.text} faint={m.mine ? colors.mineText : colors.muted} /></> : null}
              </Press>
              ) : null}
              {m.id > 0 && !covered && !waveId && linkIn(m.body) ? <LinkCard url={linkIn(m.body)} onLong={() => bodyMenu(m)} /> : null}
              </View>
              )}
              </SwipeToReply>
              {m.edited || m.starred ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>{m.starred ? <Icon name="star" size={11} color="#f5b301" /> : null}{m.edited ? <T muted size={11}>{t('editedWord')}</T> : null}</View> : null}
              {m.reactions?.length ? <Reactions list={m.reactions} mine={m.mine} /> : null}
              {last && m.mine && convo.seenAt ? <T muted size={11} style={{ alignSelf: 'flex-end' }}>{t('seen')}</T> : null}
            </Animated.View>
            </Fragment>
          );
        }), [convo, rising, going, lit, shown, shut, colors, lang, foundAt]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: dir, alignItems: 'center', gap: 12, borderBottomWidth: 0.5, borderBottomColor: colors.line, zIndex: 3 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <Press onPress={() => person && router.push({ pathname: '/wave-profile', params: person.artistId ? { kind: 'artist', id: String(person.artistId) } : { kind: 'person', id: String(person.id) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 10, flex: 1 }}>
          <Avatar name={person?.name || ''} uri={person?.avatar || undefined} size={36} />
          <View style={{ flexShrink: 1 }}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
              <T weight="bold" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{person?.name}</T>
              {person?.verified ? <VerifiedBadge of={person} tone={person?.verified} size={14} owner={person.owner} /> : null}
              <Streak s={convo.streak} name={person?.name || ''} size={15} />
            </View>
            {typing && !shut ? <T weight="bold" size={12} style={{ color: ink(colors, '#30a14e'), textAlign: rtl ? 'right' : 'left' }}>{t('typingWord')}</T> : activeLine(convo.active, t) ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>{convo.active?.now ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#30d158' }} /> : null}<T muted size={12}>{activeLine(convo.active, t)}</T></View> : null}
          </View>
        </Press>
        <GlassIcon icon="ellipsis-horizontal" size={40} iconSize={19} onPress={() => router.push({ pathname: '/chat-info', params: { id: String(other) } })} label={t('moreOptions')} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} ref={scroll} onContentSizeChange={() => { if (!foundAt && near.current) scroll.current?.scrollToEnd({ animated: settled.current }); }} onLayout={() => { setTimeout(() => { settled.current = true; }, 900); }} scrollEventThrottle={64}
        onScroll={(e) => { const { contentOffset: o, contentSize: c, layoutMeasurement: l } = e.nativeEvent; const close = o.y + l.height > c.height - 160; near.current = close; setAway(!close && c.height > l.height * 1.5); }} contentContainerStyle={{ padding: 16, gap: 8, flexGrow: 1 }}>
        {loaded && !convo.messages.length && !shut ? (
          <View style={{ gap: 8, marginTop: 6 }}>
            <T weight="bold" size={16}>{t('noMessagesHere')}</T>
            <T muted size={14}>{t('startHistory')}</T>
            <Press onPress={() => send(t('hiWord'))} scaleTo={0.94} style={{ alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 16, height: 38, borderRadius: 19, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={14}>{t('sayHi')}</T>
            </Press>
          </View>
        ) : null}
        {deeper ? <Press onPress={() => { near.current = false; far.current = Math.min(1000, far.current + 400); load(); }} style={{ alignSelf: 'center', height: 34, paddingHorizontal: 18, borderRadius: 17, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={13}>{t('olderMessages')}</T></Press> : null}
        {rows}
        {typing && !shut ? <TypingBubble /> : null}
      </ScrollView>
      {away ? (
        <Animated.View entering={ZoomIn.duration(160)} exiting={ZoomOut.duration(120)} style={{ position: 'absolute', alignSelf: 'center', bottom: insets.bottom + 74, zIndex: 4 }}>
          <GlassIcon icon="chevron-down" size={40} iconSize={20} onPress={() => { near.current = true; scroll.current?.scrollToEnd({ animated: true }); }} label={t('toNewest')} />
        </Animated.View>
      ) : null}
      <ToastHost />

      <View style={{ padding: 10, paddingBottom: insets.bottom + 10, gap: 8, borderTopWidth: 0.5, borderTopColor: colors.line }}>
        {shut ? (
          <View style={{ gap: 10, paddingVertical: 6 }}>
            <T muted size={13} style={{ textAlign: 'center' }}>{convo.blocked ? t('youBlocked') : t('accountGone')}</T>
            {convo.blocked ? (
              <Press onPress={unblock} style={{ height: 42, borderRadius: 21, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={14}>{t('unblockChat')}</T>
              </Press>
            ) : null}
          </View>
        ) : convo.request ? <RequestBar id={other} name={person?.name || ''} token={account.token} onTaken={() => { update({ ...convoRef.current, request: undefined }); setTimeout(load, 500); }} /> : (
          <>
            {attach ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}><View style={{ flex: 1 }}>{song(attach)}</View><Press onPress={() => setAttach(null)} hitSlop={8}><Icon name="close" size={20} /></Press></View> : null}
            {editing ? <EditingBar body={editing.body} onCancel={stopEditing} /> : null}
            {answering ? (
              <Animated.View entering={FadeIn.duration(110)} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 6 }}>
                <Icon name="arrow-undo" size={17} color={colors.muted} />
                <View style={{ flex: 1 }}><Quote to={{ id: answering.id, mine: answering.mine, gone: false, body: answering.body, trackId: answering.trackId, media: answering.media?.kind || '' }} /></View>
                <Press onPress={() => setAnswering(null)} hitSlop={10}><Icon name="close" size={20} color={colors.muted} /></Press>
              </Animated.View>
            ) : null}
            {talkSince !== null ? <RecordingBar seconds={talked} onCancel={() => stopTalking(false)} onSend={() => stopTalking(true)} /> :
            <ChatBar box={box} value={draft} onChange={onDraft} ready={Boolean(draft.trim() || attach)} editing={Boolean(editing)} onSend={() => send()} onCamera={toCamera} onTalk={startTalking} onPhotos={() => pickPhotos()} onStickers={() => setSticking(true)} onMore={() => setAdding(true)} />}
          </>
        )}
      </View>

      <MenuSheet open={adding} onClose={() => setAdding(false)} items={[
        { icon: 'videocam-outline', label: t('videoOne'), onPress: () => { setTimeout(pickVideo, 250); } },
        { icon: 'musical-notes-outline', label: t('shareSong'), onPress: () => setPicker(true) },
        { icon: 'stats-chart-outline', label: t('pollWord'), onPress: () => { setTimeout(() => setPolling(true), 320); } },
        { icon: 'time-outline', label: t('laterWord'), onPress: () => { setTimeout(() => setLater(true), 320); } },
      ]} />
      <MessageMenu message={holding} onClose={() => setHolding(null)} onReact={(e) => { if (holding) react(holding, e); }} items={holding ? messageItems(holding, t, { keep: () => { const x = holding.media!; keepSticker(account.token, x.path!, x.w, x.h).then(() => toast(t('stickerKept'))).catch((e: any) => toast(e?.message || t('somethingWrong'))); }, answer: () => answer(holding), edit: () => edit(holding), forward: () => setPassing(holding), hide: () => hide(holding), takeBack: () => takeBack(holding), star: () => star(holding), translate: foreign(holding.body, lang) ? () => { translate(holding.body, lang, account.token).catch((e: any) => toast(e?.message || t('somethingWrong'))); } : undefined, copied: () => toast(t('copied')) }) : []} />
      <StickerSheet open={sticking} onClose={() => setSticking(false)} onPick={sendSticker} />
      <ForwardSheet message={passing} onClose={() => setPassing(null)} />
      <PollSheet open={polling} onClose={() => setPolling(false)} onDone={sendPoll} />
      <LaterSheet kind="chat" id={other} open={later} onClose={() => setLater(false)} draft={draft} track={attach} onSaved={() => { setDraft(''); setAttach(null); }} />
      <MomentView run={made} onClose={() => { setMade(null); load(); }} onCamera={toCamera} />
      <FilmView url={film} onClose={() => setFilm(null)} />
      <PhotoView url={looking} onClose={() => setLooking(null)} />
      <SongPicker open={picker} onClose={() => setPicker(false)} onPick={(tid) => { setAttach(tid); setPicker(false); }} />
    </KeyboardAvoidingView>
  );
}

/** A wave sent in a message: its cover with who made it; a tap opens it. */
/** Which story a message was about: who it was to, the story itself (tap to watch it, while it's
 *  there), or the question that was answered. */
function StoryAbout({ s, mine, emoji }: { s: StoryRef; mine: boolean; emoji: string }) {
  const { t, colors } = useSettings();
  const account = useAccount();
  const [opening, setOpening] = useState(false);
  const label = s.kind === 'share' ? (mine ? t('youSentStory') : t('sentYouStory'))
    : s.kind === 'react' ? (mine ? t('youReactedStory', { e: emoji }) : t('reactedYourStory', { e: emoji }))
    : s.kind === 'answer' ? (mine ? t('youAnswered') : t('answeredYourQuestion'))
      : mine ? t('youRepliedStory') : t('repliedYourStory');
  const watch = async () => {
    if (!s.id || !s.owner || opening) return;
    setOpening(true);
    // Just that story (it may be one sent to you only, not on their tray).
    const g = await oneStory(s.id, account.token).catch(() => null) || (await storiesOf(s.owner.kind, s.owner.id, account.token)).find((x) => x.stories.some((y) => y.id === s.id));
    setOpening(false);
    if (!g) { Alert.alert(t('storyUnavailable')); return; }
    handStories([g]);
    router.push({ pathname: '/story', params: { key: g.key, from: 'profile', start: String(s.id) } });
  };
  return (
    <View style={{ gap: 6, alignItems: mine ? 'flex-end' : 'flex-start' }}>
      <T muted size={12}>{label}</T>
      {s.kind === 'answer' && s.prompt ? (
        <LinearGradient colors={[...STORY_GRADIENT]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ maxWidth: 220, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 }}>
          <T weight="bold" size={14} style={{ color: '#fff', textAlign: 'center' }}>{s.prompt}</T>
        </LinearGradient>
      ) : null}
      {s.kind !== 'answer' ? (s.id ? (
        <View style={{ flexDirection: mine ? 'row' : 'row-reverse', gap: 8, alignItems: 'stretch' }}>
          <Press onPress={watch} scaleTo={0.96} accessibilityLabel={t('watchStory')} style={{ width: 112, height: 199, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.raised }}>
            {s.poster ? <Image source={{ uri: s.poster }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" /> : (
              // A video story without a cover: a tile to tap and watch it.
              <LinearGradient colors={['#2a2a2e', '#121214']} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={s.video ? 'play' : 'image-outline'} size={30} color="#fff" />
              </LinearGradient>
            )}
            {opening ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.3)' }} /> : null}
          </Press>
          <View style={{ width: 3, borderRadius: 2, backgroundColor: colors.line }} />
        </View>
      ) : (
        <View style={{ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: colors.line }}>
          <T muted size={12}>{t('storyUnavailable')}</T>
        </View>
      )) : null}
    </View>
  );
}


// Three dots rising one after another, like Instagram's "typing" bubble.
function TypingBubble() {
  const { colors, t } = useSettings();
  return (
    <View accessibilityLabel={t('typingNow')} style={{ alignSelf: 'flex-start', flexDirection: 'row', gap: 4, paddingHorizontal: 14, paddingVertical: 13, borderRadius: 16, backgroundColor: colors.raised }}>
      {[0, 1, 2].map((i) => <TypingDot key={i} delay={i * 160} color={colors.muted} />)}
    </View>
  );
}
function TypingDot({ delay, color }: { delay: number; color: string }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(delay, withRepeat(withSequence(withTiming(-4, { duration: 260 }), withTiming(0, { duration: 260 }), withTiming(0, { duration: 300 })), -1, false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }, style]} />;
}
