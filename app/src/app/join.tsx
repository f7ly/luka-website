// The rest of a new account that came with Google, Telegram, Discord or a phone number (that one is asked for an email too, and can skip it): its email's code when nobody vouches for it, then the
// name and picture (filled in already), a username, and the birthday. Nothing is made until the last one.
import { goHome } from '../lib/goBack';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Asked, BigField, LegalLinks, OnButton, SignHead, SmallPill } from '../components/BigField';
import { BirthPick } from '../components/BirthPick';
import { CodeBoxes } from '../components/CodeBoxes';
import { PhotoCropper, type Picked } from '../components/PhotoCropper';
import { tourNext } from '../components/Tour';
import { Avatar, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { pickPicture } from '../lib/pictureFile';
import { useSettings } from '../lib/settings';
import { cleanUsername, useUsernameCheck } from '../lib/usernameCheck';
import { joiningNow, setJoining, type Asks } from '../lib/ways';

type Step = 'code' | 'name' | 'username' | 'email' | 'born';

export default function Join() {
  const { t, colors, rtl } = useSettings(); const account = useAccount(); const insets = useSafeAreaInsets();
  const came = useRef(joiningNow()).current; const ticket = came?.ticket || '';
  const byPhone = came?.asks.way === 'phone'; const NEW: Step[] = byPhone ? ['name', 'username', 'email', 'born'] : ['name', 'username', 'born'];
  // Theirs once its code came back; what's asked for again starts over.
  const [mail, setMail] = useState(''); const [mailOk, setMailOk] = useState(''); const [sent, setSent] = useState({ to: came?.asks.sentTo || '', digits: came?.asks.digits || 8 });
  const [step, setStep] = useState<Step>(came?.asks.needEmail ? 'code' : 'name');
  const [name, setName] = useState(came?.asks.name || ''); const [handle, setHandle] = useState(came?.asks.username || ''); const handleState = useUsernameCheck(handle);
  // Theirs from there until another is picked; '' once it's taken off.
  const [picture, setPicture] = useState(came?.asks.picture || ''); const [own, setOwn] = useState<{ uri: string; gif: boolean } | null>(null); const [fitting, setFitting] = useState<Picked | null>(null);
  const [month, setMonth] = useState(0); const [year, setYear] = useState(0);
  const [code, setCode] = useState(''); const [wrong, setWrong] = useState(0); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const line = useRef<any>(null); const x = useSharedValue(0); const slide = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.abs(x.value)), transform: [{ translateX: x.value * 34 }] }));
  const go = (to: Step, way = 1) => { x.value = (rtl ? -1 : 1) * way; x.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }); setError(''); setStep(to); };
  const leave = (said = '') => { setJoining(null); router.replace({ pathname: '/welcome', params: said ? { said } : {} }); };
  // Opened by itself (the page was loaded again): there's nothing to go on with.
  useEffect(() => { if (!came) leave(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (step === 'username' || step === 'email') line.current?.focus(); }, [step]);
  const on = (said: Asks | void) => {
    const asks: Asks | null = said || null;
    if (asks?.locked) { leave(); Alert.alert(t('tooYoungTitle'), t('tooYoungBody')); return; }
    if (asks?.needCode) { setJoining(null); router.replace({ pathname: '/account', params: { email: asks.login, ticket: asks.ticket, to: asks.sentTo, digits: String(asks.digits), by: asks.by || '', can: (asks.can || []).join(','), toPhone: asks.to?.phone || '', toEmail: asks.to?.email || '', home: '1' } }); return; }
    if (asks?.needMore && byPhone) { setMailOk(mail.trim().toLowerCase()); go('born'); return; }
    if (asks?.needMore) { setName(asks.name || ''); setHandle(asks.username || ''); setPicture(asks.picture || ''); go('name'); return; }
    setJoining(null); goHome();
  };
  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await task(); } catch (e: any) {
      if (e?.status === 410) { leave(e.message); return; }
      if (e?.said === 'That username is taken.') go('username', -1); else if (byPhone && /^This email already/.test(e?.said || '')) { setMailOk(''); go('email', -1); }
      setCode(''); setWrong((n) => n + 1); setError(e?.message || t('tryAgain'));
    } finally { setBusy(false); }
  };
  const check = (v: string) => run(async () => on(await account.withWay('confirm', { ticket, code: v })));
  const make = () => run(async () => { await tourNext(); on(await account.withWay('complete', { ticket, name: name.trim(), username: handle.trim(), month, year, ...(byPhone ? { mail: Boolean(mailOk) } : {}), picture: Boolean(picture) && !own }, own || undefined)); });
  const sendMail = () => run(async () => { const r = await account.withWay('email', { ticket, email: mail.trim().toLowerCase() }); setCode(''); if (r) setSent({ to: r.sentTo || '', digits: r.digits || 8 }); go('code'); });
  const pick = async () => {
    const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync(); if (!granted) { Alert.alert(t('photoAccess')); return; }
    try { const got = await pickPicture({ gifTooBig: t('gifTooBig'), photosOnly: t('photosOnly') }); if (got?.gif) setOwn({ uri: got.uri, gif: true }); else if (got) setFitting(got); } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
  };
  const shown = own?.uri || picture;
  const change = () => { if (!shown) { pick(); return; } Alert.alert(t('changePhoto'), undefined, [{ text: t('choosePhoto'), onPress: pick }, { text: t('removePhoto'), onPress: () => { setOwn(null); setPicture(''); } }, { text: t('cancel'), style: 'cancel' }]); };
  const good = step === 'name' ? Boolean(name.trim()) : step === 'username' ? Boolean(handle) && !['taken', 'invalid', 'checking'].includes(handleState) : step === 'email' ? /^\S+@\S+\.\S{2,}$/.test(mail.trim()) : Boolean(month && year);
  const next = () => { if (!good || busy) return; if (step === 'born') make(); else if (step === 'email' && mail.trim().toLowerCase() !== mailOk) sendMail(); else go(NEW[NEW.indexOf(step) + 1]); };
  const back = () => (step === 'code' && byPhone ? go('email', -1) : step === 'code' || step === 'name' ? leave() : go(NEW[NEW.indexOf(step) - 1], -1));
  const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const note = error || (step === 'username' && handleState === 'taken' ? t('usernameTaken') : step === 'username' && handleState === 'invalid' ? t('usernameRules') : '');
  if (!came) return <View style={{ flex: 1, backgroundColor: colors.page }} />;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <PhotoCropper photo={fitting} onCancel={() => setFitting(null)} onDone={(uri) => { setFitting(null); setOwn({ uri, gif: false }); }} />
      <SignHead onBack={back} step={step === 'code' ? undefined : NEW.indexOf(step) + 1} of={NEW.length} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <Animated.View style={slide}>
          <Asked title={t(step === 'code' ? 'codeTitle' : step === 'name' ? 'askName' : step === 'username' ? 'askUsername' : step === 'email' ? 'askEmailToo' : 'birthdayTitle')}>
            {step === 'code' ? <View style={{ marginTop: 16 }}>
              <CodeBoxes value={code} onChange={(v) => { setError(''); setCode(v); }} digits={sent.digits} onFull={check} busy={busy} wrong={wrong} />
              <T size={15.5} style={{ marginTop: 14, color: error ? colors.danger : colors.muted, ...side }}>{error || t('codeSentTo', { email: '\u2068' + sent.to + '\u2069' })}</T>
            </View> : step === 'born' ? <View style={{ marginTop: 14, gap: 16 }}>
              <T muted size={15} style={{ lineHeight: 21, ...side }}>{t('birthdayHint')}</T>
              <BirthPick month={month} year={year} onMonth={setMonth} onYear={setYear} style={{ height: 232 }} />
              {error ? <T size={15} style={{ color: colors.danger, ...side }}>{error}</T> : null}
            </View> : <>
              {step === 'name' ? <Press onPress={change} scaleTo={0.96} accessibilityLabel={t('changePhoto')} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', marginTop: 20 }}>
                <Avatar uri={shown} name={name || '?'} size={96} />
                <View style={{ position: 'absolute', bottom: -2, [rtl ? 'left' : 'right']: -2, width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: colors.page, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-camera" size={16} color={colors.solidText} /></View>
              </Press> : null}
              {step === 'name' ? <BigField value={name} onChange={(v) => { setError(''); setName(v); }} hint={t('nameHint')} note={note} bad={Boolean(error)} autoCapitalize="words" maxLength={60} returnKeyType="next" onSubmitEditing={next} />
                : step === 'email' ? <BigField input={line} value={mail} onChange={(v) => { setError(''); setMail(v); }} hint="name@email.com" latin note={note} bad={Boolean(error)} autoCapitalize="none" keyboardType="email-address" textContentType="emailAddress" autoComplete="email" maxLength={254} returnKeyType="next" onSubmitEditing={next} />
                : <BigField input={line} value={handle} onChange={(v) => { setError(''); setHandle(cleanUsername(v)); }} hint="@luka" lead="@" latin note={note} bad={Boolean(error) || handleState === 'taken'} autoCapitalize="none" textContentType="none" autoComplete="off" maxLength={11} keyboardType={Platform.OS === 'ios' ? 'ascii-capable' : 'default'} returnKeyType="next" onSubmitEditing={next}
                    end={handleState === 'checking' ? <ActivityIndicator color={colors.muted} /> : handleState === 'free' ? <View accessibilityLabel={t('usernameFree')} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-check-b" size={17} color={colors.solidText} /></View> : null} />}
            </>}
          </Asked>
        </Animated.View>
        <View style={{ flex: 1, minHeight: 20 }} />
        {step === 'code' ? null : <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: step === 'email' ? 'space-between' : 'flex-end', paddingHorizontal: 22, paddingBottom: Platform.OS === 'web' ? insets.bottom + 24 : 18 }}>{step === 'email' ? <SmallPill label={t('skipWord')} off={busy} onPress={() => { setMail(''); setMailOk(''); go('born'); }} /> : null}<OnButton label={t('continue')} busy={busy} off={!good} onPress={next} /></View>}
        {step === 'code' ? null : <LegalLinks />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
