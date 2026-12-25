// Asked once per account, like TikTok: the month and year of birth. It never shows on the profile.
// Under 13 the account can't be used (it is kept, and signed out); 13 to 17 start with safer
// settings (private account, messages only from people they follow, no downloads of their waves).
import { useMemo, useState } from 'react';
import { Alert, Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { ApiError, api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { Press, T } from './ui';

export function BirthdayGate() {
  const account = useAccount();
  const { t, colors, lang, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const [month, setMonth] = useState(0);
  const [year, setYear] = useState(0);
  const [busy, setBusy] = useState(false);
  const now = new Date().getFullYear();
  const years = useMemo(() => Array.from({ length: 100 }, (_, i) => now - 5 - i), [now]);
  const monthName = (m: number) => {
    try { return new Date(2001, m - 1, 1).toLocaleString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { month: 'short' }); } catch { return String(m); }
  };
  const open = Boolean(account.token && account.listener && account.listener.born === false);
  if (!open) return null;

  const save = async () => {
    if (!month || !year || busy) return;
    setBusy(true);
    try {
      const r = await api<{ ok?: boolean; locked?: boolean }>('/api/app/me/born', { method: 'PATCH', body: { year, month }, token: account.token });
      if (r.locked) {
        await account.signOut().catch(() => {});
        Alert.alert(t('tooYoungTitle'), t('tooYoungBody'));
        return;
      }
      await account.reload();
    } catch (problem: any) {
      // Already given on another phone: just refresh.
      if (problem instanceof ApiError && problem.status === 409) { await account.reload(); return; }
      Alert.alert(problem?.message || t('somethingWrong'));
    } finally {
      setBusy(false);
    }
  };

  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => {}}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 28, paddingBottom: insets.bottom + 16, paddingHorizontal: 22, gap: 18 }}>
        <T weight="bold" size={26}>{t('birthdayTitle')}</T>
        <T muted size={14}>{t('birthdayHint')}</T>
        <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <Press key={m} onPress={() => setMonth(m)} accessibilityState={{ selected: month === m }} scaleTo={0.95}
              style={{ width: '22.5%', height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: month === m ? colors.solid : colors.raised }}>
              <T weight="bold" size={14} style={{ color: month === m ? colors.solidText : colors.text }}>{monthName(m)}</T>
            </Press>
          ))}
        </View>
        <View style={{ flex: 1, borderRadius: 16, backgroundColor: colors.raised, overflow: 'hidden' }}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 6 }}>
            {years.map((y) => (
              <Press key={y} onPress={() => setYear(y)} accessibilityState={{ selected: year === y }} scaleTo={0.98}
                style={{ height: 44, marginHorizontal: 6, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: year === y ? colors.solid : 'transparent' }}>
                <T weight={year === y ? 'bold' : 'regular'} size={17} style={{ color: year === y ? colors.solidText : colors.text }}>{String(y)}</T>
              </Press>
            ))}
          </ScrollView>
        </View>
        <Press onPress={save} disabled={!month || !year || busy} scaleTo={0.97}
          style={{ height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, opacity: !month || !year || busy ? 0.45 : 1 }}>
          <T weight="bold" size={16} style={{ color: colors.accentText }}>{t('continue')}</T>
        </Press>
      </View>
    </Modal>
  );
}
