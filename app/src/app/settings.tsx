// The app's own settings: your account, listening and its privacy, alerts and music. Waves has settings of its own
// (wave-settings.tsx, from the menu on your Waves profile). One row per part, each opening its own page.
import { useEffect, useState } from 'react';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { clearVideoCacheAsync, getCurrentVideoCacheSize } from 'expo-video';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Linking, Platform, ScrollView, Share, View } from 'react-native';
import { goBack, goHome } from '../lib/goBack';
import { Band, MenuRow, PageHead, Pills, SearchBox } from '../components/kit';
import { Panel } from '../components/Panel';
import { lockAvailable, useAppLockSetting } from '../components/AppLock';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../components/icons';
import { Avatar, GlassIcon, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { ProveSheet } from '../components/ProveSheet';
import { useAccount } from '../lib/account';
import { usePlayer } from '../lib/player';
import { clearSongCache, downloadsSupported, removeAllDownloads, songSpace } from '../lib/songCache';
import { baseOf } from '../lib/themes';
import { useSettings } from '../lib/settings';
import { api } from '../lib/api';
import { translate, type WordKey } from '../lib/i18n';
import { pauseAlerts, pausedUntil, quietHours, setQuietHours, type Quiet } from '../lib/notifications';
import { clearMedia, mediaSpace } from '../lib/mediaCache';

type Part = 'account' | 'content' | 'privacy' | 'playback' | 'notifications' | 'storage' | 'about';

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
  const { part, of } = useLocalSearchParams<{ part?: Part; /** Waves' own alerts, opened from Waves' settings. */ of?: 'waves' }>();
  const [query, setQuery] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [quietOpen, setQuietOpen] = useState(false); const [looking, setLooking] = useState(false);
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

  const item = ({ icon, label, hint, onPress, danger }: { icon?: IconName; label: string; hint?: string; onPress?: () => void; danger?: boolean }) => <MenuRow key={label} tall={64} icon={icon} label={label} hint={hint} danger={danger} onPress={onPress} />;

  const parts: { key: Part; icon: IconName; label: string; hint: string; needsAccount?: boolean }[] = [
    { key: 'account', icon: 'person-circle-outline', label: t('account'), hint: t('accountSub'), needsAccount: true },
    { key: 'content', icon: 'musical-note-outline', label: t('contentDisplay'), hint: t('contentSub') },
    { key: 'privacy', icon: 'lock-closed-outline', label: t('listeningPrivacy'), hint: t('privacySub'), needsAccount: true },
    { key: 'playback', icon: 'volume-medium-outline', label: t('playback'), hint: t('playbackSub') },
    { key: 'notifications', icon: 'notifications-outline', label: t('notificationsWord'), hint: t('notifSub') },
    { key: 'storage', icon: 'download-outline', label: t('dataStorage'), hint: t('storageSub') },
    { key: 'about', icon: 'information-circle-outline', label: t('aboutApp'), hint: t('aboutSub') },
  ];
  const current = parts.find((x) => x.key === part);

  // Pieces of a settings page: open rows, a wide line between two groups.
  const side = { textAlign: settings.rtl ? 'right' as const : 'left' as const };
  const say = (words: string) => <T weight="medium" size={17.5} style={{ paddingHorizontal: 20, paddingTop: 7, paddingBottom: 11, ...side }}>{words}</T>;
  const group = (title: string, first = false) => <>{first ? null : <Band />}<T weight="semi" size={17.5} style={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 5, ...side }}>{title}</T></>;
  const switchRow = (label: string, hint: string, on: boolean, onChange: (v: boolean) => void, icon?: IconName) => <MenuRow key={label} tall={64} icon={icon} label={label} hint={hint || undefined} on={on} onSwitch={onChange} />;
  const note = (text: string) => <T muted size={13.5} style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 10, ...side }}>{text}</T>;
  const valueRow = (label: string, value: string) => <MenuRow key={label} tall={64} label={label} value={value} />;
  const linkRow = (label: string, hint: string | undefined, onPress: () => void, icon?: IconName) => item({ icon, label, hint, onPress });
  const notifValueShort = () => t('pausedUntil', { time: new Date(paused).toLocaleTimeString(settings.lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { hour: 'numeric', minute: '2-digit' }) });

  const body = () => {
    switch (part) {
      case 'account': return me ? (
        <>
          {item({ icon: 'w-mail', label: t('emailLabel'), hint: me.email })}
          {item({ icon: 'w-person', label: t('editProfile'), onPress: () => router.push('/edit-profile') })}
          {item({ icon: 'w-swap', label: t('switchAccount'), onPress: () => router.push({ pathname: '/who', params: { from: 'music' } }) })}
          {item({ icon: 'w-shield', label: t('securityDevices'), hint: t('securityDevicesHint'), onPress: () => router.push({ pathname: '/wave-settings', params: { page: 'security' } }) })}
          {item({ icon: 'w-download', label: t('downloadYourData'), hint: t('downloadYourDataHint'), onPress: async () => {
            try { const r = await api('/api/app/w/export', { token: account.token }); await Share.share({ message: JSON.stringify(r, null, 2), title: t('lukaData') }); }
            catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
          } })}
          {item({ icon: 'w-trash', label: t('deleteAccount'), danger: true, onPress: () => setLeaving(true) })}
        </>
      ) : null;
      case 'content': return (
        <>
          {group(t('displayPrefs'), true)}
          {say(t('language'))}
          <Pills<'ar' | 'en'> pad={20} value={settings.lang} items={[{ key: 'ar', label: 'العربية' }, { key: 'en', label: 'English' }]} onPick={settings.setLang} style={{ marginBottom: 6 }} />
          {say(t('textSizeWord'))}
          <Pills<number> pad={20} value={settings.bigger} items={[{ key: 1, label: t('sizeNormal') }, { key: 1.12, label: t('sizeBig') }, { key: 1.25, label: t('sizeBigger') }]} onPick={settings.setBigger} style={{ marginBottom: 6 }} />
          {switchRow(t('createButtonLabel'), t('createButtonHint'), settings.flags.createButton, (on) => settings.setFlag('createButton', on))}
          {group(t('videosGroup'))}
          {switchRow(t('showExclusives'), t('showExclusivesHint'), settings.flags.homeExclusives, (on) => settings.setFlag('homeExclusives', on))}
        </>
      );
      case 'privacy': return (
        <>
          {group(t('listeningVisibility'), true)}
          {switchRow(t('privateSession'), t('privateSessionHint'), settings.privateSession, settings.setPrivateSession)}
          {group(t('playlistVisibility'))}
          {switchRow(t('newOnProfile'), t('newOnProfileHint'), settings.flags.newOnProfile, (on) => settings.setFlag('newOnProfile', on))}
          {note(t('newOnProfileNote'))}
          {linkRow(t('playlistsOnProfile'), t('publicPlaylistsHint'), () => router.push('/profile-playlists'))}
          {group(t('historyGroup'))}
          {linkRow(t('clearHistory'), t('clearHistoryHint'), () => Alert.alert(t('clearHistory'), t('clearHistoryHint'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('delete'), style: 'default', onPress: () => { player.clearHistory(); } },
          ]))}
          {linkRow(t('trackingLabel'), t('trackingHint'), () => Linking.openSettings())}
        </>
      );
      case 'playback': return (
        <>
          {group(t('listeningControls'), true)}
          {switchRow(t('autoplay'), t('autoplayHint'), settings.flags.autoplay, (on) => settings.setFlag('autoplay', on))}
          {/* Crossfade, like Spotify: how long the end of a song overlaps the next one. */}
          {say(t('crossfade'))}
          <Pills<number> pad={20} value={player.crossfade} items={[0, 2, 4, 6, 8, 12].map((n) => ({ key: n, label: n ? t('secondsShort', { n }) : t('offWord') }))} onPick={player.setCrossfade} />
          {note(t('crossfadeHint'))}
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
            {/* Pause all: nothing on the phone for a while (Activity still fills). */}
            <View style={[row, { alignItems: 'center' }]}><View style={{ flex: 1 }}>{say(t('pauseAll'))}</View>{pausedNow ? <T muted size={15} style={{ paddingHorizontal: 20 }}>{notifValueShort()}</T> : null}</View>
            <Pills<number> value={pausedNow ? [1, 8, 24].find((x) => (paused - Date.now()) / 36e5 <= x + 0.01) || 24 : 0} items={[{ key: 0, label: t('offWord') }, { key: 1, label: t('oneHour') }, { key: 8, label: t('eightHours') }, { key: 24, label: t('oneDay') }]} onPick={pauseFor} style={{ marginBottom: 9 }} />
            <Band />
            {of === 'waves' ? switchRow(t('directMessages'), '', settings.flags.alertMessages, (on) => settings.setFlag('alertMessages', on), 'w-plane') : switchRow(t('releaseAlerts'), t('releaseAlertsHint'), settings.flags.releaseAlerts, (on) => settings.setFlag('releaseAlerts', on), 'w-song')}
            <MenuRow tall={64} icon="w-moon" label={t('quietHours')} value={quiet ? t('quietSpan', { from: hourOf(quiet.from), to: hourOf(quiet.to) }) : t('off')} onPress={() => setQuietOpen(true)} />
            <Band />
            {of === 'waves' ? <>
              {switchRow(t('likesWord'), '', settings.flags.alertLikes, (on) => settings.setFlag('alertLikes', on), 'w-heart')}
              {switchRow(t('commentsTitle'), '', settings.flags.alertComments, (on) => settings.setFlag('alertComments', on), 'w-inbox')}
              {switchRow(t('mentionsTitle'), '', settings.flags.alertMentions, (on) => settings.setFlag('alertMentions', on), 'w-at')}
              {switchRow(t('newFollowers'), '', settings.flags.alertFollowers, (on) => settings.setFlag('alertFollowers', on), 'w-add-person')}
              <Band />
            </> : null}
            {linkRow(t('openSettings'), undefined, () => Linking.openSettings(), 'w-settings')}
            {note(t('alwaysAlerts'))}
            <Panel open={quietOpen} onClose={() => setQuietOpen(false)}>
              <MenuRow label={t('quietHours')} on={Boolean(quiet)} onSwitch={(on) => changeQuiet(on ? { from: 23, to: 7 } : null)} />
              {quiet ? (['from', 'to'] as const).map((k) => (
                <View key={k} style={{ paddingBottom: 12 }}>
                  <T muted size={14.5} style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8, ...side }}>{t(k === 'from' ? 'quietFrom' : 'quietTo')}</T>
                  <Pills<number> pad={20} value={quiet[k]} items={Array.from({ length: 24 }, (_, i) => (k === 'from' ? i + 18 : i + 4) % 24).filter((h) => h !== quiet[k === 'from' ? 'to' : 'from']).map((h) => ({ key: h, label: hourOf(h) }))} onPick={(h) => changeQuiet({ ...quiet, [k]: h })} />
                </View>
              )) : null}
            </Panel>
          </>
        );
      }
      case 'storage': return (
        <>
          {group(t('dataSaving'), true)}
          {switchRow(t('dataSaver'), t('dataSaverHint'), settings.flags.dataSaver, (on) => settings.setFlag('dataSaver', on))}
          {note(t('dataSaverMore'))}
          {group(t('storage'))}
          {downloadsSupported && valueRow(t('downloadsSpace'), space ? t('songsCount', { n: space.count }) + ' · ' + size(space.downloads) : '…')}
          {downloadsSupported && space && space.count > 0 && item({ label: t('removeAllDownloads'), danger: true, onPress: () => Alert.alert(t('removeAllDownloads'), t('removeAllDownloadsAsk'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('remove'), style: 'default', onPress: async () => { await removeAllDownloads(); countSpace(); } },
          ]) })}
          {downloadsSupported && linkRow(t('songCacheLabel') + (space ? ' · ' + size(space.cache) : ''), t('songCacheHint'), async () => { await clearSongCache(); await clearMedia(); if (Platform.OS !== 'web') { try { await clearVideoCacheAsync(); } catch { /* a video is open: kept */ } } countSpace(); Alert.alert(t('cleared')); })}
          {linkRow(t('clearCache'), t('clearCacheHint'), async () => { await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => {}); Alert.alert(t('cleared')); })}
        </>
      );
      case 'about': return (
        <>
          {valueRow(t('versionLabel'), Constants.expoConfig?.version || '1.0.0')}
          {valueRow(t('appUpdate'), Updates.createdAt && !Updates.isEmbeddedLaunch ? Updates.createdAt.toLocaleDateString() + ' · ' + String(Updates.updateId ?? '').slice(0, 8) : t('builtIn'))}
          <Band />
          {linkRow(t('website'), 'lukahere.com', () => Linking.openURL('https://lukahere.com'))}
          {linkRow(t('privacyPolicy'), undefined, () => router.push({ pathname: '/legal', params: { doc: 'privacy' } }))}
          {linkRow(t('termsOfService'), undefined, () => router.push({ pathname: '/legal', params: { doc: 'terms' } }))}
        </>
      );
      default: return null;
    }
  };

  // ---------- The main list: one place for everything (music and Waves), grouped, each row showing
  // where it stands now, and a search that finds any setting by name. ----------
  const other = settings.lang === 'ar' ? 'en' : 'ar';
  const both = (key: WordKey) => t(key) + ' ' + translate(other, key);
  const openPart = (p: Part) => () => router.push({ pathname: '/settings', params: { part: p } });
  const wave = (page: string) => () => router.push({ pathname: '/wave-settings', params: { page } });
  const plainThemes = { system: 'system', dark: 'darkMode', light: 'lightMode' } as Record<string, WordKey>;
  const themeWord = t(plainThemes[settings.theme] || (`theme_${baseOf(settings.theme)}` as WordKey));
  const alertsOn = settings.flags.releaseAlerts !== false;
  const notifValue = paused > Date.now() ? t('pausedUntil', { time: new Date(paused).toLocaleTimeString(settings.lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { hour: 'numeric', minute: '2-digit' }) }) : alertsOn ? t('on') : t('off');

  type Row = { key: string; icon: IconName; label: string; find: string; value?: string; go?: () => void; on?: boolean; set?: (on: boolean) => void; account?: boolean };
  const sections: { title: string; rows: Row[] }[] = [
    { title: t('account'), rows: [
      { key: 'account', icon: 'w-person', label: t('account'), find: both('account') + ' email ' + both('downloadYourData') + both('deleteAccount'), value: me?.email, go: openPart('account'), account: true },
      { key: 'security', icon: 'w-shield', label: t('securityDevices'), find: both('securityDevices') + both('changePassword') + both('changeEmail') + both('backupCodes') + both('appLock') + both('securityLog') + ' two-step 2fa face id passcode', go: wave('security'), account: true },
      { key: 'switch', icon: 'w-swap', label: t('switchAccount'), find: both('switchAccount'), go: () => router.push({ pathname: '/who', params: { from: 'music' } }), account: true },
    ] },
    { title: t('privacySafety'), rows: [
      { key: 'listening', icon: 'w-eye-off', label: t('listeningPrivacy'), find: both('listeningPrivacy') + both('privateSession') + both('clearHistory') + both('playlistsOnProfile'), value: settings.privateSession ? t('privateSession') : undefined, go: openPart('privacy'), account: true },
      // (Signed in, it's with the rest on the Security page.)
      ...(!me && lockAvailable() ? [{ key: 'lock', icon: 'w-face-id' as IconName, label: t('appLock'), find: both('appLock') + ' face id passcode', on: lockSetting[0], set: (on: boolean) => { lockSetting[1](on); } }] : []),
    ] },
    { title: t('notificationsWord'), rows: [
      { key: 'notifications', icon: 'w-bell', label: t('notificationsWord'), find: both('notificationsWord') + both('pauseAll') + ' ' + both('releaseAlerts'), value: notifValue, go: openPart('notifications') },
    ] },
    { title: t('musicWord'), rows: [
      { key: 'playback', icon: 'w-volume', label: t('playback'), find: both('playback') + both('crossfade') + both('autoplay') + both('blackPlayer'), value: player.crossfade ? t('crossfade') + ' · ' + t('secondsShort', { n: player.crossfade }) : undefined, go: openPart('playback') },
      { key: 'equalizer', icon: 'w-sliders', label: t('equalizer'), find: both('equalizer') + ' eq bass', go: () => router.push('/equalizer') },
      { key: 'look', icon: 'w-palette', label: t('lookRow'), find: both('lookRow') + ' ' + both('appThemes') + ' ' + both('darkMode') + ' ' + both('lightMode') + ' theme', value: themeWord, go: () => router.push('/app-themes' as any) },
      { key: 'content', icon: 'w-globe', label: t('contentDisplay'), find: both('contentDisplay') + both('language') + both('textSizeWord'), value: (settings.lang === 'ar' ? 'العربية' : 'English'), go: openPart('content') },
      { key: 'storage', icon: 'w-download', label: t('dataStorage'), find: both('dataStorage') + both('dataSaver') + both('clearCache') + both('removeAllDownloads') + ' downloads cache', value: settings.flags.dataSaver ? t('dataSaver') : undefined, go: openPart('storage') },
    ] },
    { title: t('supportAbout'), rows: [
      { key: 'support', icon: 'w-help', label: t('supportLabel'), find: both('supportLabel') + ' help ticket', go: () => router.push('/support') },
      { key: 'rights', icon: 'w-doc', label: t('rightsForm'), find: both('rightsForm') + ' copyright', go: () => Linking.openURL('https://lukahere.com/copyright.html') },
      { key: 'about', icon: 'w-info', label: t('aboutApp'), find: both('aboutApp') + both('privacyPolicy') + both('termsOfService') + ' version update', value: Constants.expoConfig?.version || '', go: openPart('about') },
    ] },
  ];
  const visibleRows = (rows: Row[]) => rows.filter((r) => me || !r.account);

  const rowView = (r: Row) => <MenuRow key={r.key} tall={64} icon={r.icon} label={r.label} value={r.value} on={r.on} onSwitch={r.set} onPress={r.go} />;
  const q = query.trim().toLowerCase();
  const found = q ? sections.flatMap((x) => visibleRows(x.rows)).filter((r) => (r.label + ' ' + r.find).toLowerCase().includes(q)) : [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={current ? current.label : t('settingsTitle')} onBack={() => goBack()} end={current ? undefined : <GlassIcon icon={looking ? 'close' : 'w-search'} onPress={() => { setLooking(!looking); setQuery(''); }} label={t(looking ? 'closeWord' : 'searchSettings')} />} />
      {looking && !current ? <SearchBox autoFocus value={query} onChange={setQuery} placeholder={t('searchSettings')} style={{ marginHorizontal: 14, marginTop: 10 }} /> : null}
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingTop: 10, paddingBottom: insets.bottom + 48 }}>
        <ProveSheet open={leaving} danger title={t('deleteAccount')} note={t('deleteAccountAsk')} action={t('deleteAccount')} onClose={() => setLeaving(false)} onProof={async (proof) => { await account.deleteAccount(proof); setLeaving(false); goHome(); }} />
        {current ? body() : q ? (found.length ? found.map(rowView) : <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noSettingFound')}</T>) : (
          <>
            {me ? (
              <Press onPress={() => router.push('/profile')} scaleTo={0.985} style={[row, { gap: 14, paddingHorizontal: 20, minHeight: 78 }]}>
                <Avatar name={me.name} uri={me.avatar || me.artist?.avatar || undefined} size={60} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={[row, { gap: 6 }]}><T weight="bold" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{me.name}</T>{me.verified ? <VerifiedBadge of={me} tone={me.verified} size={14} /> : null}</View>
                  <T muted size={14} numberOfLines={1} style={side}>{me.username ? '@' + me.username : ''}</T>
                </View>
                <Icon name="w-next-b" size={17} color={colors.muted} flip />
              </Press>
            ) : null}
            {sections.map((x) => visibleRows(x.rows)).filter((rows) => rows.length).map((rows, i) => <View key={rows[0].key}>{i || me ? <Band /> : null}{rows.map(rowView)}</View>)}
            <MenuRow tall={64} icon={me ? 'w-sign-out' : 'w-person'} label={t(me ? 'signOut' : 'signIn')} arrow={!me} onPress={() => (me ? Alert.alert(t('signOut'), undefined, [{ text: t('cancel'), style: 'cancel' }, { text: t('signOut'), style: 'default', onPress: () => account.signOut() }]) : router.push('/account'))} />
            <T muted size={13} style={{ textAlign: 'center', marginTop: 14 }}>LuKaWaves {Constants.expoConfig?.version || ''}</T>
          </>
        )}
      </ScrollView>
    </View>
  );
}
