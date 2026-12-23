// Settings and privacy, laid out like Spotify's: two quick tiles, then one row per part,
// each opening its own page, and signing out at the bottom.
import { useEffect, useState } from 'react';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { clearVideoCacheAsync, getCurrentVideoCacheSize } from 'expo-video';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Linking, Platform, ScrollView, Share, StyleSheet, Switch, TextInput, View } from 'react-native';
import { lockAvailable, useAppLockSetting } from '../components/AppLock';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../components/icons';
import { Avatar, Glass, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { usePlayer } from '../lib/player';
import { clearSongCache, downloadsSupported, removeAllDownloads, songSpace } from '../lib/songCache';
import { useSettings } from '../lib/settings';
import { api, peek } from '../lib/api';
import { translate, type WordKey } from '../lib/i18n';
import { pauseAlerts, pausedUntil, quietHours, setQuietHours, type Quiet } from '../lib/notifications';
import { clearMedia, mediaSpace } from '../lib/mediaCache';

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
  const lockSetting = useAppLockSetting();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const me = account.listener;
  // One screen for the list and for each part of it, like Spotify: /settings, then /settings?part=account.
  const { part } = useLocalSearchParams<{ part?: Part }>();
  const [query, setQuery] = useState('');
  // Waves privacy (private account, who can message or comment), shown next to each row.
  const [ws, setWs] = useState<{ private: boolean; messages: string; comments: string; mentions: string } | null>(account.token ? peek<{ settings: any }>('/api/app/w/settings', account.token)?.settings || null : null);
  useEffect(() => { if (account.token) api<{ settings: any }>('/api/app/w/settings', { token: account.token }).then((r) => setWs(r.settings)).catch(() => {}); }, [account.token, part]);
  const [paused, setPaused] = useState(0);
  useEffect(() => { pausedUntil().then(setPaused); }, [part]);
  const [quiet, setQuiet] = useState<Quiet | null>(null);
  useEffect(() => { quietHours().then(setQuiet); }, [part]);
  const changeQuiet = (q: Quiet | null) => { setQuiet(q); setQuietHours(q); };
  const hourOf = (h: number) => new Date(2026, 0, 1, h).toLocaleTimeString(settings.lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { hour: 'numeric' });
  // Room the songs take, shown on the storage page (counted when it opens).
  const [space, setSpace] = useState<{ downloads: number; count: number; cache: number } | null>(null);
  const countSpace = () => {
    songSpace().then((s) => {
      // Waves videos kept on the phone count with the quick-start songs.
      let videos = 0;
      try { videos = Platform.OS === 'web' ? 0 : Number(getCurrentVideoCacheSize()) || 0; } catch { videos = 0; }
      setSpace({ ...s, cache: s.cache + videos + mediaSpace() });
    }).catch(() => {});
  };
  useEffect(() => { if (part === 'storage') countSpace(); }, [part]);
  const size = (bytes: number) => (bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : Math.max(0, Math.round(bytes / 1e6)) + ' MB');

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
    { key: 'privacy', icon: 'lock-closed-outline', label: t('listeningPrivacy'), hint: t('privacySub'), needsAccount: true },
    { key: 'playback', icon: 'volume-medium-outline', label: t('playback'), hint: t('playbackSub') },
    { key: 'notifications', icon: 'notifications-outline', label: t('notificationsWord'), hint: t('notifSub') },
    { key: 'devices', icon: 'phone-portrait-outline', label: t('devices'), hint: t('devicesSub') },
    { key: 'storage', icon: 'download-outline', label: t('dataStorage'), hint: t('storageSub') },
    { key: 'about', icon: 'information-circle-outline', label: t('aboutApp'), hint: t('aboutSub') },
  ];
  const current = parts.find((x) => x.key === part);

  // Pieces of a settings page, like Spotify's: a bold group title, rows with a switch on the side,
  // small notes with an (i), and a line between groups.
  const group = (title: string, first = false) => (
    <View style={{ borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderColor: colors.faint, marginTop: first ? 4 : 18, paddingTop: first ? 4 : 22, marginBottom: 4 }}>
      <T weight="bold" size={21}>{title}</T>
    </View>
  );
  const switchRow = (label: string, hint: string, on: boolean, onChange: (v: boolean) => void) => (
    <View style={[row, { gap: 14, paddingVertical: 12 }]}>
      <View style={{ flex: 1, gap: 3 }}>
        <T weight="medium" size={16}>{label}</T>
        <T muted size={13} style={{ lineHeight: 19 }}>{hint}</T>
      </View>
      {toggle(on, onChange)}
    </View>
  );
  const note = (text: string) => (
    <View style={[row, { gap: 8, alignItems: 'flex-start', paddingBottom: 8 }]}>
      <Icon name="information-circle-outline" size={16} color={colors.muted} />
      <T muted size={13} style={{ flex: 1, lineHeight: 19 }}>{text}</T>
    </View>
  );
  const valueRow = (label: string, value: string) => (
    <View style={[row, { justifyContent: 'space-between', paddingVertical: 14, gap: 12 }]}>
      <T weight="medium" size={16}>{label}</T>
      <T muted size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{value}</T>
    </View>
  );
  const linkRow = (label: string, hint: string | undefined, onPress: () => void) => item({ label, hint, onPress });
  const notifValueShort = () => t('pausedUntil', { time: new Date(paused).toLocaleTimeString(settings.lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { hour: 'numeric', minute: '2-digit' }) });

  const body = () => {
    switch (part) {
      case 'account': return me ? (
        <>
          {item({ icon: 'mail-outline', label: t('emailLabel'), hint: me.email })}
          {item({ icon: 'person-outline', label: t('editProfile'), onPress: () => router.push('/edit-profile') })}
          {item({ icon: 'key-outline', label: t('changePassword'), onPress: () => router.push('/password') })}
          {item({ icon: 'people-outline', label: t('switchAccount'), onPress: () => router.push('/who') })}
          {item({ icon: 'shield-checkmark-outline', label: t('securityDevices'), hint: t('securityDevicesHint'), onPress: () => router.push({ pathname: '/wave-settings', params: { page: 'security' } }) })}
          {item({ icon: 'cloud-download-outline', label: t('downloadYourData'), hint: t('downloadYourDataHint'), onPress: async () => {
            try { const r = await api('/api/app/w/export', { token: account.token }); await Share.share({ message: JSON.stringify(r, null, 2), title: 'LuKa data' }); }
            catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
          } })}
          {item({ icon: 'trash-outline', label: t('deleteAccount'), danger: true, onPress: () => Alert.alert(t('deleteAccount'), t('deleteAccountAsk'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('delete'), style: 'destructive', onPress: () => account.deleteAccount().catch(() => {}) },
          ]) })}
        </>
      ) : null;
      case 'content': return (
        <>
          {group(t('displayPrefs'), true)}
          <View style={{ gap: 8, paddingVertical: 10 }}>
            <T weight="medium" size={16}>{t('language')}</T>
            <Choice value={settings.lang} options={[['ar', 'العربية'], ['en', 'English']]} onChange={settings.setLang} />
          </View>
          <View style={{ gap: 8, paddingVertical: 10 }}>
            <T weight="medium" size={16}>{t('appearance')}</T>
            <Choice value={settings.appearance} options={[['system', t('system')], ['dark', t('darkMode')], ['light', t('lightMode')]]} onChange={settings.setAppearance} />
          </View>
          <View style={{ gap: 8, paddingVertical: 10 }}>
            <T weight="medium" size={16}>{t('textSizeWord')}</T>
            <Choice value={String(settings.bigger)} options={[['1', t('sizeNormal')], ['1.12', t('sizeBig')], ['1.25', t('sizeBigger')]]} onChange={(v) => settings.setBigger(Number(v))} />
          </View>
          {switchRow(t('createButtonLabel'), t('createButtonHint'), settings.flags.createButton, (on) => settings.setFlag('createButton', on))}
          {group(t('videosGroup'))}
          {switchRow(t('showExclusives'), t('showExclusivesHint'), settings.flags.homeExclusives, (on) => settings.setFlag('homeExclusives', on))}
        </>
      );
      case 'privacy': return (
        <>
          {group(t('listeningVisibility'), true)}
          {switchRow(t('privateSession'), t('privateSessionHint'), settings.privateSession, settings.setPrivateSession)}
          {lockAvailable() ? switchRow(t('appLock'), t('appLockHint'), lockSetting[0], (on: boolean) => { lockSetting[1](on); }) : null}
          {group(t('playlistVisibility'))}
          {switchRow(t('newOnProfile'), t('newOnProfileHint'), settings.flags.newOnProfile, (on) => settings.setFlag('newOnProfile', on))}
          {note(t('newOnProfileNote'))}
          {linkRow(t('playlistsOnProfile'), t('publicPlaylistsHint'), () => router.push('/profile-playlists'))}
          {group(t('historyGroup'))}
          {linkRow(t('clearHistory'), t('clearHistoryHint'), () => Alert.alert(t('clearHistory'), t('clearHistoryHint'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('delete'), style: 'destructive', onPress: () => { player.clearHistory(); } },
          ]))}
          {linkRow(t('trackingLabel'), t('trackingHint'), () => Linking.openSettings())}
        </>
      );
      case 'playback': return (
        <>
          {group(t('listeningControls'), true)}
          {switchRow(t('autoplay'), t('autoplayHint'), settings.flags.autoplay, (on) => settings.setFlag('autoplay', on))}
          {/* Crossfade, like Spotify: how long the end of a song overlaps the next one. */}
          <View style={{ paddingVertical: 12, gap: 10 }}>
            <View style={[row, { justifyContent: 'space-between' }]}>
              <T weight="medium" size={16}>{t('crossfade')}</T>
              <T muted size={14}>{player.crossfade ? t('secondsShort', { n: player.crossfade }) : t('offWord')}</T>
            </View>
            <View style={[row, { gap: 8, flexWrap: 'wrap' }]}>
              {[0, 2, 4, 6, 8, 12].map((n) => (
                <Press key={n} onPress={() => player.setCrossfade(n)} scaleTo={0.94} accessibilityState={{ selected: player.crossfade === n }}
                  style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: player.crossfade === n ? colors.text : colors.raised }}>
                  <T weight="bold" size={13} style={{ color: player.crossfade === n ? colors.bg : colors.text }}>{n ? t('secondsShort', { n }) : t('offWord')}</T>
                </Press>
              ))}
            </View>
            <T muted size={13}>{t('crossfadeHint')}</T>
          </View>
          {linkRow(t('equalizer'), t('eqHintShort'), () => router.push('/equalizer'))}
          {switchRow(t('blackPlayer'), t('blackPlayerHint'), settings.flags.blackPlayer, (on) => settings.setFlag('blackPlayer', on))}
          {group(t('backgroundGroup'))}
          {valueRow(t('backgroundPlay'), t('alwaysOn'))}
          {note(t('backgroundPlayHint'))}
        </>
      );
      case 'notifications': {
        const pausedNow = paused > Date.now();
        const pauseFor = async (hours: number) => { await pauseAlerts(hours); setPaused(await pausedUntil()); };
        return (
          <>
            {/* Pause all, like Instagram: nothing on the phone for a while (Activity still fills). */}
            <View style={{ gap: 10, paddingVertical: 8 }}>
              <View style={[row, { justifyContent: 'space-between' }]}>
                <T weight="bold" size={21}>{t('pauseAll')}</T>
                {pausedNow ? <T muted size={14}>{notifValueShort()}</T> : null}
              </View>
              <View style={[row, { gap: 8, flexWrap: 'wrap' }]}>
                {([[0, t('offWord')], [1, t('oneHour')], [8, t('eightHours')], [24, t('oneDay')]] as [number, string][]).map(([h, label]) => {
                  // The chosen one: the shortest that still covers what's left of the pause.
                  const left = (paused - Date.now()) / 36e5;
                  const on = h === 0 ? !pausedNow : pausedNow && left <= h + 0.01 && [1, 8, 24].filter((x) => left <= x + 0.01)[0] === h;
                  return (
                    <Press key={h} onPress={() => pauseFor(h)} scaleTo={0.94} accessibilityState={{ selected: on }}
                      style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: on ? colors.text : colors.raised }}>
                      <T weight="bold" size={13} style={{ color: on ? colors.bg : colors.text }}>{label}</T>
                    </Press>
                  );
                })}
              </View>
            </View>
            {switchRow(t('quietHours'), quiet ? t('quietNow', { from: hourOf(quiet.from), to: hourOf(quiet.to) }) : t('quietHint'), Boolean(quiet), (on) => changeQuiet(on ? { from: 23, to: 7 } : null))}
            {quiet ? (
              <View style={[row, { gap: 10, paddingBottom: 8 }]}>
                {(['from', 'to'] as const).map((k) => (
                  <View key={k} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 46, borderRadius: 23, paddingHorizontal: 6, backgroundColor: colors.raised }}>
                    {[-1, 0, 1].map((d) => (d ? <Press key={d} onPress={() => { let h = (quiet[k] + d + 24) % 24; if (h === quiet[k === 'from' ? 'to' : 'from']) h = (h + d + 24) % 24; changeQuiet({ ...quiet, [k]: h }); }} hitSlop={8} accessibilityLabel={d < 0 ? '-' : '+'} style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={20}>{d < 0 ? '−' : '+'}</T></Press> : <View key={0} style={{ alignItems: 'center' }}><T muted size={11}>{t(k === 'from' ? 'quietFrom' : 'quietTo')}</T><T weight="bold" size={14}>{hourOf(quiet[k])}</T></View>))}
                  </View>
                ))}
              </View>
            ) : null}
            {group(t('messages'))}
            {switchRow(t('directMessages'), t('alertMessagesHint'), settings.flags.alertMessages, (on) => settings.setFlag('alertMessages', on))}
            {group('Waves')}
            {switchRow(t('likesWord'), t('alertLikesHint'), settings.flags.alertLikes, (on) => settings.setFlag('alertLikes', on))}
            {switchRow(t('commentsTitle'), t('alertCommentsHint'), settings.flags.alertComments, (on) => settings.setFlag('alertComments', on))}
            {switchRow(t('mentionsTitle'), t('alertMentionsHint'), settings.flags.alertMentions, (on) => settings.setFlag('alertMentions', on))}
            {switchRow(t('newFollowers'), t('alertFollowersHint'), settings.flags.alertFollowers, (on) => settings.setFlag('alertFollowers', on))}
            {group(t('musicWord'))}
            {switchRow(t('releaseAlerts'), t('releaseAlertsHint'), settings.flags.releaseAlerts, (on) => settings.setFlag('releaseAlerts', on))}
            {note(t('alwaysAlerts'))}
            {linkRow(t('openSettings'), t('alertsSettings'), () => Linking.openSettings())}
          </>
        );
      }
      case 'devices': return (
        <>
          {group(t('deviceManagement'), true)}
          {linkRow(t('bluetoothLabel'), t('bluetoothHint'), () => Linking.openSettings())}
          {linkRow(t('speakersLabel'), t('speakersHint'), () => Linking.openSettings())}
          {note(t('devicesHint'))}
        </>
      );
      case 'storage': return (
        <>
          {group(t('dataSaving'), true)}
          {switchRow(t('dataSaver'), t('dataSaverHint'), settings.flags.dataSaver, (on) => settings.setFlag('dataSaver', on))}
          {note(t('dataSaverMore'))}
          {group(t('storage'))}
          {downloadsSupported && valueRow(t('downloadsSpace'), space ? t('songsCount', { n: space.count }) + ' · ' + size(space.downloads) : '…')}
          {downloadsSupported && space && space.count > 0 && item({ label: t('removeAllDownloads'), danger: true, onPress: () => Alert.alert(t('removeAllDownloads'), t('removeAllDownloadsAsk'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('remove'), style: 'destructive', onPress: async () => { await removeAllDownloads(); countSpace(); } },
          ]) })}
          {downloadsSupported && linkRow(t('songCacheLabel') + (space ? ' · ' + size(space.cache) : ''), t('songCacheHint'), async () => { await clearSongCache(); await clearMedia(); if (Platform.OS !== 'web') { try { await clearVideoCacheAsync(); } catch { /* a video is open: kept */ } } countSpace(); Alert.alert(t('cleared')); })}
          {linkRow(t('clearCache'), t('clearCacheHint'), async () => { await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => {}); Alert.alert(t('cleared')); })}
        </>
      );
      case 'about': return (
        <>
          {valueRow(t('versionLabel'), Constants.expoConfig?.version || '1.0.0')}
          {valueRow(t('appUpdate'), Updates.createdAt && !Updates.isEmbeddedLaunch ? Updates.createdAt.toLocaleDateString() + ' · ' + String(Updates.updateId ?? '').slice(0, 8) : t('builtIn'))}
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.faint, marginVertical: 8 }} />
          {linkRow(t('website'), 'lukahere.com', () => Linking.openURL('https://lukahere.com'))}
          {linkRow(t('supportLabel'), undefined, () => router.push('/support'))}
          {linkRow(t('rightsForm'), t('rightsFormSub'), () => Linking.openURL('https://lukahere.com/copyright.html'))}
        </>
      );
      default: return null;
    }
  };

  const tile = (icon: IconName, label: string, value: string, onPress: () => void) => (
    <Press onPress={onPress} scaleTo={0.96} style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 16, borderRadius: 16, backgroundColor: colors.raised }}>
      <Icon name={icon} size={26} />
      <T weight="medium" size={14}>{label}</T>
      <T muted size={13}>{value}</T>
    </Press>
  );

  // ---------- The main list: one place for everything (music and Waves), grouped, each row showing
  // where it stands now, and a search that finds any setting by name. ----------
  const other = settings.lang === 'ar' ? 'en' : 'ar';
  const both = (key: WordKey) => t(key) + ' ' + translate(other, key);
  const openPart = (p: Part) => () => router.push({ pathname: '/settings', params: { part: p } });
  const wave = (page: string) => () => router.push({ pathname: '/wave-settings', params: { page } });
  const whoLabel = (v?: string) => (v === 'followers' ? t('peopleYouFollowOnly') : v === 'none' || v === 'off' ? t('noOne') : t('everyone'));
  const commentLabel = (v?: string) => (v === 'followers' ? t('followersOnly') : v === 'off' ? t('noOne') : t('everyone'));
  const appearanceLabel = settings.appearance === 'dark' ? t('darkMode') : settings.appearance === 'light' ? t('lightMode') : t('system');
  const alertsOnCount = (['alertMessages', 'alertLikes', 'alertComments', 'alertMentions', 'alertFollowers', 'releaseAlerts'] as const).filter((k) => settings.flags[k] !== false).length;
  const notifValue = paused > Date.now() ? t('pausedUntil', { time: new Date(paused).toLocaleTimeString(settings.lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { hour: 'numeric', minute: '2-digit' }) }) : alertsOnCount === 6 ? t('on') : alertsOnCount ? t('someOn') : t('off');

  type Row = { key: string; icon: IconName; label: string; find: string; value?: string; go?: () => void; right?: React.ReactNode; account?: boolean };
  const sections: { title: string; rows: Row[] }[] = [
    { title: t('account'), rows: [
      { key: 'account', icon: 'person-circle-outline', label: t('account'), find: both('account') + ' email password ' + both('changePassword') + both('deleteAccount'), value: me?.email, go: openPart('account'), account: true },
      { key: 'security', icon: 'shield-checkmark-outline', label: t('securityDevices'), find: both('securityDevices') + ' two-step 2fa', go: wave('security'), account: true },
      { key: 'switch', icon: 'people-outline', label: t('switchAccount'), find: both('switchAccount'), go: () => router.push('/who'), account: true },
    ] },
    { title: t('privacySafety'), rows: [
      { key: 'private', icon: 'lock-closed-outline', label: t('privateAccount'), find: both('privateAccount'), value: ws ? (ws.private ? t('on') : t('off')) : undefined, go: wave('private'), account: true },
      { key: 'messages', icon: 'chatbubble-outline', label: t('directMessages'), find: both('directMessages') + ' read status safe mode', value: ws ? whoLabel(ws.messages) : undefined, go: wave('messages'), account: true },
      { key: 'comments', icon: 'chatbubbles-outline', label: t('commentsTitle'), find: both('commentsTitle') + ' filter keywords', value: ws ? commentLabel(ws.comments) : undefined, go: wave('comments'), account: true },
      { key: 'mentions', icon: 'at-outline', label: t('mentionsTitle'), find: both('mentionsTitle'), value: ws ? whoLabel(ws.mentions) : undefined, go: wave('mentions'), account: true },
      { key: 'blocked', icon: 'ban-outline', label: t('blockedAccounts'), find: both('blockedAccounts') + ' block', go: wave('blocked'), account: true },
      { key: 'close', icon: 'star-outline', label: t('closeFriends'), find: both('closeFriends'), go: wave('close'), account: true },
      { key: 'story', icon: 'aperture-outline', label: t('storySettings'), find: both('storySettings') + both('hideStoryFrom') + both('allowRepliesFrom') + ' story', go: wave('story'), account: true },
      { key: 'listening', icon: 'eye-off-outline', label: t('listeningPrivacy'), find: both('listeningPrivacy') + both('privateSession') + both('clearHistory') + both('playlistsOnProfile'), value: settings.privateSession ? t('privateSession') : undefined, go: openPart('privacy'), account: true },
      ...(lockAvailable() ? [{ key: 'lock', icon: 'scan-outline' as IconName, label: t('appLock'), find: both('appLock') + ' face id passcode', right: toggle(lockSetting[0], (on: boolean) => { lockSetting[1](on); }) }] : []),
    ] },
    { title: t('notificationsWord'), rows: [
      { key: 'notifications', icon: 'notifications-outline', label: t('notificationsWord'), find: both('notificationsWord') + both('pauseAll') + ' likes comments messages followers mentions', value: notifValue, go: openPart('notifications') },
    ] },
    { title: t('musicWord'), rows: [
      { key: 'playback', icon: 'volume-medium-outline', label: t('playback'), find: both('playback') + both('crossfade') + both('autoplay') + both('blackPlayer'), value: player.crossfade ? t('crossfade') + ' · ' + t('secondsShort', { n: player.crossfade }) : undefined, go: openPart('playback') },
      { key: 'equalizer', icon: 'options-outline', label: t('equalizer'), find: both('equalizer') + ' eq bass', go: () => router.push('/equalizer') },
      { key: 'content', icon: 'color-palette-outline', label: t('contentDisplay'), find: both('contentDisplay') + both('language') + both('appearance') + ' dark light', value: (settings.lang === 'ar' ? 'العربية' : 'English') + ' · ' + appearanceLabel, go: openPart('content') },
      { key: 'storage', icon: 'download-outline', label: t('dataStorage'), find: both('dataStorage') + both('dataSaver') + both('clearCache') + both('removeAllDownloads') + ' downloads cache', value: settings.flags.dataSaver ? t('dataSaver') : undefined, go: openPart('storage') },
      { key: 'devices', icon: 'phone-portrait-outline', label: t('devices'), find: both('devices') + ' bluetooth airplay carplay', go: openPart('devices') },
    ] },
    { title: 'Waves', rows: [
      { key: 'manage', icon: 'grid-outline', label: t('managePosts'), find: both('managePosts') + ' waves', go: wave('manage'), account: true },
      { key: 'scheduled', icon: 'time-outline', label: t('scheduledWaves'), find: both('scheduledWaves') + ' schedule', go: () => router.push('/wave-scheduled'), account: true },
      { key: 'drafts', icon: 'document-text-outline', label: t('drafts'), find: both('drafts'), go: () => router.push({ pathname: '/wave-gallery', params: { tab: 'drafts' } }), account: true },
      { key: 'activity', icon: 'pulse-outline', label: t('activityCenter'), find: both('activityCenter') + ' watch history comment history', go: wave('activity'), account: true },
      { key: 'more-waves', icon: 'ellipsis-horizontal-circle-outline', label: t('moreWavesSettings'), find: both('moreWavesSettings') + ' duet reuse downloads liked following viewers', go: () => router.push('/wave-settings'), account: true },
    ] },
    { title: t('supportAbout'), rows: [
      { key: 'support', icon: 'help-buoy-outline', label: t('supportLabel'), find: both('supportLabel') + ' help ticket', go: () => router.push('/support') },
      { key: 'rights', icon: 'document-lock-outline', label: t('rightsForm'), find: both('rightsForm') + ' copyright', go: () => Linking.openURL('https://lukahere.com/copyright.html') },
      { key: 'about', icon: 'information-circle-outline', label: t('aboutApp'), find: both('aboutApp') + ' version update', value: Constants.expoConfig?.version || '', go: openPart('about') },
    ] },
  ];
  const visibleRows = (rows: Row[]) => rows.filter((r) => me || !r.account);

  const rowView = (r: Row, last: boolean) => (
    <View key={r.key}>
      <Press onPress={r.go} disabled={!r.go} scaleTo={0.985} style={[row, { gap: 14, paddingHorizontal: 14, minHeight: 52, paddingVertical: 10 }]}>
        <Icon name={r.icon} size={22} color={colors.text} />
        <T weight="medium" size={16} numberOfLines={1} style={{ flexShrink: 0, maxWidth: '68%' }}>{r.label}</T>
        <T muted size={14} numberOfLines={1} style={{ flex: 1, textAlign: settings.rtl ? 'left' : 'right' }}>{r.value || ''}</T>
        {r.right ?? (r.go ? <Icon name="chevron-forward" size={17} color={colors.muted} flip /> : null)}
      </Press>
      {last ? null : <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.faint, marginStart: 50 }} />}
    </View>
  );
  const card = (rows: Row[]) => (
    <View style={{ borderRadius: 16, backgroundColor: colors.raised, overflow: 'hidden' }}>
      {rows.map((r, i) => rowView(r, i === rows.length - 1))}
    </View>
  );
  const q = query.trim().toLowerCase();
  const found = q ? sections.flatMap((x) => visibleRows(x.rows)).filter((r) => (r.label + ' ' + r.find).toLowerCase().includes(q)) : [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[row, { justifyContent: 'space-between', paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 8 }]}>
        <Press onPress={() => router.back()} hitSlop={10} accessibilityLabel={t('back')}>
          <Glass radius={22} interactive style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" size={24} flip /></Glass>
        </Press>
        <T weight="bold" size={17}>{current ? current.label : t('settings')}</T>
        <View style={{ width: 42 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 48 }}>
        {current ? body() : (
          <>
            {/* Find any setting by name. */}
            <View style={[row, { gap: 8, height: 44, borderRadius: 12, backgroundColor: colors.raised, paddingHorizontal: 12, marginBottom: 14 }]}>
              <Icon name="search" size={18} color={colors.muted} />
              <TextInput value={query} onChangeText={setQuery} placeholder={t('searchSettings')} placeholderTextColor={colors.muted} returnKeyType="search" clearButtonMode="while-editing"
                style={{ flex: 1, color: colors.text, fontSize: 16, fontFamily: settings.font.regular, textAlign: settings.rtl ? 'right' : 'left' }} />
            </View>

            {q ? (
              found.length ? card(found) : <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noSettingFound')}</T>
            ) : (
              <>
                {me ? (
                  <Press onPress={() => router.push('/profile')} scaleTo={0.98} style={[row, { gap: 14, padding: 14, marginBottom: 12, borderRadius: 16, backgroundColor: colors.raised }]}>
                    <Avatar name={me.name} uri={me.avatar} size={56} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={[row, { gap: 6 }]}>
                        <T weight="bold" size={17} numberOfLines={1} style={{ flexShrink: 1 }}>{me.name}</T>
                        {me.verified ? <VerifiedBadge size={14} /> : null}
                      </View>
                      <T muted size={13} numberOfLines={1}>{me.username ? '@' + me.username + ' · ' : ''}{t('viewProfile')}</T>
                    </View>
                    <Icon name="chevron-forward" size={18} color={colors.muted} flip />
                  </Press>
                ) : null}

                <View style={[row, { gap: 12, marginBottom: 6 }]}>
                  {tile('cellular-outline', t('dataSaver'), settings.flags.dataSaver ? t('on') : t('off'), () => settings.setFlag('dataSaver', !settings.flags.dataSaver))}
                  {tile('eye-off-outline', t('privateSession'), settings.privateSession ? t('on') : t('off'), () => settings.setPrivateSession(!settings.privateSession))}
                </View>

                {sections.map((x) => {
                  const rows = visibleRows(x.rows);
                  if (!rows.length) return null;
                  return (
                    <View key={x.title} style={{ marginTop: 18 }}>
                      <T muted weight="bold" size={13} style={{ marginBottom: 8, paddingHorizontal: 4 }}>{x.title}</T>
                      {card(rows)}
                    </View>
                  );
                })}

                <View style={{ marginTop: 28, gap: 10 }}>
                  <Press onPress={() => (me ? Alert.alert(t('signOut'), undefined, [{ text: t('cancel'), style: 'cancel' }, { text: t('signOut'), style: 'destructive', onPress: () => account.signOut() }]) : router.push('/account'))} scaleTo={0.97}
                    style={{ height: 50, borderRadius: 16, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                    <T weight="bold" size={16} style={{ color: me ? colors.danger : colors.text }}>{me ? t('signOut') : t('signIn')}</T>
                  </Press>
                  <T muted size={12} style={{ textAlign: 'center' }}>LuKaMusic {Constants.expoConfig?.version || ''}</T>
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
