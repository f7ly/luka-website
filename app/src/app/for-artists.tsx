// LuKa for Artists: the artist enters the one-time code from LuKa Studio, sees their page,
// then links it to their account (signed in already, or log in / sign up right here).
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LookSwitch } from '../components/LookSwitch';
import { Avatar, GlassIcon, Press, T, VerifiedBadge } from '../components/ui';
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
  // An artist account is its own account (like adding another account), so a new one is the default.
  const [haveAccount, setHaveAccount] = useState(false);
  // Already signed in: the artist page is linked to this same account (no second account).
  const [useCurrent, setUseCurrent] = useState(Boolean(account.listener));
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
    if (haveAccount) await account.signIn(login.trim(), password);
    else await account.signUp(artist?.name || '', login.trim(), password);
  });

  const field = (value: string, onChange: (v: string) => void, extra: object = {}) => (
    <TextInput value={value} onChangeText={onChange} placeholderTextColor={colors.faint} autoCapitalize="none" autoCorrect={false}
      style={{ height: 50, borderRadius: 4, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.faint, color: colors.text, fontFamily: font.medium, fontSize: 16, textAlign: rtl ? 'right' : 'left' }} {...extra} />
  );
  const mainButton = (label: string, onPress: () => void, enabled = true) => (
    <Press onPress={onPress} disabled={busy || !enabled} scaleTo={0.96}
      style={{ alignSelf: 'center', minWidth: 160, height: 50, paddingHorizontal: 34, borderRadius: 25, backgroundColor: enabled ? colors.accent : colors.raised, alignItems: 'center', justifyContent: 'center' }}>
      {busy ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={16} style={{ textAlign: 'center', color: enabled ? colors.accentText : colors.faint }}>{label}</T>}
    </Press>
  );
  const seg = (on: boolean, label: string, onPress: () => void) => (
    <Press onPress={onPress} scaleTo={0.96} style={{ flex: 1, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.accent : 'transparent' }}>
      <T weight="bold" size={14} style={{ color: on ? colors.accentText : colors.text }}>{label}</T>
    </Press>
  );

  const back = () => (artist ? (setArtist(null), setError('')) : router.canGoBack() ? router.back() : router.replace('/welcome'));

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 22, paddingBottom: insets.bottom + 30, gap: 18, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center', height: 44 }}>
          <GlassIcon icon="chevron-back" flip onPress={back} label={t('back')} />
          {!account.listener ? <LookSwitch /> : null}
        </View>

        {!artist ? (
          <Animated.View entering={FadeInRight.duration(250)} style={{ gap: 18, marginTop: 24 }}>
            <T weight="bold" size={28}>{t('forArtistsTitle')}</T>
            <T muted size={15}>{t('forArtistsHint')}</T>
            <View style={{ gap: 8, marginTop: 8 }}>
              <T weight="bold" size={15}>{t('inviteCode')}</T>
              <TextInput value={code} onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                autoCapitalize="characters" autoCorrect={false} autoFocus returnKeyType="go" onSubmitEditing={check}
                style={{ height: 58, borderRadius: 4, borderWidth: 1, borderColor: colors.faint, color: colors.text, fontFamily: font.bold, fontSize: 24, letterSpacing: 4, textAlign: 'center', direction: 'ltr' } as any} />
            </View>
            {error ? <T size={14} style={{ color: colors.danger, textAlign: 'center' }}>{error}</T> : null}
            {mainButton(t('continue'), check, code.length >= 6)}
          </Animated.View>
        ) : (
          <Animated.View entering={FadeInRight.duration(250)} style={{ gap: 18, marginTop: 16 }}>
            <View style={{ alignItems: 'center', gap: 12 }}>
              <T muted size={14}>{t('joiningAs')}</T>
              <Avatar name={artist.name} uri={artist.avatar || undefined} size={120} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T weight="bold" size={26}>{artist.name}</T>
                {artist.verified ? <VerifiedBadge size={20} owner={artist.owner} /> : null}
              </View>
              {artist.username ? <T muted size={14}>@{artist.username}</T> : null}
            </View>

            {account.listener && useCurrent ? (
              <View style={{ gap: 14, marginTop: 6, alignItems: 'center' }}>
                <T muted size={14} style={{ textAlign: 'center' }}>{t('linkToAccountHint', { name: account.listener.name + (account.listener.username ? ' (@' + account.listener.username + ')' : '') })}</T>
                {error ? <T size={14} style={{ color: colors.danger, textAlign: 'center' }}>{error}</T> : null}
                {mainButton(t('linkThisAccount'), () => run(() => claim(account.token as string)))}
                <Press onPress={() => setUseCurrent(false)} hitSlop={8}><T muted size={14}>{t('useOtherAccount')}</T></Press>
              </View>
            ) : (
              <View style={{ gap: 14, marginTop: 6 }}>
                <View style={{ flexDirection: 'row', padding: 3, borderRadius: 21, backgroundColor: colors.raised }}>
                  {seg(haveAccount, t('artistHaveAccount'), () => setHaveAccount(true))}
                  {seg(!haveAccount, t('artistNewAccount'), () => setHaveAccount(false))}
                </View>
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
