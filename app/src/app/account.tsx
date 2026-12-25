// Log in like Spotify: email first, then the code from the email (or a password). A new account is made once
// the code sent to its email comes back.
import { tourNext } from '../components/Tour';
import { CodeBoxes } from '../components/CodeBoxes';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassIcon, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { cleanUsername, useUsernameCheck } from '../lib/usernameCheck';
import { LookSwitch } from '../components/LookSwitch';
import { useSettings } from '../lib/settings';
import { ink } from '../lib/themes';

type Step = 'email' | 'code' | 'password';

export default function LogIn() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const { mode, email: knownEmail, ticket: given, to: sentBefore, digits: givenDigits } = useLocalSearchParams<{ mode?: string; email?: string; /** Already asked for (an artist's new account): straight to the code, then back. */ ticket?: string; to?: string; digits?: string }>();
  const [step, setStep] = useState<Step>(given ? 'code' : mode === 'signup' ? 'password' : 'email');
  const [email, setEmail] = useState(knownEmail || '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const handleState = useUsernameCheck(handle);
  const [sentTo, setSentTo] = useState(sentBefore || '');
  const [ticket, setTicket] = useState(given || '');
  // Forgot the password: after the code, a new one is set.
  const forgot = useRef(false);
  // The first box takes an email or a @username.
  const login = email.trim();
  const loginOk = /\S+@\S+\.\S+/.test(login) || /^@?[a-z0-9._]{1,24}$/i.test(login);
  const [creating, setCreating] = useState(mode === 'signup');
  // A backup code in place of the emailed one ('code'), or of the password that was forgotten ('password').
  const [backup, setBackup] = useState<'' | 'code' | 'password'>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // How many digits the code has, as the server says.
  const [digits, setDigits] = useState(Number(givenDigits) || 8);

  // Signed in: straight to Home.
  const signedInAt = useRef(account.token);
  useEffect(() => { if (!account.token || account.token === signedInAt.current) return; if (given) { router.back(); return; } router.replace('/'); if (forgot.current) setTimeout(() => router.push({ pathname: '/password', params: { fresh: '1' } }), 500); }, [account.token]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await task(); } catch (problem: any) { setError(problem?.message || t('tryAgain')); } finally { setBusy(false); }
  };

  // Asked for again while signing up: the same details, a new code and ticket.
  const sendCode = () => run(async () => { if (creating && ticket) { const n = await account.signUp(name.trim(), login, password, handle.trim()); setTicket(n.ticket); setSentTo(n.sentTo); setDigits(n.digits); setCode(''); return; } const sent = await account.sendCode(login); if (!ticket) setBackup(''); setSentTo(sent.sentTo); setDigits(sent.digits); setCode(''); setStep('code'); });
  // Refused: the boxes empty, ready for it to be typed again.
  const [wrong, setWrong] = useState(0);
  const checkCode = (value = code) => run(async () => { try { if (creating) await tourNext(); const more = await account.verifyCode(login, value, ticket || undefined); if (more) { setTicket(more.ticket); setBackup('password'); setCode(''); } } catch (problem) { setCode(''); setWrong((n) => n + 1); throw problem; } });
  const withPassword = () => run(async () => {
    if (creating && handleState === 'taken') throw new Error(t('usernameTaken'));
    if (creating && handleState === 'invalid') throw new Error(t('usernameRules'));
    // A new account: the code sent to its email makes it. 2-step verification: the password was right, now the code.
    const twoStep = creating ? await account.signUp(name.trim(), login, password, handle.trim()) : await account.signIn(login, password);
    if (twoStep) { setTicket(twoStep.ticket); setSentTo(twoStep.sentTo); setDigits(twoStep.digits); setCode(''); setBackup(''); setStep('code'); }
  });
  const usernameNote = handleState === 'free' ? <T size={13} weight="bold" style={{ color: ink(colors, '#1ed760') }}>{'✓ ' + t('usernameFree')}</T>
    : handleState === 'taken' ? <T size={13} weight="bold" style={{ color: ink(colors, '#ff5a5f') }}>{'✕ ' + t('usernameTaken')}</T>
    : handleState === 'invalid' ? <T size={13} muted>{t('usernameRules')}</T> : null;
  const field = (value: string, onChange: (v: string) => void, extra: object = {}) => (
    <TextInput value={value} onChangeText={onChange} placeholderTextColor={colors.faint}
      style={{ height: 50, borderRadius: 4, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.faint, color: colors.text, fontFamily: font.medium, fontSize: 16, textAlign: rtl ? 'right' : 'left' }} {...extra} />
  );
  const mainButton = (label: string, onPress: () => void, enabled = true) => (
    <Press onPress={onPress} disabled={busy || !enabled} scaleTo={0.96}
      style={{ alignSelf: 'center', minWidth: 140, height: 50, paddingHorizontal: 34, borderRadius: 25, backgroundColor: enabled ? colors.accent : colors.raised, alignItems: 'center', justifyContent: 'center' }}>
      {busy ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={16} style={{ textAlign: 'center', color: enabled ? colors.accentText : colors.faint }}>{label}</T>}
    </Press>
  );
  const outline = (icon: any, label: string, onPress: () => void) => (
    <Press onPress={onPress} scaleTo={0.97} style={[row, { height: 50, borderRadius: 25, borderWidth: 1, borderColor: colors.faint, paddingHorizontal: 18 }]}>
      <Icon name={icon} size={20} />
      <T weight="bold" size={15} style={{ flex: 1, textAlign: 'center' }}>{label}</T>
      <View style={{ width: 20 }} />
    </Press>
  );

  const back = () => (step === 'code' && creating && !given ? setStep('password') : step === 'email' || given || mode === 'signup' ? (router.canGoBack() ? router.back() : router.replace('/welcome')) : setStep('email'));

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 22, paddingBottom: insets.bottom + 30, gap: 18, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={[row, { justifyContent: 'space-between', height: 44 }]}>
          <GlassIcon icon="chevron-back" flip onPress={back} label={t('back')} />
          <LookSwitch />
        </View>

        {step === 'email' && (
          <Animated.View entering={FadeInRight.duration(250)} style={{ gap: 18, marginTop: 30 }}>
            <View style={{ gap: 8 }}>
              <T weight="bold" size={15}>{t('emailOrUsername')}</T>
              {field(email, setEmail, { autoCapitalize: 'none', autoCorrect: false, keyboardType: 'email-address', autoComplete: 'username', textContentType: 'username', autoFocus: true, onSubmitEditing: sendCode })}
            </View>
            {error ? <T size={14} style={{ color: colors.danger }}>{error}</T> : null}
            {mainButton(t('continue'), sendCode, loginOk)}
            <T muted size={13} style={{ textAlign: 'center', marginTop: 8 }}>{t('orLogInWith')}</T>
            {outline('key-outline', t('withPassword'), () => { setError(''); setCreating(false); setTicket(''); setStep('password'); })}
          </Animated.View>
        )}

        {step === 'code' && (
          <Animated.View entering={FadeInRight.duration(250)} style={{ gap: 18, marginTop: 20 }}>
            <T weight="bold" size={24}>{t(backup ? 'backupType' : 'codeTitle')}</T>
            {backup === 'code' ? null : <T muted size={14}>{backup ? t('backupNeeded') : t('codeSent', { email: sentTo || login })}</T>}
            {backup ? field(code, (v) => setCode(v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '').slice(0, 12)), { keyboardType: 'number-pad', autoFocus: true, placeholder: '0000 0000 0000', style: { height: 54, borderRadius: 8, borderWidth: 1.5, borderColor: colors.faint, color: colors.text, fontFamily: font.medium, fontSize: 22, letterSpacing: 3, textAlign: 'center' } }) : <CodeBoxes value={code} onChange={setCode} digits={digits} onFull={(v) => checkCode(v)} busy={busy} wrong={wrong} />}
            {error ? <T size={14} style={{ color: colors.danger, textAlign: 'center' }}>{error}</T> : null}
            {mainButton(t(creating || given ? 'signUpShort' : 'logIn'), () => checkCode(), code.length === (backup ? 12 : digits))}
            {ticket && !creating && !given && backup !== 'password' ? <Press onPress={() => { setError(''); setCode(''); setBackup(backup ? '' : 'code'); }} style={{ alignSelf: 'center', padding: 8 }}><T weight="bold" size={14}>{t(backup ? 'codeTitle' : 'backupUse')}</T></Press> : null}
            {given || backup ? null : <Press onPress={sendCode} style={[row, { alignSelf: 'center', gap: 8, padding: 8 }]}><Icon name="refresh" size={18} /><T weight="bold" size={14}>{t('resend')}</T></Press>}
            {creating || given ? null : <Press onPress={() => { setError(''); setStep('password'); }} style={{ alignSelf: 'center', padding: 8 }}><T weight="bold" size={14}>{t('withPassword')}</T></Press>}
          </Animated.View>
        )}

        {step === 'password' && (
          <Animated.View entering={FadeInRight.duration(250)} style={{ gap: 16, marginTop: 20 }}>
            {creating && <View style={{ gap: 8 }}><T weight="bold" size={15}>{t('name')}</T>{field(name, setName, { autoComplete: 'name', textContentType: 'name' })}</View>}
            {creating && (
              <View style={{ gap: 8 }}>
                <T weight="bold" size={15}>{t('usernameLabel')}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', height: 50, borderRadius: 4, paddingHorizontal: 14, borderWidth: 1, borderColor: handleState === 'taken' ? '#ff5a5f' : handleState === 'free' ? '#1ed760' : colors.faint, direction: 'ltr' }}>
                  <T muted size={16}>@</T>
                  <TextInput value={handle} onChangeText={(v) => setHandle(cleanUsername(v))} maxLength={10} autoCapitalize="none" autoCorrect={false} textContentType="username"
                    style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 16, paddingHorizontal: 4, textAlign: 'left' }} />
                  {handleState === 'checking' ? <ActivityIndicator size="small" color={colors.faint} /> : null}
                </View>
                {usernameNote}
              </View>
            )}
            <View style={{ gap: 8 }}><T weight="bold" size={15}>{creating ? t('email') : t('emailOrUsername')}</T>{field(email, setEmail, creating ? { autoCapitalize: 'none', keyboardType: 'email-address', autoComplete: 'email', textContentType: 'emailAddress' } : { autoCapitalize: 'none', autoCorrect: false, keyboardType: 'email-address', autoComplete: 'username', textContentType: 'username' })}</View>
            <View style={{ gap: 8 }}><T weight="bold" size={15}>{t('password')}</T>{field(password, setPassword, { secureTextEntry: true, textContentType: creating ? 'newPassword' : 'password' })}</View>
            {error ? <T size={14} style={{ color: colors.danger }}>{error}</T> : null}
            {mainButton(creating ? t('signUpShort') : t('logIn'), withPassword, creating ? Boolean(/\S+@\S+\.\S+/.test(login) && password.length >= 8 && handleState !== 'taken' && handleState !== 'invalid' && handleState !== 'checking') : Boolean(loginOk && password.length >= 1))}
            {creating ? null : <Press onPress={() => { if (!loginOk) { setError(t('forgotFirst')); return; } forgot.current = true; setTicket(''); sendCode(); }} style={{ alignSelf: 'center', padding: 8 }}><T weight="bold" size={14}>{t('forgotPassword')}</T></Press>}
            <Press onPress={() => { setError(''); setCreating(false); setTicket(''); setStep('email'); }} style={{ alignSelf: 'center', padding: 8 }}><T weight="bold" size={14}>{t('withCode')}</T></Press>
          </Animated.View>
        )}

        <View style={{ flex: 1 }} />
        {step !== 'code' && (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <T muted size={14} style={{ textAlign: 'center' }}>{t(creating ? 'haveAccountAlready' : 'noAccountSignUp')}</T>
            <Press onPress={() => { setTicket(''); setError(''); setCreating(!creating); setStep(creating ? 'email' : 'password'); }} hitSlop={8}><T weight="bold" size={15} style={{ textAlign: 'center' }}>{t(creating ? 'logIn' : 'signUpShort')}</T></Press>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
