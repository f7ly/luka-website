// One support ticket as a conversation: the listener's messages and LuKa Studio's replies, and a box
// to reply. Opened from "My tickets" or from the alert when LuKa replies. Read again every 15 seconds.
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Icon, Press, T, useRow, VerifiedBadge } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { api } from '../../lib/api';
import { useSettings } from '../../lib/settings';

type Message = { from: 'me' | 'luka'; message: string; image: string; at: string };
type Ticket = { id: number; status: 'open' | 'in_progress' | 'closed'; createdAt: string; messages: Message[] };

const statusText = (t: (k: any) => string, status: string) => (status === 'closed' ? t('ticketClosed') : status === 'in_progress' ? t('ticketInProgress') : t('ticketOpen'));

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
  useEffect(() => { load(); const timer = setInterval(load, 15000); return () => clearInterval(timer); }, [load]);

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
        <Press onPress={() => (router.canGoBack() ? router.back() : router.replace('/support'))} hitSlop={10}><Icon name="chevron-back" size={26} flip /></Press>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={18}>{t('ticketNumber', { n: id })}</T>
          {ticket ? <T muted size={13}>{statusText(t, ticket.status)}</T> : null}
        </View>
      </View>

      <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ padding: 18, gap: 18, paddingBottom: 30 }}>
        {!ticket && !error ? <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} /> : null}
        {error && !ticket ? <T muted style={{ textAlign: 'center', marginTop: 40 }}>{error}</T> : null}
        {ticket?.messages.map((m, i) => {
          const mine = m.from === 'me';
          return (
            <View key={i} style={{ alignItems: mine !== rtl ? 'flex-end' : 'flex-start', gap: 6 }}>
              <View style={[row, { alignItems: 'center', gap: 7 }]}>
                {mine
                  ? <Avatar name={me?.name || ''} uri={me?.avatar} size={22} />
                  : <Image source={require('../../../assets/icon.png')} style={{ width: 22, height: 22, borderRadius: 11 }} />}
                <T weight="bold" size={13}>{mine ? me?.name : 'LuKa Studio'}</T>
                {mine && me?.verified ? <VerifiedBadge size={12} /> : null}
                <T muted size={11}>{time(m.at)}</T>
              </View>
              <View style={{ maxWidth: '86%', paddingHorizontal: 14, paddingVertical: 11, borderRadius: 18, backgroundColor: mine ? colors.raised : 'transparent', borderWidth: mine ? 0 : 1, borderColor: colors.faint }}>
                {m.message ? <T size={15} style={{ lineHeight: 23 }}>{m.message}</T> : null}
                {m.image ? <Image source={{ uri: m.image }} style={{ width: 220, height: 220, borderRadius: 12, marginTop: m.message ? 8 : 0 }} contentFit="cover" /> : null}
              </View>
            </View>
          );
        })}
        {closed ? <T muted size={13} style={{ textAlign: 'center', marginTop: 6 }}>{t('ticketClosedNote')}</T> : null}
      </ScrollView>

      {ticket && !closed ? (
        <View style={[row, { alignItems: 'flex-end', gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: insets.bottom + 10, borderTopWidth: 1, borderTopColor: colors.faint }]}>
          <TextInput value={draft} onChangeText={setDraft} placeholder={t('ticketReplyHere')} placeholderTextColor={colors.muted} multiline maxLength={5000}
            style={{ flex: 1, maxHeight: 120, minHeight: 44, fontFamily: font.regular, fontSize: 15, color: colors.text, textAlign: rtl ? 'right' : 'left', backgroundColor: colors.raised, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }} />
          <Press onPress={send} disabled={busy || !draft.trim()} scaleTo={0.9}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: draft.trim() ? colors.text : colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            {busy ? <ActivityIndicator color={colors.bg} /> : <Icon name="arrow-up" size={20} color={draft.trim() ? colors.bg : colors.muted} />}
          </Press>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
