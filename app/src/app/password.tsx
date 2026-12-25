// Change password: current one (skipped by people who only used a code or Apple), the new one twice.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassIcon, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';

export default function Password() {
  const { t, colors, font } = useSettings();
  const account = useAccount();
  // Just signed in with a code after forgetting it: the old one isn't asked for.
  const fresh = Boolean(useLocalSearchParams<{ fresh?: string }>().fresh);
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError('');
    if (next.length < 8) { setError(t('passwordShort')); return; }
    if (next !== again) { setError(t('passwordsDiffer')); return; }
    setBusy(true);
    try {
      await account.changePassword(current, next);
      Alert.alert(t('passwordChanged'));
      router.back();
    } catch (problem: any) {
      setError(problem?.message || t('somethingWrong'));
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, value: string, onChange: (v: string) => void, hint?: string) => (
    <View style={{ gap: 6 }}>
      <T weight="bold" size={14}>{label}</T>
      <TextInput value={value} onChangeText={onChange} secureTextEntry autoCapitalize="none" autoCorrect={false}
        style={{ fontFamily: font.regular, fontSize: 16, color: colors.text, backgroundColor: colors.raised, borderRadius: 8, paddingHorizontal: 14, height: 50 }} />
      {hint ? <T muted size={12}>{hint}</T> : null}
    </View>
  );

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1, backgroundColor: colors.page }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: insets.bottom + 40, gap: 20 }}>
      <View style={[row, { gap: 14 }]}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={22}>{t('changePassword')}</T>
      </View>
      {fresh ? null : field(t('currentPassword'), current, setCurrent, t('currentPasswordHint'))}
      {field(t('newPassword'), next, setNext)}
      {field(t('confirmPassword'), again, setAgain)}
      {error ? <T size={14} style={{ color: colors.danger }}>{error}</T> : null}
      <Press onPress={save} disabled={busy} scaleTo={0.96} style={{ alignSelf: 'center', marginTop: 8, paddingHorizontal: 34, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
        {busy ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={15} style={{ color: colors.accentText }}>{t('save')}</T>}
      </Press>
    </ScrollView>
  );
}
