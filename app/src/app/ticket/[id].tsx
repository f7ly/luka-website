// One support ticket as a conversation: the listener's messages and LuKa Studio's replies, and a box
// to reply. Opened from "My tickets" or from the alert when LuKa replies. Read again every 15 seconds.
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, StatusBar, useWindowDimensions, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Icon, Press, T, useRow, VerifiedBadge } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { api, API_BASE } from '../../lib/api';
import { liveOn, onLive, subscribeLive } from '../../lib/live';
import { setOpenTicket } from '../../lib/notifications';
import { useSettings } from '../../lib/settings';

type Message = { from: 'me' | 'luka' | 'ai'; message: string; image: string; video?: string; at: string };
type Ticket = { id: number; status: 'open' | 'in_progress' | 'closed'; createdAt: string; lukaTyping?: boolean; aiTyping?: boolean; aiMode?: boolean; messages: Message[] };

const statusText = (t: (k: any) => string, status: string) => (status === 'closed' ? t('ticketClosed') : status === 'in_progress' ? t('ticketInProgress') : t('ticketOpen'));

// A video sent in the conversation: plays in place with the iPhone's own controls (full screen too).
function TicketVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer({ uri });
  return <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ width: 220, height: 300, borderRadius: 12, backgroundColor: '#000' }} contentFit="contain" nativeControls fullscreenOptions={{ enable: true }} />;
}

// A photo in the conversation at its own shape (never cut); tapping it opens it full screen.
function TicketPhoto({ uri, onOpen }: { uri: string; onOpen: () => void }) {
  const [ratio, setRatio] = useState(1);
  const width = 230;
  const height = Math.min(360, Math.max(120, width / ratio));
  return (
    <Press onPress={onOpen} scaleTo={0.97}>
      <Image source={{ uri }} style={{ width: Math.min(width, height * ratio), height, borderRadius: 12 }} contentFit="contain"
        onLoad={(e: any) => { const w = e?.source?.width; const h = e?.source?.height; if (w && h) setRatio(w / h); }} />
    </Press>
  );
}

// Three dots that rise in turn, while LuKa Studio is writing a reply.
function TypingDots({ color }: { color: string }) {
  const [step, setStep] = useState(0);
  useEffect(() => { const timer = setInterval(() => setStep((n) => (n + 1) % 3), 300); return () => clearInterval(timer); }, []);
  return (
    <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center', height: 12 }}>
      {[0, 1, 2].map((i) => <View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color, opacity: step === i ? 1 : 0.35, transform: [{ translateY: step === i ? -3 : 0 }] }} />)}
    </View>
  );
}

