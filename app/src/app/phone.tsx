// Coming in with a phone number: the number, then the code sent to it on WhatsApp. The same two pages add or change the
// number from Settings › Security (`link`).
import { goBack, goHome } from '../lib/goBack';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Asked, BigField, LegalLinks, OnButton, SignHead, SmallPill } from '../components/BigField';
import { CodeBoxes } from '../components/CodeBoxes';
import { ProveSheet, type Proof } from '../components/ProveSheet';
import { T } from '../components/ui';
import { MenuSheet, toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { digitsOf, GULF, gulfAt, readPhone, spaced } from '../lib/gulf';
import { phoneReady, placeKey, setJoining } from '../lib/ways';

export default function Phone() {
  const { t, colors, rtl, lang } = useSettings(); const account = useAccount(); const insets = useSafeAreaInsets();
  const link = useLocalSearchParams<{ link?: string }>().link === '1' && Boolean(account.token);
  // Their own country's key to begin with, and whatever they pick or write after.
  const [key, setKey] = useState(placeKey() || GULF[0].key); const picked = useRef(Boolean(placeKey())); const [list, setList] = useState(false); const land = gulfAt(key) || GULF[0];
  useEffect(() => { if (!picked.current) phoneReady().then((r) => { if (!picked.current && r.key) setKey(r.key); }).catch(() => {}); }, []);
  const [number, setNumber] = useState(''); const [ticket, setTicket] = useState(''); const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [wrong, setWrong] = useState(0); const [ask, setAsk] = useState(false);
  // Until another can be asked for, and whether WhatsApp says it didn't arrive.
  const [until, setUntil] = useState(0); const [left, setLeft] = useState(0); const [lost, setLost] = useState(false);
  const line = useRef<any>(null); const x = useSharedValue(0); const slide = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.abs(x.value)), transform: [{ translateX: x.value * 34 }] }));
  const go = (to: string, way = 1) => { x.value = (rtl ? -1 : 1) * way; x.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }); setError(''); setCode(''); setLost(false); setTicket(to); };
  const side = { textAlign: rtl ? 'right' as const : 'left' as const }; const read = readPhone(number, key); const good = digitsOf(number).length > 6; const shown = '\u2066+' + key + ' ' + spaced(number, key) + '\u2069';
  // One pasted with its key picks its country; the zero before it isn't needed.
  const type = (v: string) => {
    setError(''); picked.current = true; const d = digitsOf(v).slice(0, 16); const r = readPhone(d, key);
    if ('phone' in r) { setKey(r.key); setNumber(r.rest); return; }
    setNumber(d.length > 1 ? d.replace(/^0/, '') : d);
  };

  useEffect(() => {
    if (!until) return;
    const tick = () => { const n = Math.max(0, Math.ceil((until - Date.now()) / 1000)); setLeft(n); if (!n) clearInterval(id); };
    const id = setInterval(tick, 500); tick(); return () => clearInterval(id);
  }, [until]);
  // How it went on the way, for as long as the code lives.
  useEffect(() => {
    if (!ticket) return;
    let on = true; let id: any; const end = Date.now() + 5 * 60e3; let n = 0;
    const look = async () => {
      const r = await api<{ state: string }>('/api/app/phone/state', { method: 'POST', body: { ticket } }).catch(() => null);
      if (!on) return;
      if (r?.state === 'failed') { setError(''); setLost(true); return; }
      if (r?.state !== 'delivered' && Date.now() < end) id = setTimeout(look, n++ < 10 ? 3000 : 10000);
    };
    id = setTimeout(look, 2500); return () => { on = false; clearTimeout(id); };
  }, [ticket]);

  const sent = (r: { ticket: string; wait: number }) => { setUntil(Date.now() + r.wait * 1000); go(r.ticket); };
  // What was proven for the first code does for another one, on this page.
  const proof = useRef<Proof>({});
  const askLink = async (p: Proof) => {
    const r = await api<{ ticket: string; wait: number }>('/api/app/me/ways/phone', { method: 'POST', token: account.token, body: { ...p, phone: number, key, lang, was: ticket || undefined } });
    // The sheet goes first: while it's there the code's page can't be written on.
    proof.current = p.password ? p : {}; if (ask) { setAsk(false); await new Promise((k) => setTimeout(k, 420)); }
    sent(r);
  };
  const run = async (task: () => Promise<void>) => { if (busy) return; setBusy(true); setError(''); try { await task(); } catch (e: any) { setCode(''); setWrong((n) => n + 1); setError(e?.message || t('somethingWrong')); } finally { setBusy(false); } };
  const send = () => { if (!good || busy) return; if ('no' in read) { setError(t(read.no === 'wrong' ? 'phoneWrong' : link ? 'phoneFarLink' : 'phoneFar')); return; } if (link) { if (ticket && proof.current.password) run(() => askLink(proof.current)); else setAsk(true); } else run(async () => sent(await api('/api/app/phone/code', { method: 'POST', body: { phone: number, key, lang, was: ticket || undefined } }))); };
  const check = (v: string) => run(async () => {
    const asks = (await account.withWay('phone', { ticket, code: v, phone: number, key, lang })) || null;
    if (link) { toast(t('phoneAdded')); goBack(); return; }
    if (asks?.needCode) router.replace({ pathname: '/account', params: { email: asks.login, ticket: asks.ticket, to: asks.sentTo, digits: String(asks.digits), by: asks.by || '', can: (asks.can || []).join(','), toPhone: asks.to?.phone || '', toEmail: asks.to?.email || '', home: '1' } });
    else if (asks?.needMore) { setJoining({ ticket: asks.ticket || '', asks }); router.replace('/join' as any); } else goHome();
  });
  const back = () => (ticket ? go('', -1) : link || router.canGoBack() ? goBack() : router.replace('/welcome'));
  const note = error || (lost ? t(link ? 'phoneNotThereLink' : 'phoneNotThere') : '');
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <SignHead onBack={back} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <Animated.View style={slide}>
          <Asked title={t(ticket ? 'codeTitle' : 'askPhone')}>
            {ticket ? <View style={{ marginTop: 16 }}>
              <CodeBoxes now value={code} onChange={(v) => { setError(''); setCode(v); }} digits={6} onFull={check} busy={busy} wrong={wrong} />
              <T size={15.5} style={{ marginTop: 14, lineHeight: 22, color: note ? colors.danger : colors.muted, ...side }}>{note || t('phoneSentTo', { phone: shown })}</T>
            </View> : <BigField input={line} value={spaced(number, key)} onChange={type} hint={spaced(land.hint, key)} lead={number.startsWith('+') ? '' : '+' + key + ' '} leadOn onLead={() => setList(true)} leadLabel={t(`gulf_${land.name}`) + ' +' + key} latin note={error || t('phoneOnWhatsapp')} bad={Boolean(error)} autoFocus
              keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" returnKeyType="next" onSubmitEditing={send} accessibilityLabel={t('phoneNumber')} />}
          </Asked>
        </Animated.View>
        <View style={{ flex: 1, minHeight: 20 }} />
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: ticket ? 'space-between' : 'flex-end', paddingHorizontal: 22, paddingBottom: Platform.OS === 'web' ? insets.bottom + 24 : 18 }}>
          {ticket ? <SmallPill icon="w-reload" label={left ? t('resendIn', { n: `\u2066${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}\u2069` }) : t('resendShort')} off={busy || left > 0} onPress={send} /> : <OnButton label={t('continue')} busy={busy} off={!good} onPress={send} />}
          {ticket && busy ? <ActivityIndicator color={colors.text} style={{ width: 48, height: 48 }} /> : null}
        </View>
        {link || ticket ? null : <LegalLinks />}
      </ScrollView>
      <MenuSheet radio open={list} onClose={() => setList(false)} items={GULF.map((g) => ({ label: g.flag + '  ' + t(`gulf_${g.name}`), hint: '\u2066+' + g.key + '\u2069', on: g.key === key, onPress: () => { picked.current = true; setKey(g.key); setError(''); setTimeout(() => line.current?.focus(), 350); } }))} />
      <ProveSheet open={ask} onClose={() => setAsk(false)} onProof={askLink} title={t('proveTitle')} action={t('continue')} />
    </KeyboardAvoidingView>
  );
}
