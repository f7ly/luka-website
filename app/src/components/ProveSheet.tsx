// "Confirm it's you": the password, or a code sent to the account's email. Changes to the account's security ask for it.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { CodeBoxes } from './CodeBoxes';
import { Press, T } from './ui';

export type Proof = { password?: string; code?: string };
export type Security = { email: string; hasPassword: boolean; twoStep: boolean; backupLeft: number; devices: number; log: { id: number; kind: string; place: string; at: string }[] };
export const SECURITY = '/api/app/me/security';

export function ProveSheet({ open, title, note, action, danger, codeOnly, onClose, onProof }: { open: boolean; title: string; note?: string; /** The button's words. */ action: string; danger?: boolean; /** Only the email's code will do. */ codeOnly?: boolean; onClose: () => void; /** Throws when it's refused: said here, and tried again. */ onProof: (proof: Proof) => Promise<void> }) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [byCode, setByCode] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<{ sentTo: string; digits: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wrong, setWrong] = useState(0);
  const now = useRef(false);
  const send = async () => {
    setError(''); setCode(''); setBusy(true);
    try { setSent(await api('/api/app/me/prove-code', { method: 'POST', token: account.token })); } catch (e: any) { setError(e?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  useEffect(() => {
    now.current = open;
    if (!open) return;
    setPassword(''); setCode(''); setSent(null); setError(''); setBusy(false);
    const known = peek<Security>(SECURITY, account.token);
    const none = codeOnly || known?.hasPassword === false;
    setByCode(none);
    // Not known yet (Security was never opened): asked, and only then shown as an account with no password.
    if (!known && !codeOnly) api<Security>(SECURITY, { token: account.token }).then((s) => { if (now.current && !s.hasPassword) setByCode(true); }).catch(() => {});
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async (proof: Proof) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await onProof(proof); } catch (e: any) { setError(e?.message || t('somethingWrong')); setCode(''); setWrong((n) => n + 1); } finally { setBusy(false); }
  };
  const start = rtl ? 'right' as const : 'left' as const;
  const ready = byCode ? !sent || code.length === sent.digits : password.length > 0;
  const button = byCode && !sent ? t('sendCode') : action;
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' }} onPress={busy ? undefined : onClose} accessibilityLabel={t('cancel')} />
        <View accessibilityViewIsModal style={{ backgroundColor: colors.bg, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: 20, paddingTop: 20, paddingBottom: insets.bottom + 14, gap: 14 }}>
          <T weight="bold" size={20} style={{ textAlign: start }}>{title}</T>
          {note ? <T muted size={14} style={{ textAlign: start, lineHeight: 20 }}>{note}</T> : null}
          {byCode ? (sent ? <>
            <T muted size={13.5} style={{ textAlign: start }}>{t('codeSent', { email: sent.sentTo })}</T>
            <CodeBoxes value={code} onChange={setCode} digits={sent.digits} onFull={(v) => { if (!danger) go({ code: v }); }} busy={busy} wrong={wrong} />
          </> : <T muted size={13.5} style={{ textAlign: start }}>{t('proveByCode')}</T>) : (
            <TextInput value={password} onChangeText={setPassword} secureTextEntry autoFocus autoCapitalize="none" autoCorrect={false} textContentType="password" placeholder={t('currentPassword')} placeholderTextColor={colors.muted} onSubmitEditing={() => { if (!danger && password) go({ password }); }}
              style={{ height: 50, borderRadius: 10, paddingHorizontal: 14, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 16, textAlign: start, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
          )}
          {error ? <T size={14} style={{ color: colors.danger, textAlign: start }}>{error}</T> : null}
          <Press onPress={() => (byCode ? (sent ? go({ code }) : send()) : go({ password }))} disabled={busy || !ready} style={{ height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: danger && !(byCode && !sent) ? (colors.theme ? '#d3163e' : '#fe2c55') : colors.solid, opacity: ready ? 1 : 0.4 }}>
            {busy ? <ActivityIndicator color={danger ? '#fff' : colors.solidText} /> : <T weight="bold" style={{ color: danger && !(byCode && !sent) ? '#fff' : colors.solidText }}>{button}</T>}
          </Press>
          <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between' }}>
            <Press onPress={onClose} disabled={busy} hitSlop={8} style={{ paddingVertical: 6 }}><T weight="bold" size={14}>{t('cancel')}</T></Press>
            {byCode && sent ? <Press onPress={send} disabled={busy} hitSlop={8} style={{ paddingVertical: 6 }}><T weight="bold" size={14}>{t('resend')}</T></Press>
              : !byCode ? <Press onPress={() => { setByCode(true); send(); }} disabled={busy} hitSlop={8} style={{ paddingVertical: 6 }}><T weight="bold" size={14}>{t('codeInstead')}</T></Press> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