export default function TicketPage() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<any>(null);
  const me = account.listener;

  const load = useCallback(async () => {
    if (!account.token) return;
    try {
      const res = await api<{ ticket: Ticket }>(`/api/app/support/${Number(id)}`, { token: account.token });
      setTicket(res.ticket);
      setError('');
    } catch (problem: any) {
      setError(problem?.message || t('somethingWrong'));
    }
  }, [account.token, id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Replies and "typing" come live; the ticket also checks every 1.5 seconds when the live connection
  // is down (every 15 when it is up, just in case).
  const live = useSyncExternalStore(subscribeLive, liveOn, liveOn);
  useEffect(() => { load(); const timer = setInterval(load, live ? 15000 : 1500); return () => clearInterval(timer); }, [load, live]);
  useEffect(() => onLive((note) => { if ((note.t === 'ticket' && note.id === Number(id)) || note.t === 'alert') load(); }), [load, id]);
  useEffect(() => { setOpenTicket(Number(id)); return () => setOpenTicket(0); }, [id]);

  // A photo or a video from the phone, sent straight into the conversation.
  const [sending, setSending] = useState(false);
  const [viewing, setViewing] = useState('');
  const screen = useWindowDimensions();
  const attach = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert(t('photoAccess')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsEditing: false, quality: 0.8, videoMaxDuration: 180 });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    const video = asset.type === 'video';
    const type = video ? (/\.mov$/i.test(asset.fileName || asset.uri) ? 'video/quicktime' : 'video/mp4') : asset.mimeType === 'image/gif' ? 'image/gif' : asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
    if ((asset.fileSize || 0) > (video ? 60 : 12) * 1024 * 1024) { Alert.alert(t(video ? 'videoTooBig' : 'photoTooBig')); return; }
    setSending(true);
    try {
      const blob = await (await fetch(asset.uri)).blob();
      const res = await fetch(API_BASE + '/api/app/support/upload', { method: 'POST', headers: { 'content-type': type, authorization: `Bearer ${account.token}` }, body: blob });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data?.error || t('somethingWrong'));
      await api(`/api/app/support/${Number(id)}/reply`, { method: 'POST', body: { message: draft.trim(), file: data.url }, token: account.token });
      setDraft('');
      await load();
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 150);
    } catch (problem: any) {
      Alert.alert(problem?.message || t('somethingWrong'));
    } finally {
      setSending(false);
    }
  };

  // While the listener types, LuKa Studio sees "<name> is typing…" (one note every 2 seconds at most).
  const lastPing = useRef(0);
  const typing = (value: string) => {
    setDraft(value);
    if (!value.trim() || Date.now() - lastPing.current < 2000 || !account.token) return;
    lastPing.current = Date.now();
    api(`/api/app/support/${Number(id)}/typing`, { method: 'POST', token: account.token }).catch(() => {});
  };

  const send = async () => {
    const message = draft.trim();
    if (!message || busy) return;
    setBusy(true);
    try {
      await api(`/api/app/support/${Number(id)}/reply`, { method: 'POST', body: { message }, token: account.token });
      setDraft('');
      await load();
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 120);
    } catch (problem: any) {
      setError(problem?.message || t('somethingWrong'));
    } finally {
      setBusy(false);
    }
  };

  const time = (at: string) => { try { return new Date(at).toLocaleString(rtl ? 'ar' : 'en', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
  const closed = ticket?.status === 'closed';

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[row, { alignItems: 'center', gap: 14, paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.faint }]}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/support'))} label={t('back')} />
        <View style={{ flex: 1 }}>
          <T weight="bold" size={18}>{t('ticketNumber', { n: id })}</T>
          {ticket ? <T muted size={13}>{statusText(t, ticket.status)}</T> : null}
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ padding: 18, gap: 18, paddingBottom: 30 }}>
        {!ticket && !error ? <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} /> : null}
        {error && !ticket ? <T muted style={{ textAlign: 'center', marginTop: 40 }}>{error}</T> : null}
        {ticket?.messages.map((m, i) => {
          const mine = m.from === 'me';
          return (
            <View key={i} style={{ alignItems: mine !== rtl ? 'flex-end' : 'flex-start', gap: 6 }}>
              <View style={[row, { alignItems: 'center', gap: 7 }]}>
                {mine
                  ? <Avatar name={me?.name || ''} uri={me?.avatar} size={28} />
                  : <Image source={require('../../../assets/icon.png')} style={{ width: 28, height: 28, borderRadius: 14 }} />}
                <T weight="bold" size={15}>{mine ? me?.name : 'LuKa Studio'}</T>
                {mine && me?.verified ? <VerifiedBadge tone={me?.verified} size={14} /> : null}
                {m.from === 'ai' ? <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 7, borderWidth: 1, borderColor: colors.faint }}><T muted weight="bold" size={10}>AI</T></View> : null}
                <T muted size={11}>{time(m.at)}</T>
              </View>
              <View style={{ maxWidth: '86%', paddingHorizontal: 14, paddingVertical: 11, borderRadius: 18, backgroundColor: mine ? colors.raised : 'transparent', borderWidth: mine ? 0 : 1, borderColor: colors.faint }}>
                {m.message ? <T size={15} style={{ lineHeight: 23 }}>{m.message}</T> : null}
                {m.image ? <View style={{ marginTop: m.message ? 8 : 0 }}><TicketPhoto uri={m.image} onOpen={() => setViewing(m.image)} /></View> : null}
                {m.video ? <View style={{ marginTop: m.message ? 8 : 0 }}><TicketVideo uri={m.video} /></View> : null}
              </View>
            </View>
          );
        })}
        {(ticket?.lukaTyping || ticket?.aiTyping) && !closed ? (
          <View style={{ alignItems: rtl ? 'flex-end' : 'flex-start', gap: 6 }}>
            <View style={[row, { alignItems: 'center', gap: 7 }]}>
              <Image source={require('../../../assets/icon.png')} style={{ width: 28, height: 28, borderRadius: 14 }} />
              <T muted size={13}>{t('lukaTyping')}</T>
            </View>
            <View style={{ paddingHorizontal: 16, paddingVertical: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.faint }}>
              <TypingDots color={colors.text} />
            </View>
          </View>
        ) : null}
        {closed ? <T muted size={13} style={{ textAlign: 'center', marginTop: 6 }}>{t('ticketClosedNote')}</T> : null}
      </ScrollView>

      {ticket && !closed ? (
        <View style={[row, { alignItems: 'flex-end', gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: insets.bottom + 10, borderTopWidth: 1, borderTopColor: colors.faint }]}>
          <Press onPress={attach} disabled={sending} scaleTo={0.9} accessibilityLabel={t('attachMedia')}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            {sending ? <ActivityIndicator color={colors.text} /> : <Icon name="image-outline" size={21} color={colors.text} />}
          </Press>
          <TextInput value={draft} onChangeText={typing} placeholder={t('ticketReplyHere')} placeholderTextColor={colors.muted} multiline maxLength={5000}
            style={{ flex: 1, maxHeight: 120, minHeight: 44, fontFamily: font.regular, fontSize: 15, color: colors.text, textAlign: rtl ? 'right' : 'left', backgroundColor: colors.raised, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }} />
          <Press onPress={send} disabled={busy || !draft.trim()} scaleTo={0.9}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: draft.trim() ? colors.text : colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            {busy ? <ActivityIndicator color={colors.bg} /> : <Icon name="arrow-up" size={20} color={draft.trim() ? colors.bg : colors.muted} />}
          </Press>
        </View>
      ) : null}

      {/* Full screen: the whole photo, pinch to zoom, tap ✕ to close. */}
      <Modal visible={Boolean(viewing)} transparent animationType="fade" onRequestClose={() => setViewing('')}>
        <StatusBar hidden />
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <ScrollView maximumZoomScale={4} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
            {viewing ? <Image source={{ uri: viewing }} style={{ width: screen.width, height: screen.height }} contentFit="contain" /> : null}
          </ScrollView>
          <View style={{ position: 'absolute', top: insets.top + 10, right: 16 }}><GlassIcon icon="close" color="#fff" onPress={() => setViewing('')} /></View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
