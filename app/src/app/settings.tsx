// Settings, laid out like Spotify's: your profile on top, then Account, Content and display,
// Playback, Notifications, Storage, About, and signing out at the bottom.
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Alert, Linking, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../components/icons';
import { Avatar, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';

function Choice<V extends string>({ value, options, onChange }: { value: V; options: [V, string][]; onChange: (value: V) => void }) {
  const { colors } = useSettings();
  const row = useRow();
  return (
    <View style={[row, { backgroundColor: colors.raised, borderRadius: 12, padding: 4, gap: 4 }]}>
      {options.map(([key, label]) => (
        <Press key={key} onPress={() => onChange(key)} scaleTo={0.95} style={{ flex: 1, paddingVertical: 9, borderRadius: 9, backgroundColor: value === key ? colors.accent : 'transparent' }}>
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
  const me = account.listener;

  const section = (title: string) => <T weight="bold" size={20} style={{ marginTop: 26, marginBottom: 6 }}>{title}</T>;

  const item = ({ icon, label, hint, onPress, danger, right }: { icon?: IconName; label: string; hint?: string; onPress?: () => void; danger?: boolean; right?: React.ReactNode }) => (
    <Press onPress={onPress} disabled={!onPress} scaleTo={0.985} style={[row, { gap: 14, paddingVertical: 13 }]}>
      {icon ? <Icon name={icon} size={22} color={danger ? colors.danger : colors.muted} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T weight="medium" size={16} style={danger ? { color: colors.danger } : undefined}>{label}</T>
        {hint ? <T muted size={13}>{hint}</T> : null}
      </View>
      {right ?? (onPress && !danger ? <Icon name="chevron-forward" size={18} color={colors.faint} flip /> : null)}
    </Press>
  );

  const toggle = (on: boolean, onChange: (v: boolean) => void) => (
    <Switch value={on} onValueChange={onChange} trackColor={{ true: colors.dark ? '#8e9198' : '#3a3d44', false: colors.raised }} thumbColor="#fff" />
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: insets.bottom + 48 }}>
      <View style={[row, { gap: 14 }]}>
        <Press onPress={() => router.back()} hitSlop={10}><Icon name="chevron-back" size={26} flip /></Press>
        <T weight="bold" size={24}>{t('settings')}</T>
      </View>

      {me ? (
        <Press onPress={() => router.push('/profile')} scaleTo={0.98} style={[row, { gap: 14, marginTop: 22, paddingVertical: 6 }]}>
          <Avatar name={me.name} uri={me.avatar} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <T weight="bold" size={18} numberOfLines={1}>{me.name}</T>
            <T muted size={13}>{t('profile')}</T>
          </View>
          <Icon name="chevron-forward" size={18} color={colors.faint} flip />
        </Press>
      ) : null}

      {me ? (
        <>
          {section(t('account'))}
          {item({ icon: 'mail-outline', label: t('emailLabel'), hint: me.email })}
          {item({ icon: 'person-outline', label: t('editProfile'), onPress: () => router.push('/edit-profile') })}
          {item({ icon: 'key-outline', label: t('changePassword'), onPress: () => router.push('/password') })}
          {item({ icon: 'people-outline', label: t('switchAccount'), onPress: () => router.push('/who') })}
        </>
      ) : null}

      {section(t('contentDisplay'))}
      <View style={{ gap: 8, paddingVertical: 8 }}>
        <T weight="medium" size={15}>{t('language')}</T>
        <Choice value={settings.lang} options={[['ar', 'العربية'], ['en', 'English']]} onChange={settings.setLang} />
      </View>
      <View style={{ gap: 8, paddingVertical: 8 }}>
        <T weight="medium" size={15}>{t('appearance')}</T>
        <Choice value={settings.appearance} options={[['system', t('system')], ['dark', t('darkMode')], ['light', t('lightMode')]]} onChange={settings.setAppearance} />
      </View>
      {item({ label: t('showExclusives'), hint: t('showExclusivesHint'), right: toggle(settings.flags.homeExclusives, (on) => settings.setFlag('homeExclusives', on)) })}

      {section(t('playback'))}
      {item({ icon: 'musical-notes-outline', label: t('backgroundPlay'), hint: t('backgroundPlayHint') })}
      {item({ icon: 'time-outline', label: t('clearHistory'), onPress: () => { player.clearHistory(); Alert.alert(t('cleared')); } })}

      {section(t('notifications'))}
      {item({ icon: 'notifications-outline', label: t('openSettings'), hint: t('alertsSettings'), onPress: () => Linking.openSettings() })}

      {section(t('storage'))}
      {item({ icon: 'trash-outline', label: t('clearCache'), hint: t('clearCacheHint'), onPress: async () => { await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => {}); Alert.alert(t('cleared')); } })}

      {section(t('aboutApp'))}
      {item({ icon: 'globe-outline', label: t('website'), hint: 'lukahere.com', onPress: () => Linking.openURL('https://lukahere.com') })}
      {item({ icon: 'help-circle-outline', label: t('supportLabel'), onPress: () => Linking.openURL('https://lukahere.com/#contact') })}
      {item({ icon: 'information-circle-outline', label: 'LuKaMusic', hint: t('version', { v: Constants.expoConfig?.version || '1.0.0' }) + (Updates.createdAt && !Updates.isEmbeddedLaunch ? ' · ' + t('updatedOn', { d: Updates.createdAt.toLocaleString() }) : '') })}

      <View style={{ marginTop: 30, gap: 4 }}>
        {me ? (
          <>
            <Press onPress={() => account.signOut()} scaleTo={0.96} style={{ alignSelf: 'center', paddingHorizontal: 30, height: 46, borderRadius: 23, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={15} style={{ color: colors.accentText }}>{t('signOut')}</T>
            </Press>
            <Press onPress={() => Alert.alert(t('deleteAccount'), t('deleteAccountAsk'), [
              { text: t('cancel'), style: 'cancel' },
              { text: t('delete'), style: 'destructive', onPress: () => account.deleteAccount().catch(() => {}) },
            ])} hitSlop={8} style={{ alignSelf: 'center', marginTop: 16 }}>
              <T size={14} style={{ color: colors.danger }}>{t('deleteAccount')}</T>
            </Press>
          </>
        ) : (
          <Press onPress={() => router.push('/account')} scaleTo={0.96} style={{ alignSelf: 'center', paddingHorizontal: 30, height: 46, borderRadius: 23, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" size={15} style={{ color: colors.accentText }}>{t('signIn')}</T>
          </Press>
        )}
      </View>
    </ScrollView>
  );
}
