// Comments on a wave, like TikTok: a sheet from the bottom (drag it down to close) with the count,
// the comments (most liked first) and their replies, a heart on each with its likes, "Reply", and
// "Liked by creator" when the wave's maker liked it. The box to write stays right above the keyboard.
// Long press a comment for more (save its sticker, report, delete). Like TikTok, a comment can carry a
// photo, a sticker (saved ones and recently used, + to add your own) or a voice note (tap the mic).
import AsyncStorage from '../lib/storage';
import { requestRecordingPermissionsAsync, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from 'expo-audio';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Modal, PanResponder, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { clock, patchWave, short, withChanges, type Wave } from '../lib/waves';
import { RichText } from './RichText';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

type Media = { kind: 'image' | 'sticker' | 'voice'; path?: string; url: string; width: number; height: number; seconds: number };
type Sticker = { id?: number; path: string; url: string; width: number; height: number };
const RECENT = 'luka.recentStickers';
type C = {
  id: number; body: string; at: string; media?: Media | null; pinned?: boolean; mine: boolean; creator: boolean; likes: number; liked: boolean; creatorLiked: boolean; disliked?: boolean;
  parentId: number | null; replies?: C[]; person: { id: number; name: string; username: string; avatar: string; verified: boolean };
};

export function WaveComments({ wave: opened, onClose }: { wave: Wave | null; onClose: () => void }) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const wave = opened ? withChanges(opened) : null;
  const path = wave ? `/api/app/w/waves/${wave.id}/comments` : '';
  const [list, setList] = useState<C[] | null>(null);
  const [maker, setMaker] = useState<{ name: string; avatar: string } | null>(null);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<C | null>(null);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  // Drawn a part at a time, like TikTok's pages of comments: the first 25, more as you near the end.
  const [shownCount, setShownCount] = useState(25);
  useEffect(() => { setShownCount(25); }, [wave?.id]);
  const nearEnd = (e: any) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height * 2 > contentSize.height) setShownCount((n) => ((list?.length || 0) > n ? n + 25 : n));
  };
  const [kb, setKb] = useState(0);
  const input = useRef<any>(null);
  const sheetH = Math.round(height * 0.7);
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
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [rec, setRec] = useState<number | null>(null);
  const [recSec, setRecSec] = useState(0);
  const voice = useAudioPlayer(null);
  const voiceStatus = useAudioPlayerStatus(voice);
  const [hearing, setHearing] = useState<number | null>(null);
  useEffect(() => { if (voiceStatus.didJustFinish) setHearing(null); }, [voiceStatus.didJustFinish]);
  useEffect(() => { if (rec === null) return; const id = setInterval(() => setRecSec(Math.floor((Date.now() - rec) / 1000)), 250); return () => clearInterval(id); }, [rec]);

  const finish = () => { setShown(false); setReplyTo(null); setDraft(''); setAttach(null); setPanel(false); try { voice.pause(); } catch { /* gone */ } setHearing(null); onClose(); };
  const close = () => {
    Keyboard.dismiss();
    y.value = withTiming(sheetH, { duration: 240, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(finish)(); });
  };
  useEffect(() => {
    if (opened) { setShown(true); y.value = sheetH; y.value = withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) }); }
  }, [opened?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeRef = useRef(close);
  closeRef.current = close;
  const drag = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => { y.value = Math.max(0, g.dy); },
    onPanResponderRelease: (_, g) => { if (g.dy > 110 || g.vy > 0.9) closeRef.current(); else y.value = withTiming(0, { duration: 200 }); },
  })).current;
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setKb(e.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => {
    if (!opened) return;
    setOpen({});
    setList(peek<{ comments: C[] }>(path, account.token)?.comments || null);
    api<{ comments: C[]; creator?: { name: string; avatar: string } }>(path, { token: account.token }).then((r) => { setList(r.comments || []); setMaker(r.creator || null); }).catch(() => setList((l) => l || []));
  }, [opened?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = (list || []).reduce((n, c) => n + 1 + (c.replies?.length || 0), 0);
  const count = list ? total : wave?.comments || 0;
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
    const parent = replyTo ? (replyTo.parentId || replyTo.id) : null;
    const text = body && replyTo && replyTo.parentId ? `@${replyTo.person.username || replyTo.person.name} ${body}` : body;
    setReplyTo(null);
    const r = await api<{ comment: C }>(path, { method: 'POST', body: { body: text, parentId: parent, media }, token: account.token });
    if (parent) { setList((l) => (l || []).map((c) => (c.id === parent ? { ...c, replies: [...(c.replies || []), r.comment] } : c))); setOpen((o) => ({ ...o, [parent]: true })); }
    else setList((l) => [{ ...r.comment, replies: [] }, ...(l || [])]);
    patchWave(wave.id, { comments: (wave.comments || 0) + 1 });
  };
  const loadStickers = () => {
    AsyncStorage.getItem(RECENT).then((v) => setRecent(JSON.parse(v || '[]'))).catch(() => {});
    api<{ stickers: Sticker[] }>('/api/app/w/stickers', { token: account.token }).then((r) => setStickers(r.stickers)).catch(() => setStickers([]));
  };
  const sendSticker = async (st: Sticker) => {
    if (!account.token) { close(); router.push('/account'); return; }
    setPanel(false);
    const next = [st, ...recent.filter((x) => x.path !== st.path)].slice(0, 12);
    setRecent(next); AsyncStorage.setItem(RECENT, JSON.stringify(next)).catch(() => {});
    try { await post(draft.trim(), { kind: 'sticker', path: st.path, width: st.width, height: st.height }); setDraft(''); } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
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
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
    setBusy(false);
  };
  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 } as any);
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    try {
      const IM = require('expo-image-manipulator');
      const out = await IM.manipulateAsync(a.uri, (a.width || 0) > 1080 ? [{ resize: { width: 1080 } }] : [], { compress: 0.85, format: IM.SaveFormat.JPEG });
      setAttach({ uri: out.uri, width: out.width, height: out.height });
    } catch { setAttach({ uri: a.uri, width: a.width || 0, height: a.height || 0 }); }
    setPanel(false); setTimeout(() => input.current?.focus(), 80);
  };
  // Voice notes: tap the mic to start, then send (or the bin to throw it away). Up to a minute.
  const startVoice = async () => {
    if (!account.token) { close(); router.push('/account'); return; }
    try {
      const ok = await requestRecordingPermissionsAsync();
      if (!ok.granted) { Alert.alert(t('micAccess')); return; }
      try { voice.pause(); } catch { /* gone */ }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      Keyboard.dismiss(); setPanel(false); setRecSec(0); setRec(Date.now());
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
  };
  const endVoice = async (keep: boolean) => {
    const seconds = rec ? (Date.now() - rec) / 1000 : 0;
    setRec(null);
    try { await recorder.stop(); } catch { /* not recording */ }
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    if (!keep || !recorder.uri || seconds < 0.8) return;
    setBusy(true);
    try {
      const slot = await upload(recorder.uri, 'm4a', 'audio/mp4');
      await post('', { kind: 'voice', path: slot.path, seconds: Math.min(60, seconds) });
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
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
      catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); setAttach(photo); setDraft(body); }
      setBusy(false);
      return;
    }
    if (!body) return;
    setDraft('');
    try { await post(body, null); } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); setDraft(body); }
  };
  const like = (c: C) => {
    if (!account.token) { close(); router.push('/account'); return; }
    const on = !c.liked;
    update((x) => (x.id === c.id ? { ...x, liked: on, disliked: on ? false : x.disliked, likes: Math.max(0, x.likes + (on ? 1 : -1)), creatorLiked: wave?.mine ? on : x.creatorLiked } : x));
    if (on && c.disliked) api(`/api/app/w/comments/${c.id}/dislike`, { method: 'DELETE', token: account.token }).catch(() => {});
    api(`/api/app/w/comments/${c.id}/like`, { method: on ? 'POST' : 'DELETE', token: account.token }).catch(() => {});
  };
  const dislike = (c: C) => {
    if (!account.token) { close(); router.push('/account'); return; }
    const on = !c.disliked;
    update((x) => (x.id === c.id ? { ...x, disliked: on, ...(on && x.liked ? { liked: false, likes: Math.max(0, x.likes - 1) } : {}) } : x));
    if (on && c.liked) api(`/api/app/w/comments/${c.id}/like`, { method: 'DELETE', token: account.token }).catch(() => {});
    api(`/api/app/w/comments/${c.id}/dislike`, { method: on ? 'POST' : 'DELETE', token: account.token }).catch(() => {});
  };
  const menu = (c: C) => {
    if (!wave) return;
    const items: any[] = [];
    if (c.media && (c.media.kind === 'sticker' || c.media.kind === 'image') && c.media.path && account.token) {
      items.push({ text: t('addToStickers'), onPress: () => { api('/api/app/w/stickers', { method: 'POST', body: { path: c.media!.path, width: c.media!.width, height: c.media!.height }, token: account.token }).then(() => { setStickers(null); Alert.alert(t('addedToStickers')); }).catch(() => {}); } });
    }
    if (!c.mine && account.token) items.push({ text: t('reportComment'), onPress: () => { api(`/api/app/w/comments/${c.id}/report`, { method: 'POST', body: { reason: 'other' }, token: account.token }).catch(() => {}); setList((l) => (l || []).filter((x) => x.id !== c.id).map((x) => ({ ...x, replies: (x.replies || []).filter((r) => r.id !== c.id) }))); Alert.alert(t('reportSent')); } });
    // The wave's maker pins one comment to the top, like TikTok.
    if (wave.mine && !c.parentId) items.push({ text: c.pinned ? t('unpinWave') : t('pinWave'), onPress: () => {
      const on = !c.pinned;
      api(`/api/app/w/comments/${c.id}/pin`, { method: on ? 'POST' : 'DELETE', token: account.token }).catch(() => {});
      setList((l) => { const next = (l || []).map((x) => ({ ...x, pinned: x.id === c.id ? on : false })); return on ? [...next.filter((x) => x.id === c.id), ...next.filter((x) => x.id !== c.id)] : next; });
    } });
    if (c.mine || wave.mine) items.push({ text: t('delete'), style: 'destructive', onPress: () => remove(c) });
    if (!items.length) return;
    Alert.alert('', undefined, [...items, { text: t('cancel'), style: 'cancel' }]);
  };
  const remove = (c: C) => {
    if (!wave || !(c.mine || wave.mine)) return;
    Alert.alert(t('deleteComment'), undefined, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => {
      const gone = 1 + (c.parentId ? 0 : (c.replies?.length || 0));
      setList((l) => (l || []).filter((x) => x.id !== c.id).map((x) => ({ ...x, replies: (x.replies || []).filter((r) => r.id !== c.id) })));
      patchWave(wave.id, { comments: Math.max(0, (wave.comments || 0) - gone) });
      api(`/api/app/w/comments/${c.id}`, { method: 'DELETE', token: account.token }).catch(() => {});
    } }]);
  };
  const startReply = (c: C) => { setReplyTo(c); setTimeout(() => input.current?.focus(), 50); };

  const row = (c: C, small = false) => (
    <Pressable key={c.id} onLongPress={() => menu(c)} delayLongPress={350} style={{ flexDirection: dir, gap: 10, paddingVertical: 7 }}>
      <Press onPress={() => { close(); router.push({ pathname: '/wave-profile', params: (c.person as any).artistId ? { kind: 'artist', id: String((c.person as any).artistId) } : { kind: 'person', id: String(c.person.id) } }); }}>
        <Avatar name={c.person.name} uri={c.person.avatar || undefined} size={small ? 26 : 34} />
      </Press>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
          <T muted weight="bold" size={12} numberOfLines={1} style={{ flexShrink: 1 }}>{c.person.name}</T>
          {c.person.verified ? <VerifiedBadge size={11} owner={(c.person as any).owner} /> : null}
          {c.creator ? <T size={12} style={{ color: '#4da3e6' }}>· {t('creator')}</T> : null}
          {c.pinned ? <T muted size={12}>· {t('pinnedWord')}</T> : null}
        </View>
        {c.body ? <RichText text={c.body} size={14} /> : null}
        {c.media?.kind === 'image' ? (
          <Press onPress={() => setViewing(c.media!.url)} onLongPress={() => menu(c)} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', marginTop: 2 }}>
            <Image source={{ uri: c.media.url }} style={{ width: 150, height: Math.min(220, 150 * ((c.media.height || 4) / (c.media.width || 3))), borderRadius: 8, backgroundColor: colors.raised }} contentFit="cover" />
          </Press>
        ) : c.media?.kind === 'sticker' ? (
          <Image source={{ uri: c.media.url }} style={{ width: 110, height: 110, alignSelf: rtl ? 'flex-end' : 'flex-start' }} contentFit="contain" />
        ) : c.media?.kind === 'voice' ? (
          <Press onPress={() => hear(c)} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 38, borderRadius: 19, backgroundColor: colors.raised, marginTop: 2 }}>
            <Icon name={hearing === c.id && voiceStatus.playing ? 'pause' : 'play'} size={16} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              {Array.from({ length: 18 }, (_, i) => {
                const done = hearing === c.id && c.media!.seconds ? (voiceStatus.currentTime || 0) / c.media!.seconds > i / 18 : false;
                return <View key={i} style={{ width: 2.5, height: 6 + ((i * 7) % 13), borderRadius: 2, backgroundColor: done ? '#fe2c55' : colors.muted }} />;
              })}
            </View>
            <T muted size={12}>{clock(c.media.seconds)}</T>
          </Press>
        ) : null}
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 14, marginTop: 4 }}>
          <T muted size={12}>{ago(c.at)}</T>
          <Press onPress={() => startReply(c)} hitSlop={8}><T muted weight="bold" size={12}>{t('reply')}</T></Press>
          {/* The creator liked it: their picture with a small red heart. */}
          {c.creatorLiked && !c.creator ? (
            <View>
              <Avatar name={maker?.name || ''} uri={maker?.avatar || undefined} size={20} />
              <View style={{ position: 'absolute', right: -5, bottom: -3, width: 13, height: 13, borderRadius: 7, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="heart" size={10} color="#fe2c55" />
              </View>
            </View>
          ) : null}
          <View style={{ flex: 1 }} />
          <Press onPress={() => like(c)} hitSlop={8} style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
            <Icon name={c.liked ? 'heart' : 'heart-outline'} size={17} color={c.liked ? '#fe2c55' : colors.muted} />
            {c.likes ? <T muted size={12}>{short(c.likes)}</T> : null}
          </Press>
          <Press onPress={() => dislike(c)} hitSlop={8}>
            <Icon name={c.disliked ? 'thumbs-down' : 'thumbs-down-outline'} size={16} color={colors.muted} />
          </Press>
        </View>
      </View>
    </Pressable>
  );

  const [barH, setBarH] = useState(150);
  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={close}>
      <Pressable style={{ flex: 1 }} onPress={close} />
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: sheetH, backgroundColor: colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' }, sheet]}>
        <View {...drag.panHandlers} style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 12 }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.faint, marginBottom: 10 }} />
          <T weight="bold" size={14}>{count === 1 ? t('oneComment') : short(count) + ' ' + t('commentsWord')}</T>
          <Press onPress={close} hitSlop={10} style={{ position: 'absolute', [rtl ? 'left' : 'right']: 14, top: 18 }}><Icon name="close" size={22} /></Press>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" onScroll={nearEnd} scrollEventThrottle={64} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: barH + kb + 20 }}>
          {!list ? <ActivityIndicator color={colors.muted} style={{ marginTop: 20 }} /> : !list.length ? (
            <View style={{ alignItems: 'center', marginTop: 40, gap: 6 }}>
              <T weight="bold" size={16}>{t('noCommentsYet')}</T>
              <T muted size={13}>{t('startTheConversation')}</T>
            </View>
          ) : list.slice(0, shownCount).map((c) => (
            <View key={c.id}>
              {row(c)}
              {c.replies?.length ? (
                <View style={{ [rtl ? 'paddingRight' : 'paddingLeft']: 44 }}>
                  {open[c.id] ? c.replies.map((r) => row(r, true)) : null}
                  <Press onPress={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingVertical: 4 }}>
                    <View style={{ width: 22, height: 1, backgroundColor: colors.line }} />
                    <T muted weight="bold" size={12}>{open[c.id] ? t('hideReplies') : t('viewReplies').replace('{n}', String(c.replies.length))}</T>
                    <Icon name={open[c.id] ? 'chevron-up' : 'chevron-down'} size={13} color={colors.muted} />
                  </Press>
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>
        <View onLayout={(e) => setBarH(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, bottom: kb, backgroundColor: colors.bg, borderTopWidth: 0.5, borderTopColor: colors.line, paddingBottom: kb ? 8 : insets.bottom + 8 }}>
          {people.length ? (
            <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 220 }}>
              {people.map((p) => (
                <Press key={p.id} onPress={() => mention(p.username)} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 }}>
                  <Avatar name={p.name} uri={p.avatar || undefined} size={34} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={14} numberOfLines={1}>{p.name}</T>{p.verified ? <VerifiedBadge size={12} /> : null}</View>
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
          {/* Quick reactions, like TikTok: one tap puts the emoji in the comment. */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 8, paddingTop: 8 }}>
            {['😂', '😍', '🔥', '😭', '👏', '❤️', '😮', '🥹'].map((e) => (
              <Press key={e} onPress={() => { setDraft((d) => d + e); input.current?.focus(); }} hitSlop={4} scaleTo={0.8}><T style={{ fontSize: 26 }}>{e}</T></Press>
            ))}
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
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#fe2c55' }} />
              <T weight="bold" size={15} style={{ flex: 1 }}>{clock(recSec)} / 1:00</T>
              <Press onPress={() => endVoice(true)} hitSlop={8}><Icon name="arrow-up-circle" size={36} color="#fe2c55" /></Press>
            </View>
          ) : (
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 8 }}>
            {account.listener?.artist
              ? <Avatar name={account.listener.artist.name} uri={account.listener.artist.avatar || undefined} size={32} />
              : <Avatar name={account.listener?.name || ''} uri={account.listener?.avatar || undefined} size={32} />}
            <TextInput ref={input} onFocus={() => setPanel(false)} value={draft} onChangeText={setDraft} placeholder={replyTo ? t('addReply') : t('addComment')} placeholderTextColor={colors.faint} maxLength={500} onSubmitEditing={send} returnKeyType="send" blurOnSubmit={false}
              style={{ flex: 1, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 14, writingDirection: 'auto', outlineStyle: 'none' } as any} />
            {busy ? <ActivityIndicator color={colors.muted} /> : draft.trim() || attach ? <Press onPress={send} hitSlop={8}><Icon name="arrow-up-circle" size={34} color="#fe2c55" /></Press> : null}
          </View>
          )}
          {/* Photo, sticker, mention and voice, like TikTok's comment tools. */}
          {rec === null ? (
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 22, paddingHorizontal: 58, paddingTop: 10 }}>
              <Press onPress={pickPhoto} hitSlop={6}><Icon name="image-outline" size={22} color={colors.muted} /></Press>
              <Press onPress={() => { if (!account.token) { close(); router.push('/account'); return; } Keyboard.dismiss(); setPanel((p) => !p); if (!stickers) loadStickers(); }} hitSlop={6}><Icon name="happy-outline" size={22} color={panel ? '#fe2c55' : colors.muted} /></Press>
              <Press onPress={() => { setDraft((d) => (d && !/\s$/.test(d) ? d + ' @' : d + '@')); setPanel(false); input.current?.focus(); }} hitSlop={6}><Icon name="at" size={22} color={colors.muted} /></Press>
              <Press onPress={startVoice} hitSlop={6}><Icon name="mic-outline" size={22} color={colors.muted} /></Press>
            </View>
          ) : null}
          {panel ? (
            <ScrollView style={{ maxHeight: 260, marginTop: 8 }} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 8 }}>
              {recent.length ? <T muted weight="bold" size={12} style={{ marginBottom: 6 }}>{t('recentlyUsed')}</T> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {recent.map((st) => (
                  <Press key={'r' + st.path} onPress={() => sendSticker(st)} style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: colors.raised, overflow: 'hidden' }}><Image source={{ uri: st.url }} style={{ width: '100%', height: '100%' }} contentFit="contain" /></Press>
                ))}
              </View>
              <T muted weight="bold" size={12} style={{ marginTop: 10, marginBottom: 6 }}>{t('savedStickers')}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Press onPress={addSticker} style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                  {busy ? <ActivityIndicator color={colors.muted} /> : <Icon name="add" size={28} color={colors.muted} />}
                </Press>
                {(stickers || []).map((st) => (
                  <Press key={'s' + st.path} onPress={() => sendSticker(st)} onLongPress={() => Alert.alert(t('removeSticker'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => { setStickers((l) => (l || []).filter((x) => x.path !== st.path)); if (st.id) api(`/api/app/w/stickers/${st.id}`, { method: 'DELETE', token: account.token }).catch(() => {}); } }])}
                    style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: colors.raised, overflow: 'hidden' }}>
                    <Image source={{ uri: st.url }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
                  </Press>
                ))}
                {stickers === null ? <ActivityIndicator color={colors.muted} /> : null}
              </View>
            </ScrollView>
          ) : null}
        </View>
      </Animated.View>
      {viewing ? (
        <Pressable onPress={() => setViewing(null)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
          <Image source={{ uri: viewing }} style={{ width: '100%', height: '80%' }} contentFit="contain" />
          <View style={{ position: 'absolute', top: insets.top + 10, right: 16 }}><Icon name="close" size={28} color="#fff" /></View>
        </Pressable>
      ) : null}
    </Modal>
  );
}
