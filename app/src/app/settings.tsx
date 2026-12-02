// Settings and privacy, laid out like Spotify's: two quick tiles, then one row per part,
// each opening its own page, and signing out at the bottom.
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Linking, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../components/icons';
import { Avatar, Glass, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';

type Part = 'account' | 'content' | 'privacy' | 'playback' | 'notifications' | 'devices' | 'storage' | 'about';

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
  // One screen for the list and for each part of it, like Spotify: /settings, then /settings?part=account.
  const { part } = useLocalSearchParams<{ part?: Part }>();

  const item = ({ icon, label, hint, onPress, danger, right }: { icon?: IconName; label: string; hint?: string; onPress?: () => void; danger?: boolean; right?: React.ReactNode }) => (
    <Press onPress={onPress} disabled={!onPress} scaleTo={0.985} style={[row, { gap: 16, paddingVertical: 13 }]}>
      {icon ? <Icon name={icon} size={24} color={danger ? colors.danger : colors.text} /> : null}
      <View style={{ flex: 1, gap: 3 }}>
        <T weight="medium" size={16} style={danger ? { color: colors.danger } : undefined}>{label}</T>
        {hint ? <T muted size={13}>{hint}</T> : null}
      </View>
      {right ?? (onPress && !danger ? <Icon name="chevron-forward" size={18} color={colors.muted} flip /> : null)}
    </Press>
  );

  const toggle = (on: boolean, onChange: (v: boolean) => void) => (
    <Switch value={on} onValueChange={onChange} trackColor={{ true: colors.dark ? '#8e9198' : '#3a3d44', false: colors.raised }} thumbColor="#fff" />
  );

  const parts: { key: Part; icon: IconName; label: string; hint: string; needsAccount?: boolean }[] = [
    { key: 'account', icon: 'person-circle-outline', label: t('account'), hint: t('accountSub'), needsAccount: true },
    { key: 'content', icon: 'musical-note-outline', label: t('contentDisplay'), hint: t('contentSub') },
    { key: 'privacy', icon: 'lock-closed-outline', label: t('privacySocial'), hint: t('privacySub'), needsAccount: true },
    { key: 'playback', icon: 'volume-medium-outline', label: t('playback'), hint: t('playbackSub') },
    { key: 'notifications', icon: 'notifications-outline', label: t('notifications'), hint: t('notifSub') },
    { key: 'devices', icon: 'phone-portrait-outline', label: t('devices'), hint: t('devicesSub') },
    { key: 'storage', icon: 'download-outline', label: t('storage'), hint: t('storageSub') },
    { key: 'about', icon: 'information-circle-outline', label: t('aboutApp'), hint: t('aboutSub') },
  ];
  const current = parts.find((x) => x.key === part);
  const lookName = settings.appearance === 'system' ? t('system') : settings.appearance === 'dark' ? t('darkMode') : t('lightMode');
  const nextLook = () => settings.setAppearance(settings.appearance === 'system' ? (colors.dark ? 'light' : 'dark') : settings.appearance === 'dark' ? 'light' : 'system');

  const body = () => {
    switch (part) {
      case 'account': return me ? (
        <>
          {item({ icon: 'mail-outline', label: t('emailLabel'), hint: me.email })}
          {item({ icon: 'person-outline', label: t('editProfile'), onPress: () => router.push('/edit-profile') })}
          {item({ icon: 'key-outline', label: t('changePassword'), onPress: () => router.push('/password') })}
          {item({ icon: 'people-outline', label: t('switchAccount'), onPress: () => router.push('/who') })}
          {item({ icon: 'trash-outline', label: t('deleteAccount'), danger: true, onPress: () => Alert.alert(t('deleteAccount'), t('deleteAccountAsk'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('delete'), style: 'destructive', onPress: () => account.deleteAccount().catch(() => {}) },
          ]) })}
        </>
      ) : null;
      case 'content': return (
        <>
          <View style={{ gap: 8, paddingVertical: 10 }}>
            <T weight="medium" size={16}>{t('language')}</T>
            <Choice value={settings.lang} options={[['ar', 'العربية'], ['en', 'English']]} onChange={settings.setLang} />
          </View>
          <View style={{ gap: 8, paddingVertical: 10 }}>
            <T weight="medium" size={16}>{t('appearance')}</T>
            <Choice value={settings.appearance} options={[['system', t('system')], ['dark', t('darkMode')], ['light', t('lightMode')]]} onChange={settings.setAppearance} />
          </View>
          {item({ label: t('showExclusives'), hint: t('showExclusivesHint'), right: toggle(settings.flags.homeExclusives, (on) => settings.setFlag('homeExclusives', on)) })}
        </>
      );
      case 'privacy': return (
        <>
          {item({ icon: 'albums-outline', label: t('playlistsOnProfile'), hint: t('publicPlaylistsHint'), onPress: () => router.push('/profile-playlists') })}
          {item({ icon: 'time-outline', label: t('clearHistory'), hint: t('clearHistoryHint'), onPress: () => { player.clearHistory(); Alert.alert(t('cleared')); } })}
          {item({ icon: 'eye-off-outline', label: t('trackingLabel'), hint: t('trackingHint'), onPress: () => Linking.openSettings() })}
        </>
      );
      case 'playback': return (
        <>
          {item({ icon: 'musical-notes-outline', label: t('backgroundPlay'), hint: t('backgroundPlayHint') })}
        </>
      );
      case 'notifications': return item({ icon: 'notifications-outline', label: t('openSettings'), hint: t('alertsSettings'), onPress: () => Linking.openSettings() });
      case 'devices': return (
        <>
          {item({ icon: 'bluetooth-outline', label: t('bluetoothLabel'), hint: t('devicesHint'), onPress: () => Linking.openSettings() })}
          {item({ icon: 'wifi-outline', label: t('speakersLabel'), hint: t('devicesHint'), onPress: () => Linking.openSettings() })}
        </>
      );
      case 'storage': return item({ icon: 'trash-outline', label: t('clearCache'), hint: t('clearCacheHint'), onPress: async () => { await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => {}); Alert.alert(t('cleared')); } });
      case 'about': return (
        <>
          {item({ icon: 'information-circle-outline', label: 'LuKaMusic', hint: t('version', { v: Constants.expoConfig?.version || '1.0.0' }) + (Updates.createdAt && !Updates.isEmbeddedLaunch ? ' · ' + t('updatedOn', { d: Updates.createdAt.toLocaleString() }) : '') })}
          {item({ icon: 'globe-outline', label: t('website'), hint: 'lukahere.com', onPress: () => Linking.openURL('https://lukahere.com') })}
          {item({ icon: 'help-circle-outline', label: t('supportLabel'), onPress: () => Linking.openURL('https://lukahere.com/#contact') })}
        </>
      );
      default: return null;
    }
  };

  const tile = (icon: IconName, label: string, value: string, onPress: () => void) => (
    <Press onPress={onPress} scaleTo={0.96} style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 16, borderRadius: 14, backgroundColor: colors.raised }}>
      <Icon name={icon} size={26} />
      <T weight="medium" size={14}>{label}</T>
      <T muted size={13}>{value}</T>
    </Press>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[row, { justifyContent: 'space-between', paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 8 }]}>
        <Press onPress={() => router.back()} hitSlop={10}>
          <Glass radius={21} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" size={24} flip /></Glass>
        </Press>
        <T weight="bold" size={17}>{current ? current.label : t('settings')}</T>
        <View style={{ width: 42 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: insets.bottom + 48 }}>
        {current ? body() : (
          <>
            <View style={[row, { gap: 12, marginBottom: 14 }]}>
              {tile(colors.dark ? 'moon-outline' : 'sunny-outline', t('appearance'), lookName, nextLook)}
              {tile('language-outline', t('language'), settings.lang === 'ar' ? 'العربية' : 'English', () => settings.setLang(settings.lang === 'ar' ? 'en' : 'ar'))}
            </View>

            {me ? (
              <Press onPress={() => router.push('/profile')} scaleTo={0.98} style={[row, { gap: 14, paddingVertical: 10, marginBottom: 6 }]}>
                <Avatar name={me.name} uri={me.avatar} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="bold" size={17} numberOfLines={1}>{me.name}</T>
                  <T muted size={13}>{t('viewProfile')}</T>
                </View>
                <Icon name="chevron-forward" size={18} color={colors.muted} flip />
              </Press>
            ) : null}

            {parts.filter((x) => me || !x.needsAccount).map((x) => (
              <View key={x.key}>{item({ icon: x.icon, label: x.label, hint: x.hint, onPress: () => router.push({ pathname: '/settings', params: { part: x.key } }) })}</View>
            ))}

            <View style={{ marginTop: 28 }}>
              <Press onPress={() => (me ? account.signOut() : router.push('/account'))} scaleTo={0.96} style={{ alignSelf: 'center', paddingHorizontal: 30, height: 46, borderRadius: 23, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={15} style={{ color: colors.accentText }}>{me ? t('signOut') : t('signIn')}</T>
              </Press>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
