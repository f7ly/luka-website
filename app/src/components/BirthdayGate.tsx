// Asked once per account, like TikTok: the month and year of birth. It never shows on the profile.
// Under 13 the account can't be used (it is kept, and signed out); 13 to 17 start with safer
// settings (private account, messages only from people they follow, no downloads of their waves).
import { ClockOver } from '../lib/clock';
import { useState } from 'react';
import { Alert, Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { ApiError, api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { BirthPick } from './BirthPick';
import { Press, T } from './ui';

export function BirthdayGate() {
  const account = useAccount();
  const { t, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const [month, setMonth] = useState(0);
  const [year, setYear] = useState(0);
  const [busy, setBusy] = useState(false);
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

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => {}}><ClockOver dark={colors.dark} />
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 28, paddingBottom: insets.bottom + 16, paddingHorizontal: 22, gap: 18 }}>
        <T weight="bold" size={26}>{t('birthdayTitle')}</T>
        <T muted size={14}>{t('birthdayHint')}</T>
        <BirthPick month={month} year={year} onMonth={setMonth} onYear={setYear} style={{ flex: 1 }} />
        <Press onPress={save} disabled={!month || !year || busy} scaleTo={0.97}
          style={{ height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, opacity: !month || !year || busy ? 0.45 : 1 }}>
          <T weight="bold" size={16} style={{ color: colors.accentText }}>{t('continue')}</T>
        </Press>
      </View>
    </Modal>
  );
}
