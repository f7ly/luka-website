// Send a song to someone with a few words: it reaches them as a notification and stays in their Gifts.
import * as Haptics from '../lib/haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { placeOf } from '../lib/coverSize';
import { goBack } from '../lib/goBack';
import { Avatar, GlassIcon, Press, T, useRow, VerifiedBadge, WholeCover } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';

type Person = { id: number; name: string; username: string; avatar: string; verified: boolean };

export default function Gift() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const track = catalog.byId(Number(id));
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [busy, setBusy] = useState(false);
  const [to, setTo] = useState<Person | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (!term) { setPeople([]); return; }
    setBusy(true);
    const timer = setTimeout(() => {
      api<{ people: Person[] }>('/api/app/people?q=' + encodeURIComponent(term), { token: account.token }).then((r) => setPeople((r.people || []).filter((p) => p.id !== account.listener?.id))).catch(() => setPeople([])).finally(() => setBusy(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [q, account.listener?.id]);

  const send = async () => {
    if (!to || !track) return;
    setSending(true); setError('');
    try {
      await api('/api/app/gifts', { method: 'POST', token: account.token, body: { to_id: to.id, item_id: track.id, note: note.trim() } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSent(true);
      setTimeout(() => goBack(), 900);
    } catch (e: any) { setError(String(e?.message || '')); } finally { setSending(false); }
  };

  const input = { color: colors.text, fontSize: 16, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, backgroundColor: colors.raised, textAlign: (rtl ? 'right' : 'left') as 'right' | 'left' };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40, paddingHorizontal: 16, gap: 14 }}>
        <View style={[row, { gap: 12 }]}>
          <GlassIcon icon="close" onPress={() => goBack()} label={t('cancel')} />
          <T weight="bold" size={20} style={{ flex: 1 }}>{t('giftTitle')}</T>
        </View>
        {track ? (
          <View style={[row, { gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.raised }]}>
            <WholeCover track={track} room={placeOf(52)} radius={13} />
            <View style={{ flex: 1 }}>
              <T weight="bold" size={15} numberOfLines={1}>{track.title}</T>
              <T muted size={13} numberOfLines={1}>{catalog.artistOf(track).name}</T>
            </View>
          </View>
        ) : null}

        {to ? (
          <>
            <Press onPress={() => setTo(null)} scaleTo={0.98} style={[row, { gap: 12 }]}>
              <Avatar name={to.name} uri={to.avatar} size={44} />
              <View style={{ flex: 1 }}>
                <T weight="medium" size={16} numberOfLines={1}>{to.name}</T>
                {to.username ? <T muted size={13}>@{to.username}</T> : null}
              </View>
              <T muted size={13}>{t('change')}</T>
            </Press>
            <TextInput value={note} onChangeText={setNote} placeholder={t('giftNote')} placeholderTextColor={colors.muted} maxLength={140} multiline style={[input, { minHeight: 90, textAlignVertical: 'top' }]} />
            {error ? <T size={14} style={{ color: colors.danger }}>{error}</T> : null}
            <Press haptic onPress={send} disabled={sending || sent} scaleTo={0.96} style={{ height: 50, borderRadius: 25, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              {sending ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={16} style={{ color: colors.accentText }}>{sent ? t('giftSent') : t('send')}</T>}
            </Press>
          </>
        ) : (
          <>
            <TextInput value={q} onChangeText={setQ} autoFocus autoCapitalize="none" autoCorrect={false} placeholder={t('giftSearch')} placeholderTextColor={colors.muted} style={input} />
            {busy ? <ActivityIndicator color={colors.muted} /> : null}
            {people.map((p) => (
              <Press key={p.id} onPress={() => setTo(p)} scaleTo={0.98} style={[row, { gap: 12, paddingVertical: 4 }]}>
                <Avatar name={p.name} uri={p.avatar} size={46} />
                <View style={{ flex: 1 }}>
                  <View style={[row, { gap: 5 }]}>
                    <T weight="medium" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>
                    {p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} /> : null}
                  </View>
                  {p.username ? <T muted size={13}>@{p.username}</T> : null}
                </View>
              </Press>
            ))}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
