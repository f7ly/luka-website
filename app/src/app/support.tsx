// Help and support inside the app, like the website's contact form. Sent from the listener's own
// account: the ticket in LuKa Studio shows their picture, name and badge.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { api } from '../lib/api';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';

export default function Support() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(0);
  // "My tickets": what this listener sent before, newest activity first.
  const [mine, setMine] = useState<{ id: number; status: string; preview: string; lastFrom: 'me' | 'luka'; updatedAt: string }[]>([]);
  // Kept up to date while the page is open (every 3 seconds), and read again on coming back to it.
  useFocusEffect(useCallback(() => {
    if (!account.token) return undefined;
    const read = () => api<{ tickets: typeof mine }>('/api/app/support', { token: account.token }).then((r) => setMine(r.tickets || [])).catch(() => {});
    read();
    const timer = setInterval(read, 3000);
    return () => clearInterval(timer);
  }, [account.token]));

  const send = async () => {
    setError('');
    if (!message.trim()) { setError(t('supportNeedMessage')); return; }
    setBusy(true);
    try {
      const res = await api<{ ticketId: number }>('/api/app/support', { method: 'POST', body: { message: message.trim() }, token: account.token });
      setMessage('');
      setSent(res.ticketId || -1);
    } catch (problem: any) {
      setError(problem?.message || t('somethingWrong'));
    } finally {
      setBusy(false);
    }
  };

  const me = account.listener;
  if (!me) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 8, paddingHorizontal: 22 }}>
        <View style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', marginBottom: 26 }}><GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} /></View>
        <T weight="bold" size={28}>{t('supportOpen')}</T>
        <T muted size={15} style={{ marginTop: 10 }}>{t('supportSignIn')}</T>
        <Press onPress={() => router.push('/account')} scaleTo={0.97} style={{ marginTop: 26, height: 52, borderRadius: 4, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={15} style={{ color: colors.solidText }}>{t('signIn')}</T>
        </Press>
      </View>
    );
  }

  const input = { fontFamily: font.regular, fontSize: 16, color: colors.text, textAlign: (rtl ? 'right' : 'left') as 'right' | 'left', borderBottomWidth: 1, borderBottomColor: colors.faint, paddingVertical: 14 };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.page }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 22, paddingBottom: insets.bottom + 40 }}>
        <View style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', marginBottom: 26 }}><GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} /></View>

        <T weight="bold" size={36} style={{ lineHeight: 50 }}>
          {t('supportTitleA')} <T size={36} style={{ color: colors.muted, lineHeight: 50 }}>{t('supportTitleB')}</T>
        </T>
        <View style={{ height: 1, backgroundColor: colors.faint, marginTop: 14, marginBottom: 34 }} />

        {sent ? (
          <View style={{ gap: 10 }}>
            <Icon name="checkmark-circle" size={44} color={colors.text} />
            <T weight="bold" size={24}>{t('supportSent')}</T>
            <T muted size={15}>{t('supportSentHint')}</T>
            {sent > 0 ? (
              <Press onPress={() => router.replace(`/ticket/${sent}`)} scaleTo={0.97} style={{ marginTop: 26, height: 52, borderRadius: 4, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={15} style={{ color: colors.solidText }}>{t('openConversation')}</T>
              </Press>
            ) : null}
            <Press onPress={() => router.back()} scaleTo={0.97} style={{ marginTop: sent > 0 ? 10 : 26, height: 52, borderRadius: 4, borderWidth: 1, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={15}>{t('done')}</T>
            </Press>
          </View>
        ) : (
          <>
            <T weight="bold" size={28}>{t('supportOpen')}</T>
            <T muted size={14} style={{ marginTop: 8, marginBottom: 18 }}>{t('supportHint')}</T>
            {/* Who is writing: the signed-in listener, as LuKa Studio will see them. */}
            <View style={[row, { alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.faint }]}>
              <Avatar name={me.name} uri={me.avatar} size={44} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={[row, { alignItems: 'center', gap: 6 }]}>
                  <T weight="bold" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{me.name}</T>
                  {me.verified ? <VerifiedBadge of={me} tone={me.verified} size={15} /> : null}
                </View>
                <T muted size={13} numberOfLines={1}>{t('supportAs')}</T>
              </View>
            </View>
            <TextInput value={message} onChangeText={setMessage} placeholder={t('supportMessage')} placeholderTextColor={colors.muted} multiline maxLength={5000}
              style={[input, { minHeight: 140, textAlignVertical: 'top', marginTop: 8 }]} />
            {error ? <T size={14} style={{ color: colors.danger, marginTop: 14 }}>{error}</T> : null}
            <Press onPress={send} disabled={busy} scaleTo={0.97}
              style={[row, { marginTop: 34, height: 54, borderRadius: 4, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 }]}>
              <T weight="bold" size={15} style={{ color: colors.solidText }}>{t('send')}</T>
              {busy ? <ActivityIndicator color={colors.solidText} /> : <Icon name="arrow-forward" size={20} color={colors.solidText} />}
            </Press>

            {mine.length ? (
              <View style={{ marginTop: 44 }}>
                <T weight="bold" size={22} style={{ marginBottom: 6 }}>{t('myTickets')}</T>
                {mine.map((tk) => (
                  <Press key={tk.id} onPress={() => router.push(`/ticket/${tk.id}`)} scaleTo={0.98}
                    style={[row, { alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.faint }]}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={[row, { alignItems: 'center', gap: 8 }]}>
                        <T weight="bold" size={15}>{t('ticketNumber', { n: tk.id })}</T>
                        <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: tk.status === 'closed' ? colors.raised : tk.lastFrom === 'luka' ? colors.solid : colors.raised }}>
                          <T weight="bold" size={11} style={{ color: tk.status !== 'closed' && tk.lastFrom === 'luka' ? colors.solidText : colors.muted }}>
                            {tk.status === 'closed' ? t('ticketClosed') : tk.lastFrom === 'luka' ? t('ticketReplied') : tk.status === 'in_progress' ? t('ticketInProgress') : t('ticketOpen')}
                          </T>
                        </View>
                      </View>
                      <T muted size={13} numberOfLines={1}>{tk.preview}</T>
                    </View>
                    <Icon name="chevron-forward" size={18} color={colors.muted} flip />
                  </Press>
                ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
