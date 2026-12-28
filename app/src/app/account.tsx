// Signing in, one thing on each page: an email or a username, then the code from the email (or a password). A new account is
// a name, a username, an email and a password, and it's made once the code sent to its email comes back. The line written on
// is the same one from page to page, so the keyboard stays where it is and nothing written is lost.
import { goBack, goHome } from '../lib/goBack';
import { tourNext } from '../components/Tour';
import { MenuRow } from '../components/kit';
import { CodeBoxes } from '../components/CodeBoxes';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, type TextInputProps, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Asked, BigField, LegalLinks, OnButton, SignHead, SmallPill } from '../components/BigField';
import { Icon, Press, T } from '../components/ui';
import { useAccount, type Step2 } from '../lib/account';
import { cleanUsername, useUsernameCheck } from '../lib/usernameCheck';
import { useSettings } from '../lib/settings';

type Step = 'name' | 'username' | 'email' | 'password' | /** 2-step: where the code goes. */ 'pick' | 'code';
const NEW: Step[] = ['name', 'username', 'email', 'password'];
const MAIL = /^\S+@\S+\.\S+$/;

export default function LogIn() {
  const { t, colors, rtl, lang } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { mode, email: knownEmail, ticket: given, to: sentBefore, digits: givenDigits, by: sentBy, can: canBy, toPhone, toEmail, home, forgot: lost } = useLocalSearchParams<{ /** The code asked for after Telegram: then home. */ home?: string; /** From the link in an email: a new password is set after the code. */ forgot?: string; mode?: string; email?: string; /** Already asked for (an artist's new account): straight to the code, then back. */ ticket?: string; to?: string; digits?: string; /** Where the 2-step code went, and where it can go. */ by?: string; can?: string; /** Nothing sent yet: they pick one of these. */ toPhone?: string; toEmail?: string }>();
  const [step, setStep] = useState<Step>(given ? (toPhone ? 'pick' : 'code') : mode === 'signup' ? 'name' : 'email');
  const [email, setEmail] = useState(knownEmail || '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const handleState = useUsernameCheck(handle);
  const [sentTo, setSentTo] = useState(sentBefore || '');
  const [ticket, setTicket] = useState(given || '');
  // Forgot the password: after the code, a new one is set.
  const forgot = useRef(Boolean(lost));
  // The first box takes an email or a @username.
  const login = email.trim();
  const loginOk = /\S+@\S+\.\S+/.test(login) || /^@?[a-z0-9._]{1,24}$/i.test(login);
  const [creating, setCreating] = useState(mode === 'signup');
  // 2-step: the code is on WhatsApp ('phone') or in the email, and may be asked for the other way.
  const [by, setBy] = useState(sentBy || ''); const [can, setCan] = useState<string[]>((canBy || '').split(',').filter(Boolean)); const second = Boolean(ticket && by && !creating); const otherWay = second ? can.find((w) => w !== by) : undefined;
  // A backup code in place of the emailed one ('code'), or of the password that was forgotten ('password').
  const [backup, setBackup] = useState<'' | 'code' | 'password'>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [seen, setSeen] = useState(false);
  // How many digits the code has, as the server says.
  const [digits, setDigits] = useState(Number(givenDigits) || 8);

  // Signed in: straight to Home.
  const signedInAt = useRef(account.token);
  useEffect(() => { if (!account.token || account.token === signedInAt.current) return; if (given && !home) { goBack(); return; } goHome(); if (forgot.current) setTimeout(() => router.push({ pathname: '/password', params: { fresh: '1' } }), 500); }, [account.token]);

  // From one page to the next: what's on it slides in, the line and the keyboard stay.
  const line = useRef<any>(null); const x = useSharedValue(0); const slide = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.abs(x.value)), transform: [{ translateX: x.value * 34 }] }));
  const go = (to: Step, way = 1) => { x.value = (rtl ? -1 : 1) * way; x.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }); setError(''); setSeen(false); setStep(to); };
  useEffect(() => { if (step !== 'code') line.current?.focus(); }, [step]);
  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await task(); } catch (problem: any) {
      // Already somebody's: back to the page where it's written.
      if (creating && problem?.said === 'This email already has an account.') go('email', -1); else if (creating && problem?.said === 'That username is taken.') go('username', -1);
      setError(problem?.message || t('tryAgain'));
    } finally { setBusy(false); }
  };

  const [places, setPlaces] = useState({ phone: toPhone || '', email: toEmail || '' });
  const stepCode = (way: string) => run(async () => { const n = await account.stepCode(ticket, way, lang); setTicket(n.ticket); setSentTo(n.sentTo); setDigits(n.digits); setBy(n.by); setCan(n.can); setCode(''); setBackup(''); if (step === 'pick') go('code'); });
  // Asked for again while signing up: the same details, a new code and ticket.
  const sendCode = () => run(async () => { if (creating && ticket) { const n = await account.signUp(name.trim(), login, password, handle.trim()); setTicket(n.ticket); setSentTo(n.sentTo); setDigits(n.digits); setCode(''); return; } const sent = await account.sendCode(login); if (!ticket) setBackup(''); setSentTo(sent.sentTo); setDigits(sent.digits); setCode(''); go('code'); });
  // Refused: the boxes empty, ready for it to be typed again.
  const [wrong, setWrong] = useState(0);
  const checkCode = (value = code) => run(async () => { try { if (creating) await tourNext(); const more = await account.verifyCode(login, value, ticket || undefined); if (more) { setTicket(more.ticket); setBy(''); setBackup('password'); setCode(''); } } catch (problem) { setCode(''); setWrong((n) => n + 1); throw problem; } });
  const withPassword = () => run(async () => {
    if (creating && handleState === 'taken') throw new Error(t('usernameTaken'));
    if (creating && handleState === 'invalid') throw new Error(t('usernameRules'));
    // A new account: the code sent to its email makes it. 2-step verification: the password was right, now the code.
    const twoStep = creating ? await account.signUp(name.trim(), login, password, handle.trim()) : await account.signIn(login, password, lang);
    if (twoStep) { const went = creating ? null : twoStep as Step2; setBy(went?.by || ''); setCan(went?.can || []); if (went?.to) { setPlaces(went.to); setBackup(''); go('pick'); return; } setTicket(twoStep.ticket); setSentTo(twoStep.sentTo); setDigits(twoStep.digits); setCode(''); setBackup(''); go('code'); }
  });
  const i = NEW.indexOf(step); const at = creating && i >= 0 ? i + 1 : 0;
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/welcome'));
  const back = () => (given || step === 'name' ? leave() : step === 'code' ? go(creating || forgot.current || backup === 'password' ? (creating ? 'password' : 'email') : cameFrom.current, -1) : creating ? go(NEW[i - 1], -1) : step === 'pick' ? go('password', -1) : step === 'password' ? go('email', -1) : leave());
  // Where the code was asked from: the email, or a password that needs one too.
  const cameFrom = useRef<Step>('email'); useEffect(() => { if (step !== 'code') cameFrom.current = step; }, [step]);
  const good = { name: Boolean(name.trim()), username: Boolean(handle) && !['taken', 'invalid', 'checking'].includes(handleState), email: creating ? MAIL.test(login) : loginOk, password: creating ? password.length >= 8 : password.length > 0, pick: false, code: code.length === (backup ? 12 : digits) }[step];
  const next = () => {
    if (busy || !good) return;
    if (creating) { if (step === 'password') { withPassword(); return; } go(NEW[i + 1]); return; }
    if (step === 'email') { forgot.current = Boolean(lost); setTicket(''); sendCode(); } else withPassword();
  };
  const mail: Omit<Partial<TextInputProps>, 'value' | 'onChange' | 'onChangeText' | 'style'> = { keyboardType: 'email-address', autoCapitalize: 'none' };
  // A hidden password shown and hidden again would be wiped by the phone on the next letter: what was there stays.
  const hid = useRef(false);
  const typed = (v: string) => { if (hid.current && v.length === 1 && password.length > 1) v = password + v; hid.current = false; setPassword(v); };
  const digitsOf = (v: string) => v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');
  const onIt: Record<Step, { title: string; value: string; set: (v: string) => void; hint?: string; latin?: boolean; extra?: Omit<Partial<TextInputProps>, 'value' | 'onChange' | 'onChangeText' | 'style'> }> = {
    name: { title: t('askName'), value: name, set: setName, hint: t('nameHint'), extra: { autoComplete: 'name', textContentType: 'name', autoCapitalize: 'words', maxLength: 60 } },
    username: { title: t('askUsername'), value: handle, set: (v) => setHandle(cleanUsername(v)), hint: '@luka', latin: true, extra: { autoCapitalize: 'none', textContentType: 'none', autoComplete: 'off', maxLength: 11, keyboardType: Platform.OS === 'ios' ? 'ascii-capable' : 'default' } },
    email: { title: t(creating ? 'askEmail' : lost ? 'forgotPassword' : 'welcomeBack'), value: email, set: setEmail, hint: creating ? 'name@email.com' : t('emailOrUsername'), latin: true, extra: creating ? { ...mail, autoComplete: 'email', textContentType: 'emailAddress' } : { ...mail, autoComplete: 'username', textContentType: 'username' } },
    password: { title: t(creating ? 'askPassword' : 'yourPassword'), value: password, set: typed, latin: true, extra: { autoCapitalize: 'none', secureTextEntry: !seen, autoComplete: creating ? 'new-password' : 'current-password', textContentType: creating ? 'newPassword' : 'password' } },
    pick: { title: t('codeWhere'), value: '', set: () => {} },
    code: { title: t(backup ? 'backupType' : 'codeTitle'), value: code, set: (v) => setCode(digitsOf(v).slice(0, 12)), hint: '0000 0000 0000', latin: true, extra: { keyboardType: 'number-pad', textContentType: 'none', autoComplete: 'off' } },
  };
  const now = onIt[step]; const boxes = step === 'code' && !backup;
  const said = error || (step === 'username' && handleState === 'taken' ? t('usernameTaken') : step === 'username' && handleState === 'invalid' ? t('usernameRules') : step === 'password' && creating && password && password.length < 8 ? t('passwordShort') : step === 'code' && backup === 'password' ? t('backupNeeded') : '');
  const mark = step === 'username' ? (handleState === 'checking' ? <ActivityIndicator color={colors.muted} /> : handleState === 'free' ? <View accessibilityLabel={t('usernameFree')} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-check-b" size={17} color={colors.solidText} /></View> : null)
    : step === 'password' ? <Press onPress={() => { hid.current = seen; setSeen(!seen); }} hitSlop={12} accessibilityLabel={t(seen ? 'hidePassword' : 'showPassword')}><Icon name={seen ? 'w-eye-off' : 'w-eye'} size={25} color={colors.muted} /></Press> : null;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const other = (ask: string, word: string, to: () => void) => <Press onPress={to} hitSlop={10} style={{ flexDirection: dir, flexWrap: 'wrap', gap: 4 }}><T muted size={15}>{ask}</T><T weight="bold" size={15}>{word}</T></Press>;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <SignHead onBack={back} step={at || undefined} of={NEW.length} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <Animated.View style={slide}>
          <Asked title={now.title}>
            {/* It stays on the page under the digits, so there's always something the keyboard belongs to. */}
            {step === 'pick' ? <View style={{ marginTop: 22, marginHorizontal: -20 }}>
              {([['email', 'w-mail', t('emailLabel'), places.email], ['phone', 'w-phone', t('phoneNumber'), places.phone]] as const).map(([way, icon, label, to]) => <MenuRow key={way} tall={72} icon={icon} label={label} hint={'\u2066' + to + '\u2069'} onPress={() => { if (!busy) stepCode(way); }} />)}
              {error ? <T size={15} style={{ marginTop: 12, marginHorizontal: 20, color: colors.danger, textAlign: rtl ? 'right' : 'left' }}>{error}</T> : null}
            </View> : <View style={boxes ? { position: 'absolute', left: 22, right: 22, top: 0, opacity: 0 } : null} pointerEvents={boxes ? 'none' : 'auto'} accessibilityElementsHidden={boxes} importantForAccessibility={boxes ? 'no-hide-descendants' : 'auto'}>
              <BigField input={line} value={now.value} onChange={(v) => { setError(''); now.set(v); }} hint={now.hint} lead={step === 'username' ? '@' : ''} latin={now.latin} end={mark} note={boxes ? '' : said} bad={Boolean(error) || (step === 'username' && handleState === 'taken')}
                autoFocus={!given} returnKeyType="next" submitBehavior="submit" blurOnSubmit={false} onSubmitEditing={() => (step === 'code' ? (good ? checkCode() : undefined) : next())} {...now.extra} />
            </View>}
            {boxes ? <View style={{ marginTop: 16 }}>
              <CodeBoxes now value={code} onChange={(v) => { setError(''); setCode(v); }} digits={digits} onFull={(v) => checkCode(v)} busy={busy} wrong={wrong} />
              <T size={15.5} style={{ marginTop: 14, color: error ? colors.danger : colors.muted, textAlign: rtl ? 'right' : 'left' }}>{error || (second && by === 'phone' ? t('phoneSentTo', { phone: '\u2066' + sentTo + '\u2069' }) : t('codeSentTo', { email: '\u2068' + (sentTo || login) + '\u2069' }))}</T>
            </View> : null}
            {!creating && step === 'email' ? <View style={{ flexDirection: dir, marginTop: 24 }}><SmallPill icon="w-key" label={t('usePassword')} onPress={() => { if (!loginOk) { setError(t('forgotFirst')); line.current?.focus(); return; } setTicket(''); go('password'); }} /></View> : null}
            {!creating && step === 'password' ? <View style={{ flexDirection: dir, marginTop: 24 }}><SmallPill icon="w-mail" label={t('useCode')} off={busy} onPress={() => { forgot.current = false; setTicket(''); sendCode(); }} /></View> : null}
          </Asked>
        </Animated.View>
        <View style={{ flex: 1, minHeight: 20 }} />
        <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 22, paddingBottom: Platform.OS === 'web' ? insets.bottom + 24 : 18 }}>
          {step === 'code' ? <View style={{ flex: 1, flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
            {(given && !second) || backup ? null : <SmallPill icon="w-reload" label={t('resendShort')} off={busy} onPress={() => (second ? stepCode(by) : sendCode())} />}
            {otherWay && !backup ? <SmallPill icon={otherWay === 'phone' ? 'w-phone' : 'w-mail'} label={otherWay === 'phone' ? 'WhatsApp' : t('emailLabel')} off={busy} onPress={() => stepCode(otherWay)} /> : null}
            {creating || given || ticket ? null : <SmallPill icon="w-key" label={t('usePassword')} onPress={() => go('password')} />}
            {ticket && !creating && (!given || second || places.phone) && backup !== 'password' ? <SmallPill icon={backup ? 'w-mail' : 'w-key'} label={t(backup ? 'useCode' : 'backupUse')} onPress={() => { setError(''); setCode(''); setBackup(backup ? '' : 'code'); if (backup && !by && places.phone) go('pick', -1); }} /> : null}
          </View> : step === 'pick' ? <View style={{ flex: 1, flexDirection: dir }}><SmallPill icon="w-key" label={t('backupUse')} off={busy} onPress={() => { setCode(''); setBackup('code'); go('code'); }} /></View> : <View style={{ flex: 1 }}>
            {creating && step === 'name' ? other(t('haveAccountQ'), t('logIn'), () => { setCreating(false); setTicket(''); go('email'); })
              : !creating && step === 'email' ? other(t('newHereQ'), t('signUpShort'), () => { setCreating(true); setTicket(''); go('name'); })
              : !creating && step === 'password' ? <Press onPress={() => { forgot.current = true; setTicket(''); sendCode(); }} disabled={busy} hitSlop={10}><T weight="bold" size={15.5}>{t('forgotPassword')}</T></Press> : null}
          </View>}
          {boxes || step === 'pick' ? (busy ? <ActivityIndicator color={colors.text} style={{ width: 48, height: 48 }} /> : null) : <OnButton label={t(step === 'password' && !creating ? 'logIn' : 'continue')} busy={busy} off={!good} onPress={() => (step === 'code' ? checkCode() : next())} />}
        </View>
        {creating && step !== 'code' ? <LegalLinks /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
