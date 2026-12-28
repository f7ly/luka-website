// A new email for the account: the new address, then it's really you, then the code sent to it.
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, View } from 'react-native';
import { goBack } from '../lib/goBack';
import { CodeBoxes } from '../components/CodeBoxes';
import { ProveSheet, type Proof } from '../components/ProveSheet';
import { Asked, BigField, OnButton } from '../components/BigField';
import { PageHead } from '../components/kit';
import { T } from '../components/ui';
import { toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';

export default function ChangeEmail() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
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
  /** The first email needs only its own code; anything else is asked about first. */
  const next = async () => {
    if (!ok || busy) return;
    if (account.listener?.email) { setAsk(true); return; }
    setBusy(true); setError('');
    try { await proved({}); } catch (e: any) { if (e?.status === 403) setAsk(true); else setError(e?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  const confirm = async (v: string) => {
    if (busy || !sent) return;
    setBusy(true); setError('');
    try {
      const r = await api<{ email: string }>('/api/app/me/email/confirm', { method: 'POST', token: account.token, body: { ticket: sent.ticket, code: v } });
      account.emailChanged(r.email); toast(t('emailChanged')); goBack();
    } catch (e: any) { setError(e?.message || t('somethingWrong')); setCode(''); setWrong((n) => n + 1); if (e?.status === 410) setSent(null); } finally { setBusy(false); }
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={t(account.listener?.email ? 'changeEmail' : 'addEmail')} onBack={() => (sent ? (setSent(null), setCode(''), setError('')) : goBack())} />
      <Asked title={t(sent ? 'codeTitle' : 'askEmail')}>
        {sent ? <View style={{ marginTop: 16 }}>
          <CodeBoxes value={code} onChange={setCode} digits={sent.digits} onFull={confirm} busy={busy} wrong={wrong} />
          <T size={15.5} style={{ marginTop: 14, color: error ? colors.danger : colors.muted, textAlign: start }}>{error || t('codeSent', { email: sent.sentTo })}</T>
          {busy ? <ActivityIndicator color={colors.muted} style={{ marginTop: 14 }} /> : null}
        </View> : <BigField latin value={email} onChange={(v) => { setError(''); setEmail(v); }} hint={t('newEmail')} note={error || (account.listener?.email ? t('changeEmailNote', { email: account.listener.email }) : '')} bad={Boolean(error)} autoFocus autoCapitalize="none" keyboardType="email-address" textContentType="emailAddress" maxLength={254} onSubmitEditing={next} />}
      </Asked>
      <View style={{ flex: 1 }} />
      {sent ? null : <View style={{ alignItems: rtl ? 'flex-start' : 'flex-end', paddingHorizontal: 22, paddingBottom: 18 }}><OnButton label={t('continue')} off={!ok} busy={busy} onPress={next} /></View>}
      <ProveSheet open={ask} onClose={() => setAsk(false)} onProof={proved} title={t('proveTitle')} note={t('proveEmailNote')} action={t('continue')} />
    </KeyboardAvoidingView>
  );
}
