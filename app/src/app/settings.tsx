// Settings: language, look, alerts, history, account, version.
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, Linking, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { usePlayer } from '../lib/player';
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

export default function SettingsScreen() {
  const settings = useSettings();
  const { t, colors } = settings;
  const account = useAccount();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const row = useRow();

  const item = (label: string, onPress: () => void, danger = false) => (
    <Press onPress={onPress} scaleTo={0.98} style={[row, { justifyContent: 'space-between', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.line }]}>
      <T weight="medium" size={16} style={danger ? { color: colors.danger } : undefined}>{label}</T>
      {!danger && <Icon name="chevron-forward" size={18} color={colors.faint} flip />}
    </Press>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: insets.bottom + 40, gap: 24 }}>
      <View style={[row, { gap: 14 }]}>
        <Press onPress={() => router.back()} hitSlop={10}><Icon name="chevron-back" size={26} flip /></Press>
        <T weight="bold" size={24}>{t('settings')}</T>
      </View>

      <View style={{ gap: 10 }}>
        <T weight="bold" size={17}>{t('language')}</T>
        <Choice value={settings.lang} options={[['ar', 'العربية'], ['en', 'English']]} onChange={settings.setLang} />
      </View>
      <View style={{ gap: 10 }}>
        <T weight="bold" size={17}>{t('appearance')}</T>
        <Choice value={settings.appearance} options={[['system', t('system')], ['dark', t('darkMode')], ['light', t('lightMode')]]} onChange={settings.setAppearance} />
      </View>

      <View style={{ gap: 4 }}>
        <T weight="bold" size={19}>{t('contentDisplay')}</T>
        {([['movingCover', 'moveCover', 'moveCoverHint'], ['homeExclusives', 'showExclusives', 'showExclusivesHint']] as const).map(([key, label, hint]) => (
          <View key={key} style={[row, { gap: 14, paddingVertical: 12 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <T weight="medium" size={15}>{t(label)}</T>
              <T muted size={12}>{t(hint)}</T>
            </View>
            <Switch value={settings.flags[key]} onValueChange={(on) => settings.setFlag(key, on)} trackColor={{ true: colors.dark ? '#8e9198' : '#3a3d44', false: colors.raised }} thumbColor="#fff" />
          </View>
        ))}
      </View>

      <View style={{ gap: 6 }}>
        <T weight="bold" size={17}>{t('notifications')}</T>
        <T muted size={14}>{t('alertsSettings')}</T>
        <Press onPress={() => Linking.openSettings()} style={{ alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, backgroundColor: colors.raised }}>
          <T weight="medium" size={14}>{t('openSettings')}</T>
        </Press>
      </View>

      <View>
        {item(t('clearHistory'), () => { player.clearHistory(); Alert.alert(t('cleared')); })}
        {account.listener
          ? <>
              {item(t('profile'), () => router.push('/profile'))}
              {item(t('switchAccount'), () => router.push('/who'))}
              {item(t('signOut'), () => { account.signOut(); })}
              {item(t('deleteAccount'), () => Alert.alert(t('deleteAccount'), t('deleteAccountAsk'), [
                { text: t('cancel'), style: 'cancel' },
                { text: t('delete'), style: 'destructive', onPress: () => account.deleteAccount().then(() => router.back()).catch(() => {}) },
              ]), true)}
            </>
          : item(t('signIn'), () => router.push('/account'))}
      </View>

      <T faint size={12} style={{ textAlign: 'center' }}>LuKa · {t('version', { v: Constants.expoConfig?.version || '1.0.0' })}</T>
    </ScrollView>
  );
}
