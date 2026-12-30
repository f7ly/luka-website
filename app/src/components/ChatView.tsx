// A chat, of two or a group: the messages with their days and how the last ones are doing, the bar to write in, and everything
// a message can be answered with, changed by or sent on to. Each page gives it who's there and what was said.
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { pathOf, sayPhoto, sayPoll, saySticker, sayVideo, sayVoice, sayWords, type Say } from '../lib/chatSend';
import { stopChatSong } from '../lib/chatSong';
import { pickChatVideo, type ChatVideo } from '../lib/chatVideo';
import { draftOf, keepDraft } from '../lib/drafts';
import { usePlayer } from '../lib/player';
import { letGo, onLanded, sendAgain, useGoing, wasHere, withGoing, type Place } from '../lib/sending';
import { useSettings } from '../lib/settings';
import type { Msg } from '../lib/social';
import { foreign, translate } from '../lib/translate';
import { ChatBar } from './ChatBar';
import { MessageBody, MessageLine, Spent, spent, timeOf, Under, type Acts, type Box } from './ChatMessage';
import { LaterSheet, PollSheet, starMessage } from './ChatMore';
import { isMade, MomentView, type Made, type Run } from './ChatMoment';
import { ForwardSheet, SongPicker } from './ChatParts';
import { ChatPlus, lighter } from './ChatPlus';
import { MessageMenu } from './MessageMenu';
import { EditingBar, FilmView, messageItems, PhotoView, Quote, SwipeToReply } from './MessageParts';
import { keepSticker, StickerSheet } from './Stickers';
import { Avatar, Cover, GlassIcon, Icon, Press, T } from './ui';
import { toast, ToastHost, type MenuItem } from './WaveSheets';

export type Face = { id: number; name: string; avatar?: string | null };
export type Said = Msg & { /** What happened in a group, in place of words. */ note?: string; by?: Face };
export type ChatRoom = {
  place: Place; me: number; messages: Said[]; loaded: boolean; /** The words waiting to be sent are kept under this name. */ draftKey: string;
  head: ReactNode; /** In place of the bar: it can't be written to. */ foot?: ReactNode; /** Seen without them knowing: nothing can be done to a message. */ quiet?: boolean; empty?: ReactNode; /** More of it further back. */ older?: () => void;
  reload: () => Promise<unknown>; patch: (id: number, x: Partial<Msg> | null) => void; /** Something of yours went. */ onSaid?: (body: string, trackId: number | null) => void; onLeft?: () => void; onTyping: () => void;
  /** Someone's writing now: whose picture. */ typing?: Face | true | null; /** The other one, in a chat of two. */ person?: Face | null; name: string; faces?: boolean; nameOf?: (m: Said) => ReactNode; noteOf?: (m: Said) => string;
  seen?: { id: number; at?: string; faces: Face[]; onPress?: () => void } | null; /** Their phone has it. */ delivered?: (m: Msg) => boolean; covered?: (m: Msg) => boolean; over?: (m: Msg) => ReactNode;
  /** More in a held message's list. */ more?: (m: Said) => { readers?: () => void; extra?: MenuItem[] };
  foundAt?: string; track?: number | null; /** Straight to choosing a photo. */ photo?: boolean; children?: ReactNode;
};

/** The top of a chat: who it's with, and what's behind it. */
export function ChatHead({ face, name, marks, line, onPress, end, onBack }: { face: ReactNode; name: string; marks?: ReactNode; line?: string; onPress: () => void; end: ReactNode; onBack: () => void }) {
  const { t, colors, rtl } = useSettings(); const insets = useSafeAreaInsets(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  return (
    <View style={{ paddingTop: insets.top + 4, paddingHorizontal: 14, paddingBottom: 8, flexDirection: dir, alignItems: 'center', gap: 11, zIndex: 3 }}>
      <GlassIcon icon="chevron-back" flip onPress={onBack} label={t('back')} />
      <Press onPress={onPress} scaleTo={0.98} style={{ flex: 1, minWidth: 0, flexDirection: dir, alignItems: 'center', gap: 11 }}>
        {face}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}><T weight="bold" size={17} numberOfLines={1} style={{ flexShrink: 1, lineHeight: 22, ...side }}>{name}</T>{marks}</View>
          {line ? <T muted size={13} numberOfLines={1} style={{ lineHeight: 17, ...side }}>{line}</T> : null}
        </View>
      </Press>
      {end}
    </View>
  );
}

