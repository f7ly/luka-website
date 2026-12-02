// Log in like Spotify: email first, then the code from the email (or a password), or Apple.
import * as AppleAuthentication from 'expo-apple-authentication';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { LookSwitch } from '../components/LookSwitch';
import { useSettings } from '../lib/settings';

type Step = 'email' | 'code' | 'password';

export default function LogIn() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const { mode, email: knownEmail } = useLocalSearchParams<{ mode?: string; email?: string }>();
  const [step, setStep] = useState<Step>(mode === 'signup' ? 'password' : 'email');
  const [email, setEmail] = useState(knownEmail || '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(mode === 'signup');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [apple, setApple] = useState(false);
  const codeInput = useRef<any>(null);

  useEffect(() => { AppleAuthentication.isAvailableAsync().then(setApple).catch(() => setApple(false)); }, []);
  // Signed in: straight to Home.
  const signedInAt = useRef(account.token);
  useEffect(() => { if (account.token && account.token !== signedInAt.current) router.replace('/'); }, [account.token]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await task(); } catch (problem: any) { setError(problem?.message || t('tryAgain')); } finally { setBusy(false); }
  };

  const sendCode = () => run(async () => { await account.sendCode(email.trim()); setCode(''); setStep('code'); setTimeout(() => codeInput.current?.focus(), 300); });
  const codeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const checkCode = (value = code) => run(() => account.verifyCode(email.trim(), value));
  const withPassword = () => run(() => (creating ? account.signUp(name.trim(), email.trim(), password) : account.signIn(email.trim(), password)));
  const withApple = async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL] });
      const fullName = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
      if (credential.identityToken) await run(() => account.signInWithApple(credential.identityToken as string, fullName));
    } catch (problem: any) {
      if (problem?.code !== 'ERR_REQUEST_CANCELED') setError(problem?.message || t('tryAgain'));
    }
  };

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

  const back = () => (step === 'email' || mode === 'signup' ? (router.canGoBack() ? router.back() : router.replace('/welcome')) : setStep('email'));

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 22, paddingBottom: insets.bottom + 30, gap: 18, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={[row, { justifyContent: 'space-between', height: 44 }]}>
          <Press onPress={back} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="chevron-back" size={22} flip />
          </Press>
          <LookSwitch />
        </View>

        {step === 'email' && (
          <Animated.View entering={FadeInRight.duration(250)} style={{ gap: 18, marginTop: 30 }}>
            <View style={{ gap: 8 }}>
              <T weight="bold" size={15}>{t('email')}</T>
              {field(email, setEmail, { autoCapitalize: 'none', keyboardType: 'email-address', autoComplete: 'email', textContentType: 'emailAddress', autoFocus: true, onSubmitEditing: sendCode })}
            </View>
            {error ? <T size={14} style={{ color: colors.danger }}>{error}</T> : null}
            {mainButton(t('continue'), sendCode, /\S+@\S+\.\S+/.test(email))}
            <T muted size={13} style={{ textAlign: 'center', marginTop: 8 }}>{t('orLogInWith')}</T>
            {apple && outline('logo-apple', t('continueApple'), withApple)}
            {outline('key-outline', t('withPassword'), () => { setError(''); setCreating(false); setStep('password'); })}
          </Animated.View>
        )}

        {step === 'code' && (
          <Animated.View entering={FadeInRight.duration(250)} style={{ gap: 18, marginTop: 20 }}>
            <T weight="bold" size={24}>{t('codeTitle')}</T>
            <T muted size={14}>{t('codeSent', { email: email.trim() })}</T>
            <Press onPress={() => codeInput.current?.focus()} scaleTo={1} style={{ flexDirection: 'row', gap: 7, justifyContent: 'space-between', direction: 'ltr' }}>
              {Array.from({ length: 8 }).map((_, i) => (
                <View key={i} style={{ flex: 1, height: 54, borderRadius: 6, borderWidth: 1.5, borderColor: i === code.length ? colors.text : colors.faint, alignItems: 'center', justifyContent: 'center' }}>
                  <T weight="bold" size={24} style={{ textAlign: 'center' }}>{code[i] ?? ''}</T>
                </View>
              ))}
            </Press>
            <TextInput
              ref={codeInput}
              value={code}
              onChangeText={(v) => {
                // Supabase sends 6 to 8 digits depending on its settings; log in once typing stops.
                const digits = v.replace(/\D/g, '').slice(0, 8);
                setCode(digits);
                if (codeTimer.current) clearTimeout(codeTimer.current);
                if (digits.length === 8) checkCode(digits);
                else if (digits.length >= 6) codeTimer.current = setTimeout(() => checkCode(digits), 900);
              }}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              style={{ position: 'absolute', opacity: 0, height: 1, width: 1 }}
            />
            {error ? <T size={14} style={{ color: colors.danger, textAlign: 'center' }}>{error}</T> : null}
            {mainButton(t('logIn'), () => checkCode(), code.length >= 6)}
            <Press onPress={sendCode} style={[row, { alignSelf: 'center', gap: 8, padding: 8 }]}><Icon name="refresh" size={18} /><T weight="bold" size={14}>{t('resend')}</T></Press>
            <Press onPress={() => { setError(''); setStep('password'); }} style={{ alignSelf: 'center', padding: 8 }}><T weight="bold" size={14}>{t('withPassword')}</T></Press>
          </Animated.View>
        )}

        {step === 'password' && (
          <Animated.View entering={FadeInRight.duration(250)} style={{ gap: 16, marginTop: 20 }}>
            {creating && <View style={{ gap: 8 }}><T weight="bold" size={15}>{t('name')}</T>{field(name, setName, { autoComplete: 'name', textContentType: 'name' })}</View>}
            <View style={{ gap: 8 }}><T weight="bold" size={15}>{t('email')}</T>{field(email, setEmail, { autoCapitalize: 'none', keyboardType: 'email-address', autoComplete: 'email', textContentType: 'emailAddress' })}</View>
            <View style={{ gap: 8 }}><T weight="bold" size={15}>{t('password')}</T>{field(password, setPassword, { secureTextEntry: true, textContentType: creating ? 'newPassword' : 'password' })}</View>
            {error ? <T size={14} style={{ color: colors.danger }}>{error}</T> : null}
            {mainButton(creating ? t('signUpShort') : t('logIn'), withPassword, Boolean(email && password.length >= (creating ? 8 : 1)))}
            <Press onPress={() => { setError(''); setStep('email'); }} style={{ alignSelf: 'center', padding: 8 }}><T weight="bold" size={14}>{t('withCode')}</T></Press>
          </Animated.View>
        )}

        <View style={{ flex: 1 }} />
        {step !== 'code' && (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <T muted size={14} style={{ textAlign: 'center' }}>{t('noAccountSignUp')}</T>
            <Press onPress={() => { setCreating(true); setError(''); setStep('password'); }} hitSlop={8}><T weight="bold" size={15} style={{ textAlign: 'center' }}>{t('signUpShort')}</T></Press>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
