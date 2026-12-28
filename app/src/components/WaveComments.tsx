// Comments on a wave, like TikTok: a sheet from the bottom (drag it down to close) with the count,
// the comments (most liked first) and their replies, a heart on each with its likes, "Reply", and
// "Liked by creator" when the wave's maker liked it. The box to write stays right above the keyboard.
// Long press a comment for more (save its sticker, report, delete). Like TikTok, a comment can carry a
// photo, a sticker (saved ones and recently used, + to add your own) or a voice note (tap the mic).
import { keepUnfinished, unfinished } from '../lib/commentDraft';
import { LikesPage } from './LikesPage';
import { Translated } from './Translated';
import { useQuietAway } from '../lib/awake';
import { keepMine, readMine } from '../lib/mine';
import { already, freshen, older, putBack } from '../lib/commentList';
import { isDrop } from '../lib/net';
import { LoadFailed } from './LoadFailed';
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from 'expo-audio';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Modal, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inWaves, useAccount } from '../lib/account';
import { api, keepAnswer, lastMade, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { Night, useSettings } from '../lib/settings';
import { clearVoice, warmVoice } from '../lib/voiceClean';
import { VOICE } from '../lib/voiceTake';
import { useHush } from '../lib/voiceQuiet';
import { ago } from '../lib/social';
import { clock, patchWave, short, withChanges, type Wave } from '../lib/waves';
import { startWave } from '../lib/waveDraft';
import { Pop } from './Moving';
import { RichText } from './RichText';
import { fullState, useFullMenu, useFullOf } from './FullMenu';
import { MenuSheet, reportReasons, ToastHost, toast, type MenuItem } from './WaveSheets';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';
import { LIKED } from '../lib/theme';
import { ink, clear } from '../lib/themes';

type Media = { kind: 'image' | 'sticker' | 'voice'; path?: string; url: string; width: number; height: number; seconds: number };
type Sticker = { id?: number; path: string; url: string; width: number; height: number };
const RECENT = 'luka.recentStickers';
type C = {
  id: number; body: string; at: string; media?: Media | null; pinned?: boolean; mine: boolean; creator: boolean; likes: number; liked: boolean; creatorLiked: boolean; disliked?: boolean; /** (The app's own account sees it still.) */ hidden?: boolean;
  /** The number it had while it was on its way, so it stays the same row. */ k?: number;
  parentId: number | null; replies?: C[]; person: { id: number; name: string; username: string; avatar: string; verified: boolean };
};
type Page = { comments: C[]; creator?: { name: string; avatar: string }; /** Older ones than this number are still there. */ more?: number };

/** Arabic letters written different ways count as the same when searching. */
const plain = (s: string) => s.toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();

type CommentsProps = {
  wave: Wave | null; onClose: () => void;
  /** How much of the screen it takes. */ part?: number;
  /** Follows it up and down (0 closed, 1 open), for the wave behind to shrink with it. */ calm?: SharedValue<number>;
  /** Shown first and lit up for a moment (opened from a notification). */ focus?: number;
};
/** Over a video: dark, whatever the app is wearing. */
export function WaveComments(props: CommentsProps) { return <Night><Comments {...props} /></Night>; }
function Comments({ wave: opened, onClose, part = 0.7, calm, focus }: CommentsProps) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const wave = opened ? withChanges(opened) : null;
  const path = wave ? `/api/app/w/waves/${wave.id}/comments` : '';
  const [list, setList] = useState<C[] | null>(null);
  // Older ones the server still has (0: all of them are here), read as you near the end.
  const [more, setMore] = useState(0); const paging = useRef(false); const openId = useRef(0); openId.current = opened?.id || 0;
  const [failed, setFailed] = useState(false);
  const added = useRef(new Set<number>());
  const [maker, setMaker] = useState<{ name: string; avatar: string } | null>(null);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<C | null>(null);
  // What you were writing under this wave is still there when you come back to it.
  const writingFor = useRef(0);
  useEffect(() => {
    const id = opened?.id || 0; writingFor.current = 0; if (!id) return;
    let on = true;
    unfinished<C>(id).then((k) => { if (!on) return; writingFor.current = id; if (k) { setDraft((d) => d || k.text); setReplyTo((r) => r || k.reply || null); } });
    return () => { on = false; writingFor.current = 0; };
  }, [opened?.id, account.listener?.id]);
  useEffect(() => { const id = writingFor.current; if (!id) return; const wait = setTimeout(() => { if (writingFor.current === id) keepUnfinished(id, draft, replyTo ? { ...replyTo, replies: undefined } : null); }, 250); return () => clearTimeout(wait); }, [draft, replyTo]);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  // Drawn a part at a time, like TikTok's pages of comments: the first 25, more as you near the end.
  const [shownCount, setShownCount] = useState(25);
  useEffect(() => { setShownCount(25); }, [wave?.id]);
  // Top, newest, only the maker's, or with a photo or voice; and a search inside them.
  const [sort, setSort] = useState<'top' | 'new' | 'creator' | 'media'>('top');
  const [finding, setFinding] = useState<string | null>(null);
  useEffect(() => { setSort('top'); setFinding(null); }, [wave?.id]);
  const nearEnd = (e: any) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height * 2 > contentSize.height) { if (looked.length > shownCount) setShownCount((n) => n + 25); if (looked.length <= shownCount + 25) readOlder(); }
  };
  const [kb, setKb] = useState(0);
  // The keyboard's own height, moving with it (the box to write rides on top of it, no jump).
  const kbY = useSharedValue(0);
  const rides = useAnimatedStyle(() => ({ transform: [{ translateY: -kbY.value }] }));
  const [menuFor, setMenuFor] = useState<{ title?: string; items: MenuItem[]; /** The comment it's about. */ of?: C } | null>(null);
  // (The app's own account: what it may do about anyone's.)
  const [about, setAbout] = useState<C | null>(null);
  const [full, setFull] = useFullOf('comment', about?.id || 0, Boolean(menuFor?.of));
  const fullMenu = useFullMenu({ kind: 'comment', id: about?.id || 0, name: '', inside: true, done: (gone, now) => {
    const c = about; if (!c) return; setFull(now); const off = Boolean(fullState(now)); const id = c.id;
    const n = [c, ...(c.replies || [])].filter((x) => (gone ? !x.hidden : Boolean(x.hidden) !== off)).length; if (wave) patchWave(wave.id, { comments: Math.max(0, (wave.comments || 0) + (gone || off ? -n : n)) });
    setList((l) => (l || []).filter((x) => !gone || x.id !== id).map((x) => ({ ...x, ...(x.id === id ? { hidden: off } : {}), replies: (x.replies || []).filter((r) => !gone || r.id !== id).map((r) => (r.id === id || (x.id === id && !c.parentId) ? { ...r, hidden: off } : r)) })));
  } });
  const lit = useSharedValue(0);
  const litStyle = useAnimatedStyle(() => ({ opacity: lit.value }));
  const input = useRef<any>(null);
  const sheetH = Math.round(height * part);
  const y = useSharedValue(sheetH);
  const [shown, setShown] = useState(false);
  const [attach, setAttach] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [panel, setPanel] = useState(false);
  const [stickers, setStickers] = useState<Sticker[] | null>(null);
  const [recent, setRecent] = useState<Sticker[]>([]);
  const [busy, setBusy] = useState(false);
  // @ while writing: people to pick (who you follow first, then a search), like TikTok.
  const typingAt = (draft.match(/(^|\s)@([^\s@]*)$/) || [])[2];
  const [people, setPeople] = useState<{ id: number; name: string; username: string; avatar: string; verified?: boolean }[]>([]);
  useEffect(() => {
    if (typingAt === undefined || !account.token) { setPeople([]); return; }
    const id = setTimeout(() => {
      (typingAt ? api<any>('/api/app/w/search?q=' + encodeURIComponent('@' + typingAt), { token: account.token }) : api<any>(`/api/app/people/${account.listener?.id}/following`, { token: account.token }))
        .then((r) => setPeople((r.people || []).filter((p: any) => p.username).slice(0, 8))).catch(() => setPeople([]));
    }, 200);
    return () => clearTimeout(id);
  }, [typingAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const mention = (username: string) => { setDraft((d) => d.replace(/@([^\s@]*)$/, '@' + username + ' ')); setPeople([]); input.current?.focus(); };
  const [viewing, setViewing] = useState<string | null>(null);
  const recorder = useAudioRecorder(VOICE); const starting = useRef(false); const [readying, setReadying] = useState(false);
  const [rec, setRec] = useState<number | null>(null);
  const [recSec, setRecSec] = useState(0);
  const voice = useAudioPlayer(null);
  useQuietAway(voice);
  const voiceStatus = useAudioPlayerStatus(voice);
  const [hearing, setHearing] = useState<number | null>(null);
  // The wave under it holds still while someone talks here, or is heard.
  useHush(readying || rec !== null || hearing !== null);
  useEffect(() => { if (voiceStatus.didJustFinish) setHearing(null); }, [voiceStatus.didJustFinish]);
  useEffect(() => { if (rec === null) return; const id = setInterval(() => setRecSec(Math.floor((Date.now() - rec) / 1000)), 250); return () => clearInterval(id); }, [rec]);

  const draftNow = useRef(''); draftNow.current = draft; const replyNow = useRef<C | null>(null); replyNow.current = replyTo;
  const finish = () => { if (writingFor.current) keepUnfinished(writingFor.current, draftNow.current, replyNow.current); writingFor.current = 0; setShown(false); setReplyTo(null); setDraft(''); setAttach(null); setPanel(false); try { voice.pause(); } catch { /* gone */ } setHearing(null); onClose(); };
  const close = () => {
    Keyboard.dismiss();
    y.value = withTiming(sheetH, { duration: 240, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(finish)(); });
  };
  useEffect(() => {
    if (opened) { setShown(true); y.value = sheetH; y.value = withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) }); }
  }, [opened?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeRef = useRef(close);
  closeRef.current = close;
  const shut = () => closeRef.current();
  const listY = useSharedValue(0);
  const from = useSharedValue(0); const moving = useSharedValue(false);
  // (Asked while it moves, not only when it stops: a browser never says that it stopped.)
  const nearRef = useRef(nearEnd); nearRef.current = nearEnd; const askedAt = useSharedValue(0);
  const near = (y: number, h: number, all: number) => nearRef.current({ nativeEvent: { contentOffset: { y }, layoutMeasurement: { height: h }, contentSize: { height: all } } });
  const onList = useAnimatedScrollHandler((e) => {
    listY.value = e.contentOffset.y;
    if (e.contentOffset.y + e.layoutMeasurement.height * 2 > e.contentSize.height && Date.now() - askedAt.value > 200) { askedAt.value = Date.now(); runOnJS(near)(e.contentOffset.y, e.layoutMeasurement.height, e.contentSize.height); }
  });
  const listGesture = Gesture.Native();
  const letGo = (dy: number, v: number) => { 'worklet'; if (dy > 110 || v > 900) runOnJS(shut)(); else y.value = withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) }); };
  // The top bar moves the sheet; so does the list once it's at its top and you keep pulling down.
  const drag = Gesture.Pan().activeOffsetY([-6, 6])
    .onUpdate((e) => { y.value = Math.max(0, e.translationY); })
    .onEnd((e) => { letGo(e.translationY, e.velocityY); });
  const pullList = Gesture.Pan().activeOffsetY([-8, 8]).failOffsetX([-20, 20]).simultaneousWithExternalGesture(listGesture)
    .onStart(() => { moving.value = false; })
    .onUpdate((e) => {
      if (!moving.value) { if (listY.value > 0.5 || e.translationY <= 0) return; moving.value = true; from.value = e.translationY; }
      y.value = Math.max(0, e.translationY - from.value);
    })
    .onEnd((e) => { if (moving.value) letGo(y.value, e.velocityY); moving.value = false; });
  useAnimatedReaction(() => 1 - y.value / sheetH, (v) => { if (calm) calm.value = Math.max(0, Math.min(1, v)); }, [sheetH]);
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => { setKb(e.endCoordinates.height); kbY.value = withTiming(e.endCoordinates.height, { duration: e.duration || 250, easing: Easing.bezier(0.2, 0.7, 0.3, 1) }); });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', (e) => { setKb(0); kbY.value = withTiming(0, { duration: e?.duration || 220, easing: Easing.bezier(0.2, 0.7, 0.3, 1) }); });
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => {
    if (!opened) return;
    setOpen({}); added.current.clear(); setFailed(false);
    const old = peek<Page>(path, account.token); setMore(old?.more || 0);
    // None written yet: the empty sheet at once, no wheel.
    setList(old?.comments || (opened.comments ? null : [])); setMaker(old?.creator || null);
    read();
  }, [opened?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const read = () => {
    const id = opened?.id; if (!id) return;
    api<Page>(path, { token: account.token }).then(async (r) => {
      let got = r.comments || [];
      // The one it was opened for is further back: its thread alone.
      if (focus && r.more && !got.some((c) => c.id === focus || (c.replies || []).some((x) => x.id === focus))) {
        const near = await api<Page>(path + '?with=' + focus, { token: account.token }).catch(() => null);
        got = older((near?.comments || []), got);
      }
      if (openId.current !== id) return;
      setMore(r.more || 0); setFailed(false);
      // Opened for one comment: its thread comes first, with its replies open, lit up for a moment.
      const at = focus ? got.findIndex((c) => c.id === focus || (c.replies || []).some((x) => x.id === focus)) : -1;
      if (at >= 0) {
        const thread = got[at];
        got = [thread, ...got.slice(0, at), ...got.slice(at + 1)];
        if (thread.id !== focus) setOpen((o) => ({ ...o, [thread.id]: true }));
        lit.value = withSequence(withTiming(0.16, { duration: 300 }), withTiming(0.16, { duration: 1600 }), withTiming(0, { duration: 700 }));
      }
      // Written while this answer was on its way: kept, it doesn't have them yet.
      setList((l) => {
        const has = new Set(got.flatMap((c) => [c.id, ...(c.replies || []).map((x) => x.id)]));
        const fresh = (c: C) => added.current.has(c.id) && !has.has(c.id);
        const replies = new Map((l || []).map((c) => [c.id, (c.replies || []).filter(fresh)]));
        return [...(l || []).filter(fresh), ...got.map((c) => (replies.get(c.id)?.length ? { ...c, replies: [...(c.replies || []), ...replies.get(c.id)!] } : c))];
      });
      setMaker(r.creator || null);
    }).catch((e) => { if (openId.current !== id) return; if (isDrop(e)) setFailed(true); else setList((l) => l || []); });
  };
  const readOlder = () => {
    const id = opened?.id; if (!more || paging.current || !id) return;
    paging.current = true;
    api<Page>(path + '?before=' + more, { token: account.token }).then((r) => { if (openId.current !== id) return; setList((l) => older(l || [], r.comments || [])); setMore(r.more || 0); })
      .catch(() => {}).finally(() => { paging.current = false; });
  };

  // Open: what others write, like and delete shows by itself. What you're reading stays where it is, new ones come first.
  useFresh(() => {
    if (!opened || !path || !list || list.some((c) => c.id < 0 || (c.replies || []).some((x) => x.id < 0))) return;
    const asked = Date.now();
    const id = opened.id;
    api<Page>(path, { token: account.token }).then((r) => {
      if (lastMade() > asked - 1500 || openId.current !== id) return;
      setList((l) => {
        if (!l || l.some((c) => c.id < 0)) return l;
        const next = freshen(l, r.comments || [], r.more);
        return JSON.stringify(next) === JSON.stringify(l) ? l : next;
      });
    }).catch(() => {});
  }, { on: Boolean(opened), every: 8, mine: false, when: (c) => !c.note?.id || c.note.id === opened?.id });

  // What's on the sheet is what it opens with next time (written, deleted, liked).
  useEffect(() => { if (list && path && !list.some((c) => c.id < 0 || (c.replies || []).some((x) => x.id < 0))) keepAnswer(path, account.token, { comments: list, creator: maker, more }); }, [list, more]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = (list || []).reduce((n, c) => n + (c.hidden ? 0 : 1) + (c.replies || []).filter((r) => !r.hidden).length, 0);
  const looked = useMemo(() => {
    let l = list || [];
    if (sort === 'new') l = [...l].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    if (sort === 'creator') l = l.filter((c) => c.creator || (c.replies || []).some((r) => r.creator));
    if (sort === 'media') l = l.filter((c) => c.media);
    const n = plain(finding || '');
    if (n) l = l.filter((c) => [c, ...(c.replies || [])].some((x) => plain(x.body + ' ' + x.person.name + ' ' + x.person.username).includes(n)));
    return l;
  }, [list, sort, finding]);
  // Looking for something in them: the older ones are read until the screen is full.
  useEffect(() => { if (more && list && (finding || sort !== 'top') && looked.length < shownCount) readOlder(); }, [more, list, finding, sort, shownCount]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = list && !more ? total : Math.max(total, wave?.comments || 0);
  // Shown at once, and put back with the reason if it can't be.
  const orBack = (ask: Promise<unknown>, back: () => void) => { ask.catch((e: any) => { if (already(e)) return; back(); toast(isDrop(e) ? t('loadFailed') : e?.message || t('somethingWrong')); }); };
  const update = (fn: (c: C) => C) => setList((l) => (l || []).map((c) => ({ ...fn(c), replies: (c.replies || []).map(fn) })));

  // Upload a file for a comment (to your folder), then the comment points at it.
  const upload = async (uri: string, ext: string, type: string) => {
    const slot = await api<{ url: string; path: string; public: string }>('/api/app/w/comment-upload', { method: 'POST', body: { ext }, token: account.token });
    const blob = await (await fetch(uri)).blob();
    const r = await fetch(slot.url, { method: 'PUT', headers: { 'content-type': type, 'x-upsert': 'true' }, body: blob });
    if (!r.ok) throw new Error(t('uploadFailed'));
    return slot;
  };
  const post = async (body: string, media: any) => {
    if (!wave) return;
    const under = replyTo; const parent = replyTo ? (replyTo.parentId || replyTo.id) : null;
    const text = body && replyTo && replyTo.parentId ? `@${replyTo.person.username || replyTo.person.name} ${body}` : body;
    setReplyTo(null);
    const put = (c: C) => { added.current.add(c.id); if (parent) { setList((l) => (l || []).map((x) => (x.id === parent ? { ...x, replies: [...(x.replies || []), c] } : x))); setOpen((o) => ({ ...o, [parent]: true })); } else setList((l) => [{ ...c, replies: [] }, ...(l || [])]); };
    const swap = (id: number, c: C | null) => { if (c) added.current.add(c.id); added.current.delete(id); swapIn(id, c && { ...c, k: id }); };
    const swapIn = (id: number, c: C | null) => setList((l) => (l || []).flatMap((x) => (x.id === id ? (c ? [{ ...c, replies: x.replies || [] }] : []) : [{ ...x, replies: (x.replies || []).flatMap((y) => (y.id === id ? (c ? [c] : []) : [y])) }])));
    // Words show the moment they're sent; the server's own copy takes their place when it answers.
    const mine = account.listener; const temp = -Date.now();
    const early = !media && Boolean(mine);
    if (early && mine) put({ id: temp, body: text, at: new Date().toISOString(), mine: true, creator: Boolean(wave.mine), likes: 0, liked: false, creatorLiked: false, parentId: parent, person: { id: Number(mine.id), name: mine.name, username: mine.username || '', avatar: mine.avatar || '', verified: Boolean((mine as any).verified) } });
    patchWave(wave.id, { comments: (withChanges(wave).comments || 0) + 1 });
    try {
      const r = await api<{ comment: C }>(path, { method: 'POST', body: { body: text, parentId: parent, media }, token: account.token });
      if (early) swap(temp, r.comment); else put(r.comment);
    } catch (problem) {
      if (early) swap(temp, null);
      patchWave(wave.id, { comments: Math.max(0, (withChanges(wave).comments || 0) - 1) });
      // Not sent: it's still the answer to the same person.
      setReplyTo((now) => now || under);
      throw problem;
    }
  };
  const loadStickers = () => {
    readMine<Sticker>(RECENT).then(setRecent);
    api<{ stickers: Sticker[] }>('/api/app/w/stickers', { token: account.token }).then((r) => setStickers(r.stickers)).catch(() => setStickers([]));
  };
  const sendSticker = async (st: Sticker) => {
    if (!account.token) { close(); router.push('/account'); return; }
    setPanel(false);
    const next = [st, ...recent.filter((x) => x.path !== st.path)].slice(0, 12);
    setRecent(next); keepMine(RECENT, next);
    try { await post(draft.trim(), { kind: 'sticker', path: st.path, width: st.width, height: st.height }); setDraft(''); } catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
  };
  const addSticker = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 } as any);
    if (r.canceled || !r.assets?.[0]) return;
    setBusy(true);
    try {
      const a = r.assets[0];
      const isGif = /gif/i.test(a.mimeType || a.uri);
      let file = { uri: a.uri, width: a.width || 0, height: a.height || 0 };
      if (!isGif) { const IM = require('expo-image-manipulator'); file = await IM.manipulateAsync(a.uri, [{ resize: { width: Math.min(512, a.width || 512) } }], { compress: 0.9, format: IM.SaveFormat.PNG }); }
      const slot = await upload(file.uri, isGif ? 'gif' : 'png', isGif ? 'image/gif' : 'image/png');
      await api('/api/app/w/stickers', { method: 'POST', body: { path: slot.path, width: file.width, height: file.height }, token: account.token });
      loadStickers();
    } catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
    setBusy(false);
  };
  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 } as any);
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    try {
      const IM = require('expo-image-manipulator');
      const out = await IM.manipulateAsync(a.uri, (a.width || 0) > 1080 ? [{ resize: { width: 1080 } }] : [], { compress: 0.92, format: IM.SaveFormat.JPEG });
      setAttach({ uri: out.uri, width: out.width, height: out.height });
    } catch { setAttach({ uri: a.uri, width: a.width || 0, height: a.height || 0 }); }
    setPanel(false); setTimeout(() => input.current?.focus(), 80);
  };
  // Voice notes: tap the mic to start, then send (or the bin to throw it away). Up to a minute.
  const startVoice = async () => {
    if (!account.token) { close(); router.push('/account'); return; }
    if (starting.current || rec !== null) return; starting.current = true;
    try {
      const ok = await requestRecordingPermissionsAsync();
      if (!ok.granted) { toast(t('micAccess')); return; }
      try { voice.pause(); } catch { /* gone */ } setHearing(null); setReadying(true); warmVoice();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      Keyboard.dismiss(); setPanel(false); setRecSec(0); setRec(Date.now());
    } catch (problem: any) { toast(problem?.message || t('somethingWrong')); } finally { starting.current = false; setReadying(false); }
  };
  const endVoice = async (keep: boolean) => {
    const seconds = rec ? (Date.now() - rec) / 1000 : 0;
    setRec(null);
    try { await recorder.stop(); } catch { /* not recording */ }
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    if (!keep || !recorder.uri || seconds < 0.8) return;
    setBusy(true);
    try {
      const slot = await upload(await clearVoice(recorder.uri, seconds), 'm4a', 'audio/mp4');
      await post('', { kind: 'voice', path: slot.path, seconds: Math.min(60, seconds) });
    } catch (problem: any) { toast(problem?.message || t('somethingWrong')); }
    setBusy(false);
  };
  useEffect(() => { if (rec !== null && recSec >= 60) endVoice(true); }, [recSec]); // eslint-disable-line react-hooks/exhaustive-deps
  const hear = (c: C) => {
    if (!c.media) return;
    try {
      if (hearing === c.id) { voice.pause(); setHearing(null); return; }
      voice.replace({ uri: c.media.url }); voice.play(); setHearing(c.id);
    } catch { /* gone */ }
  };
  const send = async () => {
    if (!wave) return;
    if (!account.token) { close(); router.push('/account'); return; }
    const body = draft.trim();
    if (attach) {
      const photo = attach;
      setBusy(true); setAttach(null); setDraft('');
      try { const slot = await upload(photo.uri, 'jpg', 'image/jpeg'); await post(body, { kind: 'image', path: slot.path, width: photo.width, height: photo.height }); }
      catch (problem: any) { toast(problem?.message || t('somethingWrong')); setAttach(photo); setDraft(body); }
      setBusy(false);
      return;
    }
    if (!body) return;
    setDraft('');
    try { await post(body, null); } catch (problem: any) { toast(problem?.message || t('somethingWrong')); setDraft(body); }
  };
  const like = (c: C) => {
    if (!account.token) { close(); router.push('/account'); return; }
    const on = !c.liked;
    update((x) => (x.id === c.id ? { ...x, liked: on, disliked: on ? false : x.disliked, likes: Math.max(0, x.likes + (on ? 1 : -1)), creatorLiked: wave?.mine ? on : x.creatorLiked } : x));
    if (on && c.disliked) api(`/api/app/w/comments/${c.id}/dislike`, { method: 'DELETE', token: account.token }).catch(() => {});
    orBack(api(`/api/app/w/comments/${c.id}/like`, { method: on ? 'POST' : 'DELETE', token: account.token }), () => update((x) => (x.id === c.id && x.liked === on ? { ...x, liked: c.liked, disliked: c.disliked, likes: c.likes, creatorLiked: c.creatorLiked } : x)));
  };
  const dislike = (c: C) => {
    if (!account.token) { close(); router.push('/account'); return; }
    const on = !c.disliked;
    update((x) => (x.id === c.id ? { ...x, disliked: on, ...(on && x.liked ? { liked: false, likes: Math.max(0, x.likes - 1) } : {}) } : x));
    if (on && c.liked) api(`/api/app/w/comments/${c.id}/like`, { method: 'DELETE', token: account.token }).catch(() => {});
    orBack(api(`/api/app/w/comments/${c.id}/dislike`, { method: on ? 'POST' : 'DELETE', token: account.token }), () => update((x) => (x.id === c.id && Boolean(x.disliked) === on ? { ...x, disliked: c.disliked, liked: c.liked, likes: c.likes } : x)));
  };
  const menu = (c: C) => {
    if (!wave) return;
    const items: MenuItem[] = [{ icon: 'arrow-undo-outline', label: t('reply'), onPress: () => startReply(c) }];
    // Your wave: answer this comment with a wave of its own (the comment shows on it), like TikTok.
    if (wave.mine && !c.mine && c.body) items.push({ icon: 'videocam-outline', label: t('replyWithWave'), onPress: () => { close(); setTimeout(() => startWave(router.push, { replyTo: String(c.id), replyName: c.person.name, replyText: c.body.slice(0, 150), replyAvatar: c.person.avatar || '' }), 280); } });
    if (c.body) items.push({ icon: 'copy-outline', label: t('copy'), onPress: () => { Clipboard.setStringAsync(c.body).catch(() => {}); toast(t('copied')); } });
    if (c.media && (c.media.kind === 'sticker' || c.media.kind === 'image') && c.media.path && account.token) {
      items.push({ icon: 'happy-outline', label: t('addToStickers'), onPress: () => { api('/api/app/w/stickers', { method: 'POST', body: { path: c.media!.path, width: c.media!.width, height: c.media!.height }, token: account.token }).then(() => { setStickers(null); toast(t('addedToStickers')); }).catch(() => {}); } });
    }
    // The wave's maker pins one comment to the top, like TikTok.
    if (wave.mine && !c.parentId) items.push({ icon: 'pin-outline', label: c.pinned ? t('unpinWave') : t('pinWave'), onPress: () => {
      const on = !c.pinned; const was = list || [];
      orBack(api(`/api/app/w/comments/${c.id}/pin`, { method: on ? 'POST' : 'DELETE', token: account.token }), () => { const at = new Map(was.map((x, i) => [x.id, { i, pinned: x.pinned }])); setList((l) => [...(l || [])].sort((a, b) => (at.get(a.id)?.i ?? -1) - (at.get(b.id)?.i ?? -1)).map((x) => ({ ...x, pinned: at.get(x.id)?.pinned ?? x.pinned }))); });
      setList((l) => { const next = (l || []).map((x) => ({ ...x, pinned: x.id === c.id ? on : false })); return on ? [...next.filter((x) => x.id === c.id), ...next.filter((x) => x.id !== c.id)] : next; });
    } });
    const before = list || [];
    const hide = (test: (x: C) => boolean) => setList((l) => (l || []).filter((x) => !test(x)).map((x) => ({ ...x, replies: (x.replies || []).filter((r) => !test(r)) })));
    if (!c.mine && account.token) items.push({ icon: 'flag-outline', label: t('reportComment'), onPress: () => setMenuFor({ title: t('reportWhat'), items: reportReasons(t as any, (reason) => {
      hide((x) => x.id === c.id);
      const sent = api(`/api/app/w/comments/${c.id}/report`, { method: 'POST', body: { reason }, token: account.token });
      sent.then(() => toast(t('reportSent')), () => {}); orBack(sent, () => setList((l) => putBack(l || [], before, (x) => x.id === c.id)));
    }) }) });
    if (wave.mine && !c.mine) items.push({ icon: 'ban-outline', label: t('blockName', { name: c.person.name }), onPress: () => { const theirs = (x: C) => x.person.id === c.person.id; hide(theirs); orBack(api(`/api/app/s/messages/${c.person.id}/block`, { method: 'POST', token: account.token }), () => setList((l) => putBack(l || [], before, theirs))); } });
    if (c.mine || wave.mine) items.push({ icon: 'trash-outline', label: t('delete'), danger: true, onPress: () => remove(c) });
    if (Platform.OS !== 'web') require('../lib/haptics').impactAsync(require('../lib/haptics').ImpactFeedbackStyle.Medium).catch(() => {});
    setAbout(c.mine ? null : c);
    setMenuFor({ title: c.body ? `${c.person.name}: ${c.body}` : c.person.name, items, ...(c.mine ? {} : { of: c }) });
  };
  const remove = (c: C) => {
    if (!wave || !(c.mine || wave.mine)) return;
    const gone = 1 + (c.parentId ? 0 : (c.replies?.length || 0)); const was = list || []; const had = wave.comments || 0;
    setList((l) => (l || []).filter((x) => x.id !== c.id).map((x) => ({ ...x, replies: (x.replies || []).filter((r) => r.id !== c.id) })));
    patchWave(wave.id, { comments: Math.max(0, (wave.comments || 0) - gone) });
    orBack(api(`/api/app/w/comments/${c.id}`, { method: 'DELETE', token: account.token }), () => { setList((l) => putBack(l || [], was, (x) => x.id === c.id)); patchWave(wave.id, { comments: had }); });
  };
  const startReply = (c: C) => { setReplyTo(c); setTimeout(() => input.current?.focus(), 50); };

  const row = (c: C, small = false) => (
    <Pressable key={c.id} disabled={c.id < 0} onLongPress={() => menu(c)} delayLongPress={350} style={{ opacity: c.id < 0 ? 0.55 : 1, flexDirection: dir, gap: 11, paddingTop: 9 }}>
      {focus === c.id ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, left: -16, right: -16, backgroundColor: colors.brand }, litStyle]} /> : null}
      <Press onPress={() => { close(); router.push({ pathname: '/wave-profile', params: (c.person as any).artistId ? { kind: 'artist', id: String((c.person as any).artistId) } : { kind: 'person', id: String(c.person.id) } }); }}>
        <Avatar name={c.person.name} uri={c.person.avatar || undefined} size={small ? 27 : 38} />
      </Press>
      <View style={{ flex: 1, gap: 1 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
          <T muted weight="semi" size={13.5} numberOfLines={1} style={{ flexShrink: 1 }}>{c.person.name}</T>
          {c.person.verified ? <VerifiedBadge of={c.person} tone={c.person.verified} size={14} owner={(c.person as any).owner} /> : null}
          {c.creator ? <T weight="semi" size={13.5}>{t('creator')}</T> : null}
          {c.hidden ? <Icon name="eye-off-outline" size={13} color={colors.muted} /> : null}
          {c.pinned ? <Icon name="w-pin-on" size={13} color={colors.muted} /> : null}
        </View>
        {c.body ? <RichText text={c.body} size={16} style={{ lineHeight: 22 }} /> : null}
        {c.body ? <Translated text={c.body} /> : null}
        {c.media?.kind === 'image' ? (
          <Press onPress={() => setViewing(c.media!.url)} onLongPress={() => menu(c)} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', marginTop: 2 }}>
            <Image source={{ uri: c.media.url }} style={{ width: 150, height: Math.min(220, 150 * ((c.media.height || 4) / (c.media.width || 3))), borderRadius: 8, backgroundColor: colors.card }} contentFit="cover" />
          </Press>
        ) : c.media?.kind === 'sticker' ? (
          <Image source={{ uri: c.media.url }} style={{ width: 110, height: 110, alignSelf: rtl ? 'flex-end' : 'flex-start' }} contentFit="contain" />
        ) : c.media?.kind === 'voice' ? (
          <Press onPress={() => hear(c)} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 38, borderRadius: 19, backgroundColor: colors.card, marginTop: 2 }}>
            <Icon name={hearing === c.id && voiceStatus.playing ? 'pause' : 'play'} size={16} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              {Array.from({ length: 18 }, (_, i) => {
                const done = hearing === c.id && c.media!.seconds ? (voiceStatus.currentTime || 0) / c.media!.seconds > i / 18 : false;
                return <View key={i} style={{ width: 2.5, height: 6 + ((i * 7) % 13), borderRadius: 2, backgroundColor: done ? colors.brand : colors.muted }} />;
              })}
            </View>
            <T muted size={12}>{clock(c.media.seconds)}</T>
          </Press>
        ) : null}
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 16, marginTop: 4 }}>
          <T muted size={13}>{ago(c.at)}</T>
          <Press onPress={() => startReply(c)} hitSlop={8}><T muted weight="semi" size={13}>{t('reply')}</T></Press>
          {/* The creator liked it: their picture with a small red heart. */}
          {c.creatorLiked && !c.creator ? (
            <View>
              <Avatar name={maker?.name || ''} uri={maker?.avatar || undefined} size={20} />
              <View style={{ position: 'absolute', right: -5, bottom: -3, width: 13, height: 13, borderRadius: 7, backgroundColor: colors.sheet, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="heart" size={10} color={LIKED} />
              </View>
            </View>
          ) : null}
          <Press onPress={() => dislike(c)} hitSlop={8} accessibilityState={{ selected: Boolean(c.disliked) }}><Icon name={c.disliked ? 'thumbs-down' : 'thumbs-down-outline'} size={15} color={colors.muted} /></Press>
        </View>
      </View>
      <Press onPress={() => like(c)} hitSlop={8} accessibilityLabel={t('likeWord')} accessibilityState={{ selected: c.liked }} style={{ width: 34, alignItems: 'center', paddingTop: 8 }}>
        <Pop on={c.liked}><Icon name={c.liked ? 'w-heart-on' : 'w-heart'} size={21} color={c.liked ? LIKED : colors.muted} /></Pop>
        <T muted size={12.5}>{c.likes ? short(c.likes) : ' '}</T>
      </Press>
    </Pressable>
  );

  const [barH, setBarH] = useState(150);
  // Your own wave: Comments and Likes side by side, a swipe or a tap between them.
  const [page, setPage] = useState<'comments' | 'likes'>('comments'); const [across, setAcross] = useState(0);
  const slideTo = useSharedValue(0);
  useEffect(() => { setPage('comments'); slideTo.value = 0; }, [opened?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const turn = (to: 'comments' | 'likes') => { Keyboard.dismiss(); setPage(to); slideTo.value = withTiming(to === 'likes' ? 1 : 0, { duration: 240, easing: Easing.out(Easing.cubic) }); };
  const sideways = Gesture.Pan().enabled(Boolean(wave?.mine)).activeOffsetX([-24, 24]).failOffsetY([-14, 14]).simultaneousWithExternalGesture(listGesture).onEnd((e) => { const left = e.translationX < -40 || e.velocityX < -600; const right = e.translationX > 40 || e.velocityX > 600; if (left || right) runOnJS(turn)((rtl ? right : left) ? 'likes' : 'comments'); });
  const pages = useAnimatedStyle(() => ({ transform: [{ translateX: slideTo.value * across * (rtl ? 1 : -1) }] as any }), [across, rtl]);
  const [writing, setWriting] = useState(false);
  // Photo, sticker, name and voice: inside the box until you write, then in a row under it.
  const small = !writing && !draft && !attach && !panel;
  const tools = [
    <Press key="0" onPress={pickPhoto} hitSlop={6}><Icon name="w-photo" size={22} /></Press>,
    <Press key="1" onPress={() => { if (!account.token) { close(); router.push('/account'); return; } Keyboard.dismiss(); setPanel((p) => !p); if (!stickers) loadStickers(); }} hitSlop={6}><Icon name="w-sticker" size={22} color={panel ? colors.brandInk : colors.text} /></Press>,
    <Press key="2" onPress={() => { setDraft((d) => (d && !/\s$/.test(d) ? d + ' @' : d + '@')); setPanel(false); input.current?.focus(); }} hitSlop={6}><Icon name="w-at" size={22} /></Press>,
    <Press key="3" onPress={startVoice} hitSlop={6}><Icon name="w-mic" size={22} /></Press>,
  ];
  const bar = useAnimatedStyle(() => ({ opacity: 1 - slideTo.value }));
  const chosen = () => setMenuFor({ title: t('filterComments'), items: [...([['top', 'sortTopC', 'flame-outline'], ['new', 'sortNewC', 'time-outline'], ...(!wave?.mine && (list || []).some((c) => c.creator || c.replies?.some((r) => r.creator)) ? [['creator', 'fromCreator', 'person-outline']] : []), ['media', 'withMediaC', 'image-outline']] as [typeof sort, any, string][]).map(([k, label, icon]) => ({ icon, label: t(label), on: sort === k, onPress: () => setSort(k) })), { icon: 'search-outline', label: t('searchComments'), onPress: () => setFinding('') }] as MenuItem[] });
  const tab = (k: 'comments' | 'likes', label: string) => (
    <Press key={k} onPress={() => turn(k)} accessibilityState={{ selected: page === k }} style={{ height: 44, justifyContent: 'center' }}>
      <T weight="bold" size={14.5} style={{ color: page === k ? colors.text : colors.muted }}>{label}</T>
      {page === k ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, backgroundColor: colors.solid }} /> : null}
    </Press>
  );
  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={close}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <Pressable style={{ flex: 1 }} onPress={close} />
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: sheetH, backgroundColor: colors.sheet, borderTopLeftRadius: 30, borderTopRightRadius: 30, overflow: 'hidden' }, sheet]}>
        <GestureDetector gesture={drag}>
        {wave?.mine ? (
        <View collapsable={false} style={{ flexDirection: dir, alignItems: 'center', gap: 24, height: 45, paddingHorizontal: 16, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
          {tab('comments', t('commentsTabN', { n: short(count) }))}{tab('likes', t('likesTabN', { n: short(wave.likes) }))}
          <View style={{ flex: 1 }} />
          {page === 'comments' ? <Press onPress={chosen} hitSlop={8} accessibilityLabel={t('filterComments')}><Icon name="options-outline" size={22} /></Press> : null}
          <Press onPress={close} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close" size={24} /></Press>
        </View>
        ) : (
        <View collapsable={false} style={{ paddingTop: 10 }}>
          <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)' }} />
          <View style={{ flexDirection: dir, alignItems: 'center', paddingTop: 13, paddingBottom: 6, paddingHorizontal: 15 }}>
            <View style={{ width: 58, flexDirection: dir }}>{list?.length ? <Press onPress={chosen} hitSlop={10} accessibilityLabel={t('filterComments')}><Icon name="w-sliders" size={24} /></Press> : null}</View>
            <T weight="bold" size={16.5} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{count === 1 ? t('oneComment') : short(count) + ' ' + t('commentsWord')}</T>
            <View style={{ width: 58, flexDirection: dir, justifyContent: 'flex-end', alignItems: 'center', gap: 12 }}>
              {list?.length ? <Press onPress={() => setFinding((x) => (x === null ? '' : null))} hitSlop={{ top: 10, bottom: 10, left: 8, right: 4 }} accessibilityLabel={t('searchComments')}><Icon name="w-search" size={22} /></Press> : null}
              <Press onPress={close} hitSlop={{ top: 10, bottom: 10, left: 4, right: 10 }} accessibilityLabel={t('closeWord')}><Icon name="w-close" size={24} /></Press>
            </View>
          </View>
        </View>
        )}
        </GestureDetector>
        <GestureDetector gesture={sideways} touchAction="pan-y">
        <Animated.View collapsable={false} onLayout={(e) => setAcross(e.nativeEvent.layout.width)} style={[{ flex: 1 }, pages]}>
        {wave?.mine ? <View style={{ position: 'absolute', top: 0, bottom: 0, [rtl ? 'right' : 'left']: across, width: across } as any}>{across && (page === 'likes' || wave.likes) ? <LikesPage wave={wave} on={page === 'likes'} onClose={close} /> : null}</View> : null}
        {finding !== null ? (
          <View style={{ height: 44, marginHorizontal: 12, marginTop: 6, marginBottom: 6, borderRadius: 22, backgroundColor: colors.card, flexDirection: dir, alignItems: 'center', gap: 9, paddingHorizontal: 15 }}>
            <Icon name="w-search" size={19} color={colors.muted} />
            <TextInput autoFocus value={finding} onChangeText={setFinding} placeholder={t('searchComments')} placeholderTextColor={colors.muted} style={{ flex: 1, minWidth: 0, color: colors.text, ...font.medium, fontSize: 15.5, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
            <Press onPress={() => { setFinding(null); Keyboard.dismiss(); }} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="w-close" size={19} color={colors.muted} /></Press>
          </View>
        ) : null}
        <GestureDetector gesture={Gesture.Simultaneous(pullList, listGesture)}>
        <Animated.ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" bounces={false} onScroll={onList} onMomentumScrollEnd={nearEnd} onScrollEndDrag={nearEnd} scrollEventThrottle={16} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: barH + kb + 20 }}>
          {wave?.mine ? (
            <View style={{ flexDirection: dir, gap: 9, paddingTop: 15, paddingBottom: 14, marginHorizontal: -4, borderBottomWidth: 0.5, borderBottomColor: colors.line, marginBottom: 8 }}>
              <Avatar name={wave.author.name} uri={wave.author.avatar || undefined} size={36} />
              <View style={{ flex: 1, gap: 2 }}>
                <T size={13} muted numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{wave.author.name} · <T size={13} style={{ color: ink(colors, '#20a9c4') }}>{t('creator')}</T></T>
                <T size={15} style={{ textAlign: rtl ? 'right' : 'left', writingDirection: 'auto' as any }}>{wave.caption || t(wave.kind === 'photo' ? 'postedPhoto' : 'postedVideo')} <T size={13} muted>{ago(wave.at)}</T></T>
              </View>
            </View>
          ) : null}
          {!list && failed ? <LoadFailed again={read} /> : !list ? <ActivityIndicator color={colors.muted} style={{ marginTop: 20 }} /> : !list.length ? wave?.mine ? <T size={13.5} muted style={{ textAlign: 'center', marginTop: Math.max(40, sheetH * 0.16) }}>{t('commentsAppear')}</T> : (
            <View style={{ alignItems: 'center', marginTop: 40, gap: 6 }}>
              <T weight="bold" size={16}>{t('noCommentsYet')}</T>
              <T muted size={13}>{t('startTheConversation')}</T>
            </View>
          ) : !looked.length ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noneMatch')}</T> : <View key={sort}>{looked.slice(0, shownCount).map((c) => (
            <View key={c.k || c.id}>
              {row(c)}
              {c.replies?.length ? (
                <View style={{ [rtl ? 'paddingRight' : 'paddingLeft']: 46 }}>
                  {open[c.id] ? c.replies.map((r) => row(r, true)) : null}
                  <Press onPress={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingVertical: 7 }}>
                    <View style={{ width: 22, height: 1, backgroundColor: colors.line }} />
                    <T muted weight="semi" size={13}>{open[c.id] ? t('hideReplies') : t('viewReplies').replace('{n}', String(c.replies.length))}</T>
                    <Icon name={open[c.id] ? 'chevron-up' : 'chevron-down'} size={13} color={colors.muted} />
                  </Press>
                </View>
              ) : null}
            </View>
          ))}{more ? <ActivityIndicator color={colors.muted} style={{ marginVertical: 14 }} /> : null}</View>}
        </Animated.ScrollView>
        </GestureDetector>
        </Animated.View>
        </GestureDetector>
        <Animated.View pointerEvents={page === 'likes' ? 'none' : 'auto'} onLayout={(e) => setBarH(e.nativeEvent.layout.height)} style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.sheet, borderTopWidth: 0.5, borderTopColor: 'rgba(255,255,255,0.1)', paddingBottom: kb ? 8 : insets.bottom + 8 }, rides, bar]}>
          {people.length ? (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: 220 }}>
              {people.map((p) => (
                <Press key={p.id} onPress={() => mention(p.username)} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 }}>
                  <Avatar name={p.name} uri={p.avatar || undefined} size={34} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={14} numberOfLines={1}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={12} /> : null}</View>
                    <T muted size={12}>@{p.username}</T>
                  </View>
                </Press>
              ))}
            </ScrollView>
          ) : null}
          {replyTo ? (
            <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 }}>
              <T muted size={12}>{t('replyingTo')} {replyTo.person.name}</T>
              <Press onPress={() => setReplyTo(null)} hitSlop={8}><Icon name="close" size={16} color={colors.muted} /></Press>
            </View>
          ) : null}
          {/* One tap puts the emoji in the comment. */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 9 }}>
            {['😂', '🔥', '😍', '👏', '😮', '🥲', '🚗'].map((e) => <Press key={e} onPress={() => { setDraft((d) => d + e); input.current?.focus(); }} hitSlop={6} scaleTo={0.85} accessibilityLabel={e}><T maxFontSizeMultiplier={1.1} style={{ fontSize: 26, lineHeight: 34 }}>{e}</T></Press>)}
          </View>
          {attach ? (
            <View style={{ flexDirection: dir, paddingHorizontal: 16, paddingTop: 8 }}>
              <View>
                <Image source={{ uri: attach.uri }} style={{ width: 64, height: 64, borderRadius: 8 }} contentFit="cover" />
                <Press onPress={() => setAttach(null)} hitSlop={8} style={{ position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={14} color="#fff" /></Press>
              </View>
            </View>
          ) : null}
          {rec !== null ? (
            // Recording a voice note.
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, height: 52 }}>
              <Press onPress={() => endVoice(false)} hitSlop={8}><Icon name="trash-outline" size={22} color={colors.muted} /></Press>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand }} />
              <T weight="bold" size={15} style={{ flex: 1 }}>{clock(recSec)} / 1:00</T>
              <Press onPress={() => endVoice(true)} hitSlop={8}><Icon name="arrow-up-circle" size={36} color={colors.brandInk} /></Press>
            </View>
          ) : (
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingTop: 10 }}>
            {account.listener?.artist
              ? <Avatar name={inWaves(account.listener.artist).name} uri={inWaves(account.listener.artist).avatar || undefined} size={38} />
              : <Avatar name={account.listener?.name || ''} uri={account.listener?.avatar || undefined} size={38} />}
            <View style={{ flex: 1, justifyContent: 'center' }}>
            <TextInput ref={input} onFocus={() => { setPanel(false); setWriting(true); }} onBlur={() => setWriting(false)} value={draft} onChangeText={setDraft} placeholder={replyTo ? t('addReply') : t('addComment')} placeholderTextColor={colors.muted} maxLength={500} onSubmitEditing={send} returnKeyType="send" blurOnSubmit={false}
              style={{ height: 46, paddingHorizontal: 16, [rtl ? 'paddingLeft' : 'paddingRight']: small ? 152 : 16, borderRadius: 23, backgroundColor: colors.card, color: colors.text, ...font.regular, fontSize: 15.5, writingDirection: 'auto', textAlign: rtl ? 'right' : 'left', outlineStyle: 'none' } as any} />
            {small ? <View style={{ position: 'absolute', [rtl ? 'left' : 'right']: 13, flexDirection: dir, gap: 12 } as any}>{tools}</View> : null}
            </View>
            {busy ? <ActivityIndicator color={colors.muted} /> : draft.trim() || attach ? <Press onPress={send} hitSlop={8}><Icon name="arrow-up-circle" size={34} color={colors.brandInk} /></Press> : null}
          </View>
          )}
          {/* Photo, sticker, mention and voice, like TikTok's comment tools. */}
          {rec === null && !small ? (
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 22, paddingHorizontal: 58, paddingTop: 10 }}>
              {tools}
            </View>
          ) : null}
          {panel ? (
            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 260, marginTop: 8 }} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 8 }}>
              {recent.length ? <T muted weight="bold" size={12} style={{ marginBottom: 6 }}>{t('recentlyUsed')}</T> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {recent.map((st) => (
                  <Press key={'r' + st.path} onPress={() => sendSticker(st)} style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: colors.card, overflow: 'hidden' }}><Image source={{ uri: st.url }} style={{ width: '100%', height: '100%' }} contentFit="contain" /></Press>
                ))}
              </View>
              <T muted weight="bold" size={12} style={{ marginTop: 10, marginBottom: 6 }}>{t('savedStickers')}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Press onPress={addSticker} style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
                  {busy ? <ActivityIndicator color={colors.muted} /> : <Icon name="add" size={28} color={colors.muted} />}
                </Press>
                {(stickers || []).map((st) => (
                  <Press key={'s' + st.path} onPress={() => sendSticker(st)} onLongPress={() => Alert.alert(t('removeSticker'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'default', onPress: () => { setStickers((l) => (l || []).filter((x) => x.path !== st.path)); if (st.id) api(`/api/app/w/stickers/${st.id}`, { method: 'DELETE', token: account.token }).catch(() => {}); } }])}
                    style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: colors.card, overflow: 'hidden' }}>
                    <Image source={{ uri: st.url }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
                  </Press>
                ))}
                {stickers === null ? <ActivityIndicator color={colors.muted} /> : null}
              </View>
            </ScrollView>
          ) : null}
        </Animated.View>
      </Animated.View>
      {viewing ? (
        <Pressable onPress={() => setViewing(null)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
          <Image source={{ uri: viewing }} style={{ width: '100%', height: '80%' }} contentFit="contain" />
          <View style={{ position: 'absolute', top: insets.top + 10, right: 16 }}><Icon name="close" size={28} color="#fff" /></View>
        </Pressable>
      ) : null}
      <MenuSheet inside open={Boolean(menuFor)} onClose={() => setMenuFor(null)} title={menuFor?.title} items={[...(menuFor?.items || []), ...(menuFor?.of ? fullMenu.items(full).filter((x) => !(wave?.mine && x.icon === 'trash-outline')).map((x) => (x.icon === 'create-outline' ? { ...x, onPress: () => { close(); setTimeout(x.onPress, 280); } } : x)) : [])]} />
      {fullMenu.sheet}
      <ToastHost />
      </GestureHandlerRootView>
    </Modal>
  );
}
