// "Confirm it's you": the password, or a code sent to the account's email. Changes to the account's security ask for it.
import { useEffect, useRef, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { awaitProof, proveWay, WAY, type Outside, type Way } from '../lib/ways';
import { Panel } from './Panel';
import { MainButton } from './kit';
import { CodeBoxes } from './CodeBoxes';
import { Press, T } from './ui';

export type Proof = { password?: string; code?: string };
export type Security = { email: string; hasPassword: boolean; twoStep: boolean; backupLeft: number; devices: number; ways?: Way[]; /** With neither an email nor a password, and in for a while: what can say it's them. */ again?: Outside[]; /** Its last four, for its own person. */ phone?: string; phoneOn?: boolean; log: { id: number; kind: string; place: string; at: string }[] };
export const SECURITY = '/api/app/me/security';

export function ProveSheet({ open, title, note, action, danger, codeOnly, onClose, onProof }: { open: boolean; title: string; note?: string; /** The button's words. */ action: string; danger?: boolean; /** Only the email's code will do. */ codeOnly?: boolean; onClose: () => void; /** Throws when it's refused: said here, and tried again. */ onProof: (proof: Proof) => Promise<void> }) {
  const { t, colors, font, rtl, lang } = useSettings();
  const account = useAccount();
  const [byCode, setByCode] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<{ sentTo: string; digits: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wrong, setWrong] = useState(0);
  const now = useRef(false);
  // Opened with Google, Telegram or Discord, no email yet: nothing to type, the server knows how they came in.
  const [bare, setBare] = useState(false); const noMail = Boolean(account.listener) && !account.listener?.email;
  const [again, setAgain] = useState<Outside[]>([]); const [going, setGoing] = useState<Outside | ''>('');
  const send = async () => {
    setError(''); setCode(''); setBusy(true);
    try { setSent(await api('/api/app/me/prove-code', { method: 'POST', token: account.token })); } catch (e: any) { setError(e?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  useEffect(() => {
    now.current = open;
    if (!open) return;
    setPassword(''); setCode(''); setSent(null); setError(''); setBusy(false); setGoing('');
    const known = peek<Security>(SECURITY, account.token); setAgain(known?.again || []);
    const none = codeOnly || known?.hasPassword === false;
    setByCode(none); setBare(noMail && known?.hasPassword === false);
    // Not known yet (Security was never opened): asked, and only then shown as an account with no password.
    if ((!known || noMail) && !codeOnly) api<Security>(SECURITY, { token: account.token }).then((s) => { if (now.current && !s.hasPassword) { setByCode(true); setBare(noMail); setAgain(s.again || []); } }).catch(() => {});
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async (proof: Proof) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await onProof(proof); } catch (e: any) {
      // Half an hour went by with the sheet open: back to asking.
      const s = bare && e?.status === 403 ? await api<Security>(SECURITY, { token: account.token }).catch(() => null) : null;
      if (s?.again?.length) { setAgain(s.again); return; }
      setError(e?.message || t('somethingWrong')); setCode(''); setWrong((n) => n + 1);
    } finally { setBusy(false); }
  };
  const goNow = useRef(go); goNow.current = go;
  // Back from there: on with what was asked. Deleting waits for its own button.
  useEffect(() => (open ? awaitProof((said) => { setGoing(''); if (said) { setError(said); return; } setError(''); setAgain([]); if (!danger) goNow.current({}); }) : undefined), [open, danger]);
  const leave = async (w: Outside) => { if (going || busy) return; setGoing(w); setError(''); try { await proveWay(w, lang, account.token); } catch (e: any) { setError(e?.message || t('somethingWrong')); } finally { setGoing(''); } };
  const start = rtl ? 'right' as const : 'left' as const;
  const ready = bare || (byCode ? !sent || code.length === sent.digits : password.length > 0);
  const button = byCode && !sent && !bare ? t('sendCode') : action;
  return (
    <Panel open={open} onClose={() => { if (!busy) onClose(); }}>
        <View style={{ paddingHorizontal: 20, gap: 14 }}>
          <T weight="bold" size={20} style={{ textAlign: start }}>{title}</T>
          {note ? <T muted size={14} style={{ textAlign: start, lineHeight: 20 }}>{note}</T> : null}
          {bare ? null : byCode ? (sent ? <>
            <T muted size={13.5} style={{ textAlign: start }}>{t('codeSent', { email: sent.sentTo })}</T>
            <CodeBoxes value={code} onChange={setCode} digits={sent.digits} onFull={(v) => { if (!danger) go({ code: v }); }} busy={busy} wrong={wrong} />
          </> : <T muted size={13.5} style={{ textAlign: start }}>{t('proveByCode')}</T>) : (
            <TextInput value={password} onChangeText={setPassword} secureTextEntry autoFocus autoCapitalize="none" autoCorrect={false} textContentType="password" placeholder={t('currentPassword')} placeholderTextColor={colors.muted} onSubmitEditing={() => { if (!danger && password) go({ password }); }}
              style={{ height: 50, borderRadius: 25, paddingHorizontal: 18, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 16, textAlign: start, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
          )}
          {error ? <T size={14} style={{ color: colors.danger, textAlign: start }}>{error}</T> : null}
          {bare && again.length ? again.map((w) => <MainButton key={w} quiet image={WAY[w].logo} label={t('withWay', { way: WAY[w].name })} busy={going === w} onPress={() => leave(w)} />)
            : <MainButton label={button} onPress={() => (bare ? go({}) : byCode ? (sent ? go({ code }) : send()) : go({ password }))} busy={busy} disabled={!ready} />}
          <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between' }}>
            <Press onPress={onClose} disabled={busy} hitSlop={8} style={{ paddingVertical: 6 }}><T weight="bold" size={14}>{t('cancel')}</T></Press>
            {byCode && sent ? <Press onPress={send} disabled={busy} hitSlop={8} style={{ paddingVertical: 6 }}><T weight="bold" size={14}>{t('resend')}</T></Press>
              : !byCode && !noMail ? <Press onPress={() => { setByCode(true); send(); }} disabled={busy} hitSlop={8} style={{ paddingVertical: 6 }}><T weight="bold" size={14}>{t('codeInstead')}</T></Press> : null}
          </View>
        </View>
    </Panel>
  );
}
