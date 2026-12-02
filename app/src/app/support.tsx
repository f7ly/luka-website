// Help and support inside the app, like the website's contact form: name and message become a
// ticket in LuKa Studio.
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T, useRow } from '../components/ui';
import { api } from '../lib/api';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';

export default function Support() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [name, setName] = useState(account.listener?.name || '');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(0);

  const send = async () => {
    setError('');
    if (!name.trim() || !message.trim()) { setError(t('supportNeedBoth')); return; }
    setBusy(true);
    try {
      const res = await api<{ ticketId: number }>('/api/app/support', { method: 'POST', body: { name: name.trim(), message: message.trim() } });
      setSent(res.ticketId || -1);
      setMessage('');
    } catch (problem: any) {
      setError(problem?.message || t('somethingWrong'));
    } finally {
      setBusy(false);
    }
  };

  const input = { fontFamily: font.regular, fontSize: 16, color: colors.text, textAlign: (rtl ? 'right' : 'left') as 'right' | 'left', borderBottomWidth: 1, borderBottomColor: colors.faint, paddingVertical: 14 };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 22, paddingBottom: insets.bottom + 40 }}>
        <Press onPress={() => router.back()} hitSlop={10} style={{ alignSelf: 'flex-start', marginBottom: 26 }}><Icon name="chevron-back" size={26} flip /></Press>

        <T weight="bold" size={36} style={{ lineHeight: 50 }}>
          {t('supportTitleA')} <T size={36} style={{ color: colors.muted, lineHeight: 50 }}>{t('supportTitleB')}</T>
        </T>
        <View style={{ height: 1, backgroundColor: colors.faint, marginTop: 14, marginBottom: 34 }} />

        {sent ? (
          <View style={{ gap: 10 }}>
            <Icon name="checkmark-circle" size={44} color={colors.text} />
            <T weight="bold" size={24}>{t('supportSent')}</T>
            <T muted size={15}>{sent > 0 ? t('supportSentNumber', { n: sent }) : t('supportSentHint')}</T>
            <Press onPress={() => router.back()} scaleTo={0.97} style={{ marginTop: 26, height: 52, borderRadius: 4, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={15} style={{ color: colors.bg }}>{t('done')}</T>
            </Press>
          </View>
        ) : (
          <>
            <T weight="bold" size={28}>{t('supportOpen')}</T>
            <T muted size={14} style={{ marginTop: 8, marginBottom: 18 }}>{t('supportHint')}</T>
            <TextInput value={name} onChangeText={setName} placeholder={t('supportName')} placeholderTextColor={colors.muted} maxLength={120} style={input} />
            <TextInput value={message} onChangeText={setMessage} placeholder={t('supportMessage')} placeholderTextColor={colors.muted} multiline maxLength={5000}
              style={[input, { minHeight: 140, textAlignVertical: 'top', marginTop: 8 }]} />
            {error ? <T size={14} style={{ color: colors.danger, marginTop: 14 }}>{error}</T> : null}
            <Press onPress={send} disabled={busy} scaleTo={0.97}
              style={[row, { marginTop: 34, height: 54, borderRadius: 4, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 }]}>
              <T weight="bold" size={15} style={{ color: colors.bg }}>{t('send')}</T>
              {busy ? <ActivityIndicator color={colors.bg} /> : <Icon name="arrow-forward" size={20} color={colors.bg} />}
            </Press>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