export function ChatView(r: ChatRoom) {
  const { place, me, messages, foundAt } = r; const { t, colors, rtl, lang } = useSettings(); const { token } = useAccount(); const catalog = useCatalog(); const player = usePlayer(); const insets = useSafeAreaInsets(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [draft, setDraft] = useState(() => draftOf(r.draftKey)); const [attach, setAttach] = useState<number | null>(r.track || null);
  const [held, setHeld] = useState<{ m: Said; box: Box } | null>(null); const [answering, setAnswering] = useState<Said | null>(null); const [editing, setEditing] = useState<Said | null>(null); const [passing, setPassing] = useState<Msg | null>(null);
  const [looking, setLooking] = useState<string | null>(null); const [film, setFilm] = useState<string | null>(null); const [made, setMade] = useState<Run | null>(null);
  const [adding, setAdding] = useState(false); const [picker, setPicker] = useState(false); const [sticking, setSticking] = useState(false); const [polling, setPolling] = useState(false); const [later, setLater] = useState(false);
  const [away, setAway] = useState(false); const [talking, setTalking] = useState(false); const [lit, setLit] = useState(0); const [shown, setShown] = useState<number[]>([]);
  // Reading further up: a new message doesn't pull you down; a button takes you back to the end.
  const scroll = useRef<any>(null); const box = useRef<any>(null); const near = useRef(!foundAt); const settled = useRef(false); const opened = useRef(Date.now()); const spots = useRef(new Map<number, number>());
  const room = useRef(r); room.current = r;

  const going = useGoing(place.id, place.group) as Said[];
  useEffect(() => onLanded(place.id, place.group, async () => { near.current = true; await room.current.reload(); room.current.onLeft?.(); }), [place.id, place.group]);
  const say = (): Say => { const to = answering; setAnswering(null); near.current = true; return { place, token, me, to, onFail: (words) => { if (words) toast(words); } }; };

  const stopEditing = () => { if (editing) { setEditing(null); setDraft(before.current); before.current = ''; } };
  // Changing what was said: the words go back in the box; sending puts them in place.
  const before = useRef(''); const edit = (m: Said) => { if (!editing) before.current = draft; setAnswering(null); setEditing(m); setDraft(m.body); setTimeout(() => box.current?.focus(), 60); };
  useEffect(() => { if (!editing) keepDraft(r.draftKey, draft); }, [draft, editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const answer = (m: Said) => { if (m.id < 0) return; stopEditing(); setAnswering(m); setTimeout(() => box.current?.focus(), 60); };
  const oops = (e: any) => { toast(e?.message || t('somethingWrong')); r.reload(); };
  const one = (id: number, what: 'react' | 'hide' | '') => (place.group ? `${pathOf(place)}/${what || 'message'}/${id}` : `/api/app/s/message/${id}` + (what ? '/' + what : ''));
  const react = (m: Msg, emoji: string) => {
    if (m.id < 0) return; const off = m.reactions?.find((x) => x.mine)?.emoji === emoji;
    r.patch(m.id, { reactions: [...(m.reactions || []).filter((x) => !x.mine), ...(off ? [] : [{ emoji, mine: true }])] });
    api(one(m.id, 'react'), { method: off ? 'DELETE' : 'POST', ...(off ? {} : { body: { emoji } }), token }).catch(() => r.reload());
  };
  const hide = (m: Msg) => { r.patch(m.id, null); api(one(m.id, 'hide'), { method: 'POST', token }).then(() => r.onLeft?.()).catch(oops); };
  const takeBack = (m: Msg) => { r.patch(m.id, null); api(one(m.id, ''), { method: 'DELETE', token }).then(() => r.onLeft?.()).catch(oops); };
  const star = (m: Msg) => { r.patch(m.id, { starred: !m.starred }); starMessage(place.group ? 'group' : 'chat', place.id, m, token).then(() => toast(t(m.starred ? 'unstarred' : 'starredNow'))).catch(() => r.reload()); };
  const goTo = (id: number) => { const y = spots.current.get(id); if (y === undefined) return; scroll.current?.scrollTo({ y: Math.max(0, y - 140), animated: true }); setLit(id); setTimeout(() => setLit(0), 1400); };

  const told = useRef(0); const onDraft = (v: string) => { setDraft(v); if (v.trim() && Date.now() - told.current > 3000) { told.current = Date.now(); r.onTyping(); } };
  const send = () => {
    const body = draft.trim();
    if (editing) { const m = editing; if (!body) return; stopEditing(); if (body !== m.body) { r.patch(m.id, { body, edited: true }); api(one(m.id, ''), { method: 'PATCH', body: { body }, token }).then(() => r.onLeft?.()).catch(oops); } return; }
    if (!body && !attach) return; const track = attach; setDraft(''); setAttach(null); sayWords(say(), body, track); r.onSaid?.(body, track);
  };
  const toCamera = () => { stopChatSong(); router.push({ pathname: '/story-create', params: { chat: String(place.id), ...(place.group ? { group: '1' } : {}), name: r.name, face: r.person?.avatar || '' } }); };
  const pickPhotos = async () => {
    const got = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 10, orderedSelection: true, quality: 0.9 } as any); if (got.canceled || !got.assets?.length) return;
    const to = say(); for (const a of got.assets.slice(0, 10)) { sayPhoto(to, await lighter(a.uri, a.width || 0, a.height || 0)); to.to = null; }
  };
  const pickVideo = async () => { let v: ChatVideo | null = null; try { v = await pickChatVideo(t('videoTooHeavy')); } catch (e: any) { toast(e?.message || t('somethingWrong')); } if (v) sayVideo(say(), v); };
  useEffect(() => { if (!r.photo) return; const w = setTimeout(pickPhotos, 450); return () => clearTimeout(w); }, [r.photo]); // eslint-disable-line react-hooks/exhaustive-deps

  /** From them: who it's from and a place to answer. Your own is only shown. */
  const watch = (m: Said, x: Made, once?: boolean): Run => ({ person: m.mine || r.quiet || place.group ? null : r.person, shots: [{ id: m.id, at: m.at, once, made: x }], round: !once });
  const hush = () => { if (player.playing) player.toggle(); };
  const acts: Acts = {
    hold: (m, at) => { if (r.quiet || (m.id < 0 && m.out !== 'failed')) return; if (Platform.OS !== 'web') require('../lib/haptics').impactAsync().catch(() => {}); setHeld({ m, box: at }); },
    photo: (m) => (isMade(m.media) ? setMade(watch(m, m.media!)) : setLooking(m.media!.url)),
    film: (m) => { if (m.out) return; hush(); if (isMade(m.media)) setMade(watch(m, m.media!)); else setFilm(m.media!.url); },
    once: (m, x) => { hush(); setMade(watch(m, x, true)); }, goTo, uncover: (id) => setShown((x) => [...x, id]), pass: r.quiet || r.foot ? undefined : setPassing,
  };
  const dayOf = (at: string) => {
    const d = new Date(at); const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5); const spot = lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US';
    return (days === 0 ? t('todayWord') : days === 1 ? t('yesterdayWord') : days < 7 ? d.toLocaleDateString(spot, { weekday: 'long' }) : d.toLocaleDateString(spot, { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) })) + ' · ' + timeOf(at, lang);
  };
  /** The message one answers, when it's among those read, and whose it was. */
  const answeredBy = (m: Said) => { const from = m.replyTo ? messages.find((x) => x.id === m.replyTo!.id) : undefined; return { from, name: from?.by?.name || m.replyTo?.by || (place.group ? '' : r.person?.name || '') }; };
  const body = (m: Said, x: { up?: boolean; down?: boolean; acts?: Acts }) => <MessageBody m={m} place={place} up={x.up} down={x.down} covered={Boolean(r.covered?.(m)) && !shown.includes(m.id)} found={foundAt === String(m.id)} acts={x.acts} {...answeredBy(m)} />;
  // Drawn again only when the messages change, not with every letter typed.
  const rows = useMemo(() => {
    const all = withGoing(messages, going); const out: ReactNode[] = [];
    const same = (a?: Said, b?: Said) => Boolean(a && b && !a.note && !b.note && a.mine === b.mine && (a.by?.id || 0) === (b.by?.id || 0) && new Date(a.at).toDateString() === new Date(b.at).toDateString() && Math.abs(Date.parse(b.at) - Date.parse(a.at)) < 5 * 6e4);
    for (let i = 0; i < all.length; i += 1) {
      const m = all[i]; const prev = all[i - 1]; let next = all[i + 1]; const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString(); const key = wasHere(m.id)?.key || (m.id < 0 ? 'w' + m.id : String(m.id));
      const day = newDay ? <T muted size={12.5} weight="medium" style={{ alignSelf: 'center', marginTop: i ? 16 : 6, marginBottom: 6 }}>{dayOf(m.at)}</T> : null;
      if (m.note) { out.push(<Fragment key={key}>{day}<T muted size={12.5} style={{ alignSelf: 'center', textAlign: 'center', marginVertical: 8, paddingHorizontal: 20 }}>{r.noteOf?.(m)}</T></Fragment>); continue; }
      const up = same(prev, m); let n = 1;
      if (spent(m)) { while (all[i + 1] && spent(all[i + 1]) && same(all[i], all[i + 1])) { i += 1; n += 1; } next = all[i + 1]; }
      const last = all[i]; const down = same(last, next); const end = i === all.length - 1; const emoji = m.story?.kind === 'react' ? m.body : '';
      const under = last.out ? <Under m={last} onPress={last.out === 'failed' ? () => sendAgain(place, last.id) : undefined} /> : r.seen && last.mine && r.seen.id === last.id ? <Under m={last} seen={r.seen.at} faces={r.seen.faces} onPress={r.seen.onPress} /> : end && last.mine ? <Under m={last} state={r.delivered?.(last) ? 'delivered' : 'sent'} /> : null;
      const pop = Date.parse(m.at) > opened.current - 1500 && (m.id < 0 || !m.mine) && !m.done;
      out.push(
        <Fragment key={key}>
          {day}
          <Animated.View entering={pop ? FadeIn.duration(110) : undefined} onLayout={(e) => { spots.current.set(m.id, e.nativeEvent.layout.y); if (foundAt === String(m.id)) { near.current = false; scroll.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 160), animated: false }); } }}
            style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', flexDirection: 'row', alignItems: 'flex-end', gap: 7, marginTop: newDay ? 3 : up ? (prev?.reactions?.length ? 6 : 3) : 12, opacity: held?.m.id === last.id ? 0 : 1, transform: [{ scale: lit === m.id ? 1.04 : 1 }] }}>
            {m.mine ? null : <View style={{ width: 28 }}>{down ? null : (() => { const f = m.by || r.person; return f ? <Press onPress={() => router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(f.id) } })} scaleTo={0.92} accessibilityLabel={f.name}><Avatar name={f.name} uri={f.avatar || undefined} size={28} /></Press> : null; })()}</View>}
            <View style={{ alignItems: m.mine ? 'flex-end' : 'flex-start' }}>
              {!up && !m.mine ? r.nameOf?.(m) : null}{r.over?.(m)}
              {spent(m) ? <Spent n={n} onLong={r.quiet ? undefined : () => setHeld({ m: last, box: { x: 47, y: spots.current.get(m.id) || 200, w: 120, h: 30 } })} />
                : <MessageLine m={m} place={place}><SwipeToReply mine={m.mine} off={m.id < 0 || Boolean(r.foot)} onReply={() => answer(m)} onHeart={() => react(m, '❤️')}>{emoji ? <Press onLongPress={() => { /* the emoji itself has nothing more */ }}><T size={44} style={{ lineHeight: 54 }}>{emoji}</T></Press> : body(m, { up, down, acts })}</SwipeToReply></MessageLine>}
              {under}
            </View>
          </Animated.View>
        </Fragment>,
      );
    }
    return out;
  }, [messages, going, lit, shown, held?.m.id, r.foot, r.seen?.id, r.seen?.at, r.seen?.faces.length, r.person?.avatar, r.delivered, r.quiet, colors, lang, foundAt, catalog.tracks]); // eslint-disable-line react-hooks/exhaustive-deps

  const m = held?.m; const gone = m?.out === 'failed'; const extra = m && !gone ? r.more?.(m) : undefined;
  const items: MenuItem[] = !m ? [] : gone ? [{ icon: 'w-trash', label: t('delete'), danger: true, onPress: () => letGo(place, m.id) }] : [
    ...messageItems(m, t, { keep: () => { const x = m.media!; keepSticker(token, x.path!, x.w, x.h).then(() => toast(t('stickerKept'))).catch(oops); }, answer: () => answer(m), edit: () => edit(m), forward: () => setPassing(m), hide: () => hide(m), takeBack: () => takeBack(m), star: () => star(m), readers: extra?.readers, translate: foreign(m.body, lang) ? () => { translate(m.body, lang, token).catch((e: any) => toast(e?.message || t('somethingWrong'))); } : undefined, copied: () => toast(t('copied')) }),
    ...(extra?.extra || []),
  ];
  const song = attach ? catalog.byId(attach) : undefined;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      {r.head}
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" scrollEventThrottle={64} style={{ opacity: talking ? 0.4 : 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: 10, flexGrow: 1, justifyContent: 'flex-end' }}
        onContentSizeChange={() => { if (near.current) scroll.current?.scrollToEnd({ animated: settled.current }); }} onLayout={() => { setTimeout(() => { settled.current = true; }, 900); if (near.current) scroll.current?.scrollToEnd({ animated: false }); }}
        onScroll={(e) => { const { contentOffset: o, contentSize: c, layoutMeasurement: l } = e.nativeEvent; const close = o.y + l.height > c.height - 160; near.current = close; setAway(!close && c.height > l.height * 1.4); }}>
        {r.loaded && !messages.length && !going.length ? r.empty : null}
        {r.older ? <Press onPress={() => { near.current = false; r.older?.(); }} style={{ alignSelf: 'center', height: 36, paddingHorizontal: 18, borderRadius: 18, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="semi" size={14}>{t('olderMessages')}</T></Press> : null}
        {rows}
        {r.typing ? <TypingBubble face={r.typing === true ? r.person : r.typing} /> : null}
      </ScrollView>
      {away ? <Animated.View entering={ZoomIn.duration(160)} exiting={ZoomOut.duration(120)} style={{ position: 'absolute', alignSelf: 'center', bottom: Math.max(insets.bottom, 10) + 72, zIndex: 4 }}><GlassIcon icon="chevron-down" onPress={() => { near.current = true; scroll.current?.scrollToEnd({ animated: true }); }} label={t('toNewest')} /></Animated.View> : null}
      <ToastHost />
      <View style={{ paddingHorizontal: 10, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), gap: 8, zIndex: 5 }}>
        {r.foot || (
          <>
            {song ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 6 }}><Cover uri={song.cover} size={40} radius={8} /><View style={{ flex: 1 }}><T weight="semi" size={14} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{song.title}</T><T muted size={12.5} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{catalog.artistOf(song).name}</T></View><Press onPress={() => setAttach(null)} hitSlop={8} accessibilityLabel={t('remove')}><Icon name="close" size={20} color={colors.muted} /></Press></View> : null}
            {editing ? <EditingBar body={editing.body} onCancel={stopEditing} /> : null}
            {answering ? (
              <Animated.View entering={FadeIn.duration(110)} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 6 }}>
                <Icon name="w-reply" flip size={18} color={colors.muted} />
                <View style={{ flex: 1 }}><Quote to={{ id: answering.id, mine: answering.mine, gone: false, body: answering.body, trackId: answering.trackId, media: answering.media?.kind || '' }} from={answering} name={answering.by?.name || (place.group ? '' : r.person?.name || '')} /></View>
                <Press onPress={() => setAnswering(null)} hitSlop={10} accessibilityLabel={t('cancel')}><Icon name="close" size={20} color={colors.muted} /></Press>
              </Animated.View>
            ) : null}
            <ChatBar box={box} value={draft} onChange={onDraft} ready={Boolean(draft.trim() || attach)} editing={Boolean(editing)} onSend={send} onCamera={toCamera} onVoice={(f) => sayVoice(say(), f)} onPhotos={pickPhotos} onTalk={setTalking} onStickers={() => setSticking(true)} onMore={() => setAdding(true)} />
          </>
        )}
      </View>
      <MessageMenu held={held} onClose={() => setHeld(null)} onReact={gone || !m ? undefined : (e) => react(m, e)} items={items} line={!m || gone ? undefined : m.mine ? t(r.delivered?.(m) || (r.seen && r.seen.id >= m.id) ? 'sentAtDelivered' : 'sentAt', { at: timeOf(m.at, lang) }) : timeOf(m.at, lang)}>{m ? spent(m) ? <Spent n={1} /> : body(m, {}) : null}</MessageMenu>
      <ChatPlus open={adding} onClose={() => setAdding(false)} onCamera={toCamera} onVideo={pickVideo} onSong={() => setPicker(true)} onPoll={() => setPolling(true)} onLater={() => setLater(true)} onPick={(x, words) => { const to = say(); if (x.kind === 'photo') sayPhoto(to, x, words); else sayVideo(to, x.film, words); }} />
      <StickerSheet open={sticking} onClose={() => setSticking(false)} onPick={(st) => saySticker(say(), st)} />
      <ForwardSheet message={passing} group={place.group} onClose={() => setPassing(null)} />
      <PollSheet open={polling} onClose={() => setPolling(false)} onDone={(p) => sayPoll(say(), p)} />
      <LaterSheet kind={place.group ? 'group' : 'chat'} id={place.id} open={later} onClose={() => setLater(false)} draft={draft} track={attach} onSaved={() => { setDraft(''); setAttach(null); }} />
      <MomentView run={made} onClose={() => { setMade(null); r.reload(); }} onCamera={place.group ? undefined : toCamera} />
      <FilmView url={film} onClose={() => setFilm(null)} />
      <PhotoView url={looking} onClose={() => setLooking(null)} />
      <SongPicker open={picker} onClose={() => setPicker(false)} onPick={(id) => { setAttach(id); setPicker(false); }} />
      {r.children}
    </KeyboardAvoidingView>
  );
}

// Three dots rising one after another.
function TypingBubble({ face }: { face?: Face | null }) {
  const { colors, t } = useSettings();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 7, marginTop: 12 }}>
      <View style={{ width: 28 }}>{face ? <Avatar name={face.name} uri={face.avatar || undefined} size={28} /> : null}</View>
      <View accessibilityLabel={t('typingNow')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 41, paddingHorizontal: 15, borderRadius: 20, backgroundColor: colors.raised }}>{[0, 1, 2].map((i) => <TypingDot key={i} delay={i * 160} color={colors.muted} />)}</View>
    </View>
  );
}
function TypingDot({ delay, color }: { delay: number; color: string }) {
  const y = useSharedValue(0);
  useEffect(() => { y.value = withDelay(delay, withRepeat(withSequence(withTiming(-4, { duration: 260 }), withTiming(0, { duration: 260 }), withTiming(0, { duration: 300 })), -1, false)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }, style]} />;
}
