// Settings › Security: how you sign in, what protects the account, the phones signed in and what happened lately.
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Share, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import type { WordKey } from '../lib/i18n';
import { useWays } from '../lib/config';
import { useSettings } from '../lib/settings';
import { askWay, isOutside, WAY, WAYS, type Way } from '../lib/ways';
import { lockAvailable, useAppLockSetting } from './AppLock';
import { ProveSheet, SECURITY, type Proof, type Security } from './ProveSheet';
import { Icon, Press, T } from './ui';
import { Band, MainButton, MenuRow, Named } from './kit';
import { ago } from '../lib/social';
import { MenuSheet, toast } from './WaveSheets';

const WORDS: Record<string, [any, WordKey, boolean?]> = {
  signin: ['log-in-outline', 'logSignin'], signup: ['person-add-outline', 'logSignup'], password: ['key-outline', 'logPassword'], email: ['mail-outline', 'logEmail'],
  'wrong-password': ['alert-circle-outline', 'logWrongPassword', true], 'wrong-code': ['alert-circle-outline', 'logWrongCode', true], locked: ['ban-outline', 'logLocked', true],
  'way-on': ['link-outline', 'logWayOn'], 'way-off': ['unlink-outline', 'logWayOff'],
  'two-step-on': ['shield-checkmark-outline', 'logTwoOn'], 'two-step-off': ['shield-outline', 'logTwoOff', true], 'backup-new': ['refresh-outline', 'logBackupNew'], 'backup-used': ['key-outline', 'logBackupUsed'],
};

