// A new email for the account: the new address, then it's really you, then the code sent to it.
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CodeBoxes } from '../components/CodeBoxes';
import { ProveSheet, type Proof } from '../components/ProveSheet';
import { Icon, Press, T } from '../components/ui';
import { toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';

export default function ChangeEmail() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [ask, setAsk] = useState(false);
  const [sent, setSent] = useState<{ ticket: string; sentTo: string; digits: number } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wrong, setWrong] = useState(0);
  const value = email.trim().toLowerCase();
  const ok = /^\S+@\S+\.\S{2,}$/.test(value) && value !== account.listener?.email?.toLowerCase();
  const start = rtl ? 'right' as const : 'left' as const;
  const proved = async (proof: Proof) => { setSent(await api('/api/app/me/email', { method: 'POST', token: account.token, body: { email: value, ...proof } })); setAsk(false); };
  const confirm = async (v: string) => {
    if (busy || !sent) return;
    setBusy(true); setError('');
    try {
      const r = await api<{ email: string }>('/api/app/me/email/confirm', { method: 'POST', token: account.token, body: { ticket: sent.ticket, code: v } });
      account.emailChanged(r.email); toast(t('emailChanged')); router.back();
    } catch (e: any) { setError(e?.message || t('somethingWrong')); setCode(''); setWrong((n) => n + 1); if (e?.status === 410) setSent(null); } finally { setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 6, paddingHorizontal: 16, gap: 16 }}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', height: 44 }}>
        <Press onPress={() => (sent ? (setSent(null), setCode(''), setError('')) : router.back())} hitSlop={10} accessibilityLabel={t('back')} style={{ width: 44 }}><Icon name="chevron-back" size={28} flip /></Press>
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('changeEmail')}</T><View style={{ width: 44 }} />
      </View>
      {sent ? <>
        <T muted size={14.5} style={{ textAlign: start }}>{t('codeSent', { email: sent.sentTo })}</T>
        <CodeBoxes value={code} onChange={setCode} digits={sent.digits} onFull={confirm} busy={busy} wrong={wrong} />
        {busy ? <ActivityIndicator color={colors.muted} /> : null}
      </> : <>
        <T muted size={14.5} style={{ textAlign: start, lineHeight: 21 }}>{t('changeEmailNote', { email: account.listener?.email || '' })}</T>
        <TextInput value={email} onChangeText={setEmail} autoFocus autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" placeholder={t('newEmail')} placeholderTextColor={colors.muted} maxLength={254} onSubmitEditing={() => { if (ok) setAsk(true); }}
          style={{ height: 50, borderRadius: 10, paddingHorizontal: 14, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 16, textAlign: 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
        <Press onPress={() => setAsk(true)} disabled={!ok} style={{ height: 48, borderRadius: 10, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center', opacity: ok ? 1 : 0.4 }}><T weight="bold" style={{ color: colors.solidText }}>{t('continue')}</T></Press>
      </>}
      {error ? <T size={14} style={{ color: colors.danger, textAlign: start }}>{error}</T> : null}
      <ProveSheet open={ask} onClose={() => setAsk(false)} onProof={proved} title={t('proveTitle')} note={t('proveEmailNote')} action={t('continue')} />
    </View>
  );
}
