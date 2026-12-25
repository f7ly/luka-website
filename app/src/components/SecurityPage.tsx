// Settings › Security: how you sign in, what protects the account, the phones signed in and what happened lately.
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Share, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import type { WordKey } from '../lib/i18n';
import { useSettings } from '../lib/settings';
import { lockAvailable, useAppLockSetting } from './AppLock';
import { ProveSheet, SECURITY, type Proof, type Security } from './ProveSheet';
import { Icon, Press, T } from './ui';
import { toast } from './WaveSheets';

type Ui = {
  group: (title: string, children: React.ReactNode, note?: string) => React.ReactNode;
  row: (icon: any, label: string, onPress: () => void, value?: string, extra?: React.ReactNode, color?: string, hint?: string) => React.ReactNode;
  toggleRow: (label: string, hint: string, value: boolean, onChange: (v: boolean) => void) => React.ReactNode;
  when: (at: string) => string; open: (page: any) => void;
};
const WORDS: Record<string, [any, WordKey, boolean?]> = {
  signin: ['log-in-outline', 'logSignin'], signup: ['person-add-outline', 'logSignup'], password: ['key-outline', 'logPassword'], email: ['mail-outline', 'logEmail'],
  'wrong-password': ['alert-circle-outline', 'logWrongPassword', true], 'wrong-code': ['alert-circle-outline', 'logWrongCode', true], locked: ['ban-outline', 'logLocked', true],
  'two-step-on': ['shield-checkmark-outline', 'logTwoOn'], 'two-step-off': ['shield-outline', 'logTwoOff', true], 'backup-new': ['refresh-outline', 'logBackupNew'], 'backup-used': ['key-outline', 'logBackupUsed'],
};

export function SecurityPage({ part, ui }: { part: 'security' | 'security-log'; ui: Ui }) {
  const { t, colors } = useSettings();
  const account = useAccount();
  const [data, setData] = useState<Security | null>(peek<Security>(SECURITY, account.token) || null);
  const [failed, setFailed] = useState('');
  const [ask, setAsk] = useState<'' | 'on' | 'off' | 'codes'>('');
  const [codes, setCodes] = useState<string[]>([]);
  const [lock, setLock] = useAppLockSetting();
  const load = () => api<Security>(SECURITY, { token: account.token }).then((r) => { setData(r); setFailed(''); }).catch((e: any) => setFailed(e?.message || t('somethingWrong')));
  // Read again each time it's back on screen; with no answer it keeps trying by itself.
  useFocusEffect(useCallback(() => { load(); const id = setInterval(() => { if (!peek(SECURITY, account.token)) load(); }, 4000); return () => clearInterval(id); }, [account.token])); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <View style={{ alignItems: 'center', gap: 12, marginTop: 40 }}><ActivityIndicator color={colors.muted} />{failed ? <T muted size={14} style={{ textAlign: 'center', paddingHorizontal: 30 }}>{failed}</T> : null}</View>;

  if (part === 'security-log') return data.log.length ? ui.group('', data.log.filter((x) => WORDS[x.kind]).map((x) => {
    const [icon, word, bad] = WORDS[x.kind];
    return (
      <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
        <Icon name={icon} size={22} color={bad ? colors.red : colors.text} />
        <View style={{ flex: 1, gap: 2 }}><T weight="medium" size={15}>{t(word)}</T><T muted size={12}>{[x.place, ui.when(x.at)].filter(Boolean).map((v) => '\u2068' + v + '\u2069').join(' · ')}</T></View>
      </View>
    );
  }), t('securityLogNote')) : <T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('nothingYet')}</T>;

  const proved = async (proof: Proof) => {
    const r = await api<{ codes?: string[] }>(ask === 'codes' ? '/api/app/me/backup-codes' : '/api/app/me/two-step', { method: 'POST', token: account.token, body: ask === 'codes' ? proof : { on: ask === 'on', ...proof } });
    setCodes(r.codes || []); setAsk('');
    if (ask === 'off') toast(t('twoStepOffDone'));
    load();
  };
  const spaced = (c: string) => c.replace(/(\d{4})(?=\d)/g, '$1 ');
  const asText = codes.map(spaced).join('\n');
  return (
    <>
      {codes.length ? ui.group(t('backupCodes'), (
        <View style={{ padding: 16, gap: 12 }}>
          <T muted size={13.5} style={{ lineHeight: 20 }}>{t('backupKeep')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, direction: 'ltr' } as any}>{codes.map((c) => <T key={c} selectable weight="bold" size={16} style={{ width: '50%', textAlign: 'center' }}>{spaced(c)}</T>)}</View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {([[t('copy'), () => { Clipboard.setStringAsync(asText).then(() => toast(t('copied'))).catch(() => toast(t('somethingWrong'))); }], [t('share'), () => { Share.share({ message: asText }).catch(() => {}); }], [t('backupSaved'), () => setCodes([])]] as [string, () => void][]).map(([label, go], i) => (
              <Press key={label} onPress={go} style={{ flex: 1, height: 42, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: i === 2 ? colors.solid : colors.bg }}><T weight="bold" size={14} style={{ color: i === 2 ? colors.solidText : colors.text }}>{label}</T></Press>
            ))}
          </View>
        </View>
      )) : null}
      {ui.group(t('howYouSignIn'), <>
        {ui.row('key', t(data.hasPassword ? 'changePassword' : 'setPassword'), () => router.push('/password'))}
        {ui.row('mail', t('changeEmail'), () => router.push('/change-email' as any), data.email)}
      </>)}
      {ui.group(t('extraProtection'), <>
        {data.hasPassword ? ui.toggleRow(t('twoStepVerification'), t('twoStepLong'), data.twoStep, (v) => setAsk(v ? 'on' : 'off')) : ui.row('shield-checkmark', t('twoStepVerification'), () => router.push('/password'), '', null, undefined, t('twoStepNeedsPassword'))}
        {data.twoStep ? ui.row('documents', t('backupCodes'), () => setAsk('codes'), t('backupLeft', { n: data.backupLeft })) : null}
        {lockAvailable() ? ui.toggleRow(t('appLock'), t('appLockHint'), lock, (v) => { setLock(v); }) : null}
      </>)}
      {ui.group(t('signedInWhere'), <>
        {ui.row('phone-portrait', t('manageDevices'), () => ui.open('devices'), String(data.devices))}
        {ui.row('time', t('securityLog'), () => ui.open('security-log'))}
      </>)}
      <ProveSheet open={Boolean(ask)} onClose={() => setAsk('')} onProof={proved} codeOnly={ask === 'on'} danger={ask === 'off'}
        title={t(ask === 'codes' ? 'backupNew' : ask === 'off' ? 'twoStepTurnOff' : 'twoStepTurnOn')} note={t(ask === 'codes' ? 'backupNewNote' : ask === 'off' ? 'twoStepOffNote' : 'twoStepOnNote')} action={t(ask === 'codes' ? 'backupNew' : ask === 'off' ? 'turnOffWord' : 'turnOnWord')} />
    </>
  );
}