type Device = { id: string; at: string; active: boolean; current: boolean; by: string; place: string; phone: string };
const DEVICES = '/api/app/w/history/account';
export function SecurityPage({ part, when }: { part: 'security' | 'security-log'; when: (at: string) => string }) {
  const { t, colors, rtl, lang } = useSettings(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const account = useAccount();
  const [data, setData] = useState<Security | null>(peek<Security>(SECURITY, account.token) || null);
  const [failed, setFailed] = useState('');
  const [ask, setAsk] = useState<'' | 'on' | 'off' | 'codes'>('');
  // Google, Telegram and Discord: connected or not, one at a time.
  const open = useWays(); const [tie, setTie] = useState<Way | null>(null); const [tying, setTying] = useState(false); const tied = Boolean(tie && data?.ways?.includes(tie)); const wasTied = useRef(false); if (tying) wasTied.current = tied;
  const [number, setNumber] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const [lock, setLock] = useAppLockSetting();
  const [phones, setPhones] = useState<Device[]>(peek<{ sessions: Device[] }>(DEVICES, account.token)?.sessions || []); const [one, setOne] = useState<Device | null>(null); const [others, setOthers] = useState(false);
  const readPhones = () => api<{ sessions: Device[] }>(DEVICES, { token: account.token }).then((r) => setPhones(r.sessions || [])).catch(() => {});
  const out = (id?: string) => { setPhones((l) => l.filter((x) => (id ? x.id !== id : x.current))); api(DEVICES + (id ? '/' + id : ''), { method: 'DELETE', token: account.token }).then(() => load()).catch((e: any) => { toast(e?.message || t('somethingWrong')); }).finally(readPhones); };
  const load = () => api<Security>(SECURITY, { token: account.token }).then((r) => { setData(r); setFailed(''); }).catch((e: any) => setFailed(e?.message || t('somethingWrong')));
  // Read again each time it's back on screen; with no answer it keeps trying by itself.
  useFocusEffect(useCallback(() => { load(); if (part === 'security') readPhones(); const id = setInterval(() => { if (!peek(SECURITY, account.token)) load(); }, 4000); return () => clearInterval(id); }, [account.token])); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <View style={{ alignItems: 'center', gap: 12, marginTop: 40 }}><ActivityIndicator color={colors.muted} />{failed ? <T muted size={14} style={{ textAlign: 'center', paddingHorizontal: 30 }}>{failed}</T> : null}</View>;

  if (part === 'security-log') return data.log.length ? <>
    {data.log.filter((x) => WORDS[x.kind]).map((x) => {
      const [icon, word, bad] = WORDS[x.kind];
      return (
        <View key={x.id} style={{ flexDirection: dir, alignItems: 'center', gap: 18, paddingHorizontal: 20, minHeight: 64, paddingVertical: 8 }}>
          <Icon name={icon} size={26} color={bad ? colors.red : colors.text} />
          <View style={{ flex: 1, gap: 1 }}><T weight="medium" size={17} style={side}>{t(word)}</T><T muted size={13.5} style={side}>{[x.place, when(x.at)].filter(Boolean).map((v) => '\u2068' + v + '\u2069').join(' · ')}</T></View>
        </View>
      );
    })}
    <T muted size={13.5} style={{ paddingHorizontal: 20, paddingTop: 8, ...side }}>{t('securityLogNote')}</T>
  </> : <T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('nothingYet')}</T>;

  const proved = async (proof: Proof) => {
    const r = await api<{ codes?: string[] }>(ask === 'codes' ? '/api/app/me/backup-codes' : '/api/app/me/two-step', { method: 'POST', token: account.token, body: ask === 'codes' ? proof : { on: ask === 'on', ...proof } });
    setCodes(r.codes || []); setAsk('');
    if (ask === 'off') toast(t('twoStepOffDone'));
    load();
  };
  const changeWay = async (proof: Proof) => {
    if (!tie) return;
    if (tied) { const r = await api<{ ways: Way[] }>(`/api/app/me/ways/${tie}/off`, { method: 'POST', token: account.token, body: proof }); setTying(false); setData((d) => (d ? { ...d, ways: r.ways } : d)); toast(t('wayDisconnected', { way: nameWay(tie) })); } else if (isOutside(tie)) { await askWay(tie, lang, { token: account.token || '', proof }); setTying(false); }
    load();
  };
  const ways = Boolean(open.length || data.ways?.length || data.phone || data.phoneOn);
  const nameWay = (w: Way) => (isOutside(w) ? WAY[w].name : t('phoneNumber'));
  const live = phones.filter((x) => x.active).sort((a, b) => Number(b.current) - Number(a.current)); const nameOf = (x: Device) => (x.phone === 'Browser' ? t('browser') : x.current ? t(Platform.OS === 'ios' ? 'thisPhone' : 'thisDevice') : x.phone || t('signedInDevice'));
  const spaced = (c: string) => c.replace(/(\d{4})(?=\d)/g, '$1 ');
  const asText = codes.map(spaced).join('\n');
  return (
    <>
      {codes.length ? <>
        <View style={{ paddingHorizontal: 20, paddingVertical: 8, gap: 12 }}>
          <T weight="semi" size={17.5} style={side}>{t('backupCodes')}</T>
          <T muted size={13.5} style={{ lineHeight: 20 }}>{t('backupKeep')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, direction: 'ltr' } as any}>{codes.map((c) => <T key={c} selectable weight="bold" size={16} style={{ width: '50%', textAlign: 'center' }}>{spaced(c)}</T>)}</View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {([[t('copy'), () => { Clipboard.setStringAsync(asText).then(() => toast(t('copied'))).catch(() => toast(t('somethingWrong'))); }], [t('share'), () => { Share.share({ message: asText }).catch(() => {}); }], [t('backupSaved'), () => setCodes([])]] as [string, () => void][]).map(([label, go], i) => (
              <Press key={label} onPress={go} style={{ flex: 1, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: i === 2 ? colors.solid : colors.raised }}><T weight="bold" size={14} style={{ color: i === 2 ? colors.solidText : colors.text }}>{label}</T></Press>
            ))}
          </View>
        </View>
        <Band />
      </> : null}
      <MenuRow tall={64} icon="w-key" label={t('password')} value={data.hasPassword ? '' : t('setPassword')} onPress={() => router.push('/password')} />
      <MenuRow tall={64} icon="w-mail" label={t('emailLabel')} value={data.email} onPress={() => router.push('/change-email' as any)} />
      {data.hasPassword ? <MenuRow tall={64} icon="w-phone" label={t('twoStepVerification')} on={data.twoStep} onSwitch={(v) => setAsk(v ? 'on' : 'off')} /> : <MenuRow tall={64} icon="w-phone" label={t('twoStepVerification')} hint={t('twoStepNeedsPassword')} onPress={() => router.push('/password')} />}
      {data.twoStep ? <MenuRow tall={64} icon="w-doc" label={t('backupCodes')} value={t('backupLeft', { n: data.backupLeft })} onPress={() => setAsk('codes')} /> : null}
      {lockAvailable() ? <MenuRow tall={64} icon="w-face-id" label={t('appLock')} on={lock} onSwitch={(v) => { setLock(v); }} /> : null}
      {ways ? <Band /> : null}
      {ways ? <Named label={t('signInWays')}><T weight="semi" size={17.5} style={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 5, ...side }}>{t('signInWays')}</T></Named> : null}
      {data.phone || data.phoneOn ? <MenuRow tall={64} icon="w-phone" label={t('phoneNumber')} value={data.phone ? '\u2066' + data.phone + '\u2069' : t('addWord2')} onPress={() => (data.phone ? setNumber(true) : router.push({ pathname: '/phone', params: { link: '1' } } as any))} /> : null}
      {WAYS.filter(isOutside).filter((w) => open.includes(w) || data.ways?.includes(w)).map((w) => <MenuRow key={w} tall={64} image={WAY[w].logo} label={WAY[w].name} value={t(data.ways?.includes(w) ? 'connectedWord' : 'connectWord')} onPress={() => { setTie(w); setTying(true); }} />)}
      <Band />
      {live.map((x) => <MenuRow key={x.id} tall={64} icon={x.phone === 'Browser' ? 'w-globe' : 'w-phone'} label={nameOf(x)} value={x.current ? t('nowWord') : ago(x.at)} onPress={x.current ? undefined : () => setOne(x)} />)}
      <MenuRow tall={64} icon="w-history" label={t('securityLog')} onPress={() => router.push({ pathname: '/wave-settings', params: { page: 'security-log' } })} />
      {live.length > 1 ? <MainButton icon="w-sign-out" label={t('logOutOfOtherDevices')} onPress={() => setOthers(true)} style={{ marginHorizontal: 12, marginTop: 12 }} /> : null}
      <MenuSheet open={Boolean(one)} onClose={() => setOne(null)} title={one ? [nameOf(one), one.place, when(one.at), one.by === 'code' ? t('withACode') : one.by === 'password' ? t('withThePassword') : ''].filter(Boolean).map((v) => '\u2068' + v + '\u2069').join(' · ') : ''} items={one ? [{ icon: 'w-sign-out', label: t('signOut'), danger: true, onPress: () => out(one.id) }] : []} />
      <MenuSheet open={number} onClose={() => setNumber(false)} title={'\u2066' + (data.phone || '') + '\u2069'} items={[...(data.phoneOn ? [{ icon: 'w-pen' as const, label: t('phoneChange'), onPress: () => router.push({ pathname: '/phone', params: { link: '1' } } as any) }] : []), { icon: 'w-trash' as const, label: t('phoneRemove'), danger: true, onPress: () => { setTie('phone'); setTying(true); } }]} />
      <MenuSheet open={others} onClose={() => setOthers(false)} title={t('logOutOfOtherDevices2')} items={[{ icon: 'w-sign-out', label: t('logOutOfOtherDevices'), danger: true, onPress: () => out() }]} />
      <ProveSheet open={tying} onClose={() => setTying(false)} onProof={changeWay} danger={wasTied.current} title={tie === 'phone' ? t('phoneRemove') : t(wasTied.current ? 'wayDisconnect' : 'wayConnect', { way: tie ? nameWay(tie) : '' })} action={t(tie === 'phone' ? 'removeWord' : wasTied.current ? 'disconnectWord' : 'connectWord')} />
      <ProveSheet open={Boolean(ask)} onClose={() => setAsk('')} onProof={proved} codeOnly={ask === 'on'} danger={ask === 'off'}
        title={t(ask === 'codes' ? 'backupNew' : ask === 'off' ? 'twoStepTurnOff' : 'twoStepTurnOn')} note={t(ask === 'codes' ? 'backupNewNote' : ask === 'off' ? 'twoStepOffNote' : 'twoStepOnNote')} action={t(ask === 'codes' ? 'backupNew' : ask === 'off' ? 'turnOffWord' : 'turnOnWord')} />
    </>
  );
}
