// Change password: the current one, then the new one twice. With no password yet, a code from the email says it's them.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MainButton, PageHead } from '../components/kit';
import { ProveSheet, SECURITY, type Security } from '../components/ProveSheet';
import { T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';

export default function Password() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  // Just signed in with a code after forgetting it: the old one isn't asked for.
  const fresh = Boolean(useLocalSearchParams<{ fresh?: string }>().fresh);
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [has, setHas] = useState(() => peek<Security>(SECURITY, account.token)?.hasPassword !== false);
  useEffect(() => { if (!fresh) api<Security>(SECURITY, { token: account.token }).then((s) => setHas(s.hasPassword)).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/wave-settings', params: { page: 'security' } }));
  const done = () => { Alert.alert(t('passwordChanged')); leave(); };

  const save = async () => {
    setError('');
    if (next.length < 8) { setError(t('passwordShort')); return; }
    if (next !== again) { setError(t('passwordsDiffer')); return; }
    setBusy(true);
    try {
      await account.changePassword(current, next);
      done();
    } catch (problem: any) {
      if (problem?.said === 'Confirm it’s you first.') setAsk(true); else setError(problem?.message || t('somethingWrong'));
    } finally {
      setBusy(false);
    }
  };

  const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const field = (label: string, value: string, onChange: (v: string) => void, hint?: string) => (
    <View style={{ gap: 7 }}>
      <T muted size={14.5} style={side}>{label}</T>
      <TextInput value={value} onChangeText={onChange} secureTextEntry autoCapitalize="none" autoCorrect={false} accessibilityLabel={label}
        style={{ ...font.medium, fontSize: 17, color: colors.text, backgroundColor: colors.raised, borderRadius: 27, paddingHorizontal: 20, height: 54, ...side, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
      {hint ? <T muted size={13.5} style={side}>{hint}</T> : null}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={t(has ? 'changePassword' : 'setPassword')} onBack={leave} />
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 16, paddingHorizontal: 14, paddingBottom: insets.bottom + 40, gap: 18 }}>
        {fresh || !has ? null : field(t('currentPassword'), current, setCurrent, t('currentPasswordHint'))}
        {field(t('newPassword'), next, setNext)}
        {field(t('confirmPassword'), again, setAgain)}
        {error ? <T size={15} style={{ color: colors.danger, ...side }}>{error}</T> : null}
        <MainButton label={t('save')} busy={busy} onPress={save} style={{ marginTop: 6 }} />
      </ScrollView>
      <ProveSheet open={ask} onClose={() => setAsk(false)} onProof={async (proof) => { await account.changePassword(current, next, proof); setAsk(false); done(); }} title={t('proveTitle')} action={t('save')} />
    </View>
  );
}
