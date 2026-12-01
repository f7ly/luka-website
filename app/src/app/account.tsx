// Account and settings: sign in or create an account, language, look, alerts, sign out.
import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';

function Choice<V extends string>({ value, options, onChange }: { value: V; options: [V, string][]; onChange: (value: V) => void }) {
  const { colors } = useSettings();
  const row = useRow();
  return (
    <View style={[row, { backgroundColor: colors.raised, borderRadius: 14, padding: 4, gap: 4 }]}>
      {options.map(([key, label]) => (
        <Press key={key} onPress={() => onChange(key)} scaleTo={0.95} style={{ flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: value === key ? colors.accent : 'transparent' }}>
          <T weight="medium" size={14} style={{ textAlign: 'center', color: value === key ? colors.accentText : colors.text }}>{label}</T>
        </Press>
      ))}
    </View>
  );
}

export default function AccountScreen() {
  const settings = useSettings();
  const { t, colors, font, rtl } = settings;
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [apple, setApple] = useState(false);
  useEffect(() => { AppleAuthentication.isAvailableAsync().then(setApple).catch(() => setApple(false)); }, []);
  // Once signed in, this screen hands over to the profile.
  useEffect(() => { if (account.listener) router.replace('/profile'); }, [account.listener]);

  const withApple = async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL] });
      const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
      if (credential.identityToken) await account.signInWithApple(credential.identityToken, name);
    } catch (problem: any) {
      if (problem?.code !== 'ERR_REQUEST_CANCELED') setError(problem?.message || t('tryAgain'));
    }
  };

  const field = (label: string, value: string, onChange: (v: string) => void, extra: object = {}) => (
    <View style={{ gap: 6 }}>
      <T muted size={13}>{label}</T>
      <TextInput value={value} onChangeText={onChange} placeholderTextColor={colors.faint}
        style={{ height: 50, borderRadius: 12, paddingHorizontal: 14, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 16, textAlign: rtl ? 'right' : 'left' }} {...extra} />
    </View>
  );

  const submit = async () => {
    setBusy(true); setError('');
    try {
      if (mode === 'in') await account.signIn(email.trim(), password);
      else await account.signUp(name.trim(), email.trim(), password);
      setPassword('');
    } catch (problem: any) {
      setError(problem?.message || t('tryAgain'));
    } finally { setBusy(false); }
  };

  const confirmDelete = () => Alert.alert(t('deleteAccount'), t('deleteAccountAsk'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'destructive', onPress: () => account.deleteAccount().catch(() => {}) },
  ]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 18, paddingBottom: insets.bottom + 30, gap: 22 }} keyboardShouldPersistTaps="handled">
        <View style={[row, { justifyContent: 'space-between' }]}>
          <T weight="bold" size={26}>{account.listener ? t('account') : mode === 'in' ? t('signIn') : t('signUp')}</T>
          <Press onPress={() => router.back()} hitSlop={12}><Icon name="close" size={26} /></Press>
        </View>

        {account.listener ? (
          <View style={{ gap: 4, padding: 18, borderRadius: 18, backgroundColor: colors.raised }}>
            <T weight="bold" size={20}>{account.listener.name}</T>
            <T muted size={14}>{account.listener.email}</T>
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <T muted size={14}>{t('signInToSave')}</T>
            {apple && (
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={colors.dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={26}
                style={{ height: 52 }}
                onPress={withApple}
              />
            )}
            {apple && <T muted size={13} style={{ textAlign: 'center' }}>{t('orEmail')}</T>}
            {mode === 'up' && field(t('name'), name, setName, { autoComplete: 'name', textContentType: 'name' })}
            {field(t('email'), email, setEmail, { autoCapitalize: 'none', keyboardType: 'email-address', autoComplete: 'email', textContentType: 'emailAddress' })}
            {field(t('password'), password, setPassword, { secureTextEntry: true, autoComplete: mode === 'in' ? 'current-password' : 'new-password', textContentType: mode === 'in' ? 'password' : 'newPassword' })}
            {error ? <T size={14} style={{ color: colors.danger }}>{error}</T> : null}
            <Press onPress={submit} disabled={busy} scaleTo={0.96} style={{ height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              {busy ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={16} style={{ color: colors.accentText }}>{mode === 'in' ? t('signIn') : t('signUp')}</T>}
            </Press>
            <Press onPress={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(''); }} style={{ alignSelf: 'center', padding: 6 }}>
              <T weight="medium" size={14} style={{ textAlign: 'center' }}>{mode === 'in' ? t('noAccount') : t('haveAccount')}</T>
            </Press>
          </View>
        )}

        <View style={{ gap: 10 }}>
          <T weight="bold" size={17}>{t('language')}</T>
          <Choice value={settings.lang} options={[['ar', 'العربية'], ['en', 'English']]} onChange={settings.setLang} />
        </View>
        <View style={{ gap: 10 }}>
          <T weight="bold" size={17}>{t('appearance')}</T>
          <Choice value={settings.appearance} options={[['system', t('system')], ['dark', t('darkMode')], ['light', t('lightMode')]]} onChange={settings.setAppearance} />
        </View>

        {account.listener && (
          <View style={{ gap: 6 }}>
            <Press onPress={() => account.signOut()} style={{ paddingVertical: 14 }}><T weight="medium" size={16}>{t('signOut')}</T></Press>
            <Press onPress={confirmDelete} style={{ paddingVertical: 14 }}><T weight="medium" size={16} style={{ color: colors.danger }}>{t('deleteAccount')}</T></Press>
          </View>
        )}
        <T faint size={12} style={{ textAlign: 'center' }}>LuKa · {t('soundsBetter')}</T>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
