// LuKa for Artists: the artist enters the one-time code from LuKa Studio, sees their page,
// then links it to their account (signed in already, or log in / sign up right here).
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LookSwitch } from '../components/LookSwitch';
import { SignHead } from '../components/BigField';
import { MainButton } from '../components/kit';
import { Avatar, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';

type Invite = { id: number; name: string; username: string; avatar: string; verified: boolean; owner: boolean };

export default function ForArtists() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [artist, setArtist] = useState<Invite | null>(null);
  const [haveAccount, setHaveAccount] = useState<boolean | null>(null);
  // An artist account is its own account (like adding another account), so a new one is the default.
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // After logging in or signing up here, the link happens as soon as the new session is ready.
  const pending = useRef('');

  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await task(); } catch (problem: any) { setError(problem?.message || t('tryAgain')); setBusy(false); pending.current = ''; return; }
    setBusy(false);
  };

  // Done: into the app as the artist (Studio is in the tab bar).
  const entered = useRef(false);
  const enter = () => {
    if (entered.current) return;
    entered.current = true;
    if (router.canDismiss()) router.dismissAll();
    router.replace('/');
  };
  const claim = async (token: string) => {
    await api('/api/app/artist/claim', { method: 'POST', body: { code }, token });
    account.setAsArtist(true);
    account.reload().catch(() => {});
    enter();
  };

  useEffect(() => {
    if (pending.current && account.token) {
      const go = pending.current; pending.current = '';
      run(() => claim(account.token as string)).catch(() => {});
      void go;
    }
  }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const check = () => run(async () => {
    const r = await api<{ artist: Invite }>(`/api/app/artist/invite?code=${encodeURIComponent(code)}`);
    setArtist(r.artist);
  });

  const linkNew = () => run(async () => {
    pending.current = code;
    // Log in: that account becomes the artist. Create: a new account that is the artist.
    if (haveAccount) await account.signIn(login.trim(), password);
    else { const n = await account.signUp(artist?.name || '', login.trim(), password); router.push({ pathname: '/account', params: { ticket: n.ticket, to: n.sentTo, digits: String(n.digits), email: login.trim() } }); }
  });

  const field = (value: string, onChange: (v: string) => void, extra: object = {}) => (
    <TextInput value={value} onChangeText={onChange} placeholderTextColor={colors.faint} autoCapitalize="none" autoCorrect={false}
      style={{ height: 54, borderRadius: 27, paddingHorizontal: 20, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 17, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} {...extra} />
  );
  const mainButton = (label: string, onPress: () => void, enabled = true) => <MainButton label={label} onPress={onPress} busy={busy} disabled={!enabled} />;

  const back = () => (artist && haveAccount !== null ? (setHaveAccount(null), setError('')) : artist ? (setArtist(null), setError('')) : router.canGoBack() ? router.back() : router.replace('/welcome'));

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <SignHead onBack={back} end={!account.listener ? <LookSwitch /> : null} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: insets.bottom + 30, gap: 18, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        {!artist ? (
          <Animated.View entering={FadeInRight.duration(250)} style={{ gap: 18, marginTop: 24 }}>
            <T weight="bold" size={26}>{t('forArtistsTitle')}</T>
            <T muted size={15}>{t('forArtistsHint')}</T>
            <View style={{ gap: 8, marginTop: 8 }}>
              <T weight="bold" size={15}>{t('inviteCode')}</T>
              <TextInput value={code} onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                autoCapitalize="characters" autoCorrect={false} autoFocus returnKeyType="go" onSubmitEditing={check}
                style={{ height: 60, borderRadius: 30, backgroundColor: colors.raised, color: colors.text, ...font.bold, fontSize: 24, letterSpacing: 4, textAlign: 'center', direction: 'ltr', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
            </View>
            {error ? <T size={14} style={{ color: colors.danger, textAlign: 'center' }}>{error}</T> : null}
            {mainButton(t('continue'), check, code.length >= 6)}
          </Animated.View>
        ) : (
          <Animated.View entering={FadeInRight.duration(250)} style={{ gap: 18, marginTop: 16 }}>
            <View style={{ alignItems: 'center', gap: 12 }}>
              <T muted size={14}>{t('joiningAs')}</T>
              <Avatar name={artist.name} uri={artist.avatar || undefined} size={120} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <T weight="bold" size={26}>{artist.name}</T>
                {artist.verified ? <VerifiedBadge page={artist} tone={artist.verified} size={20} owner={artist.owner} /> : null}
              </View>
              {artist.username ? <T muted size={14}>@{artist.username}</T> : null}
            </View>

            {haveAccount === null ? (
              <View style={{ gap: 12, marginTop: 10 }}>
                {mainButton(t('logIn'), () => setHaveAccount(true))}
                <MainButton quiet label={t('signUpShort')} onPress={() => setHaveAccount(false)} />
              </View>
            ) : (
              <View style={{ gap: 14, marginTop: 6 }}>
                <View style={{ gap: 8 }}>
                  <T weight="bold" size={15}>{haveAccount ? t('emailOrUsername') : t('email')}</T>
                  {field(login, setLogin, { keyboardType: 'email-address', textContentType: haveAccount ? 'username' : 'emailAddress' })}
                </View>
                <View style={{ gap: 8 }}>
                  <T weight="bold" size={15}>{t('password')}</T>
                  {field(password, setPassword, { secureTextEntry: true, textContentType: haveAccount ? 'password' : 'newPassword' })}
                </View>
                {error ? <T size={14} style={{ color: colors.danger, textAlign: 'center' }}>{error}</T> : null}
                {mainButton(haveAccount ? t('logIn') : t('signUpShort'), linkNew, Boolean(login.trim() && password.length >= (haveAccount ? 1 : 8)))}
              </View>
            )}
          </Animated.View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
