// Spotify's side menu from the avatar on Home: your account card, other accounts, then shortcuts.
import { ClockOver } from '../lib/clock';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { myPicture } from '../lib/myProfile';
import { api } from '../lib/api';
import { startUpload } from '../lib/upload';
import { askName } from './TrackMenu';
import { preloadProfileCounts } from '../lib/profileCounts';
import { useSettings } from '../lib/settings';
import { Avatar, Icon, Press, T, useRow, VerifiedBadge } from './ui';
import { ground } from '../lib/themes';

export function SideMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const me = account.listener;
  const { width } = useWindowDimensions();
  const panelWidth = width * 0.86;
  // Driven by hand (entering animations do not run inside a Modal): a slow, soft slide and fade.
  const [shown, setShown] = useState(false);
  const p = useSharedValue(0);
  useEffect(() => {
    if (open && me) preloadProfileCounts(me.id);
    if (open) { setShown(true); p.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }); }
    else p.value = withTiming(0, { duration: 380, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(setShown)(false); });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - p.value) * panelWidth * (rtl ? 1 : -1) }] }));
  const dim = useAnimatedStyle(() => ({ opacity: p.value }));
  if (!me) return null;
  const go = (fn: () => void) => { onClose(); setTimeout(fn, 260); };
  const others = account.saved.filter((x) => x.listener.id !== me.id);
  const panel = ground(colors, '#1f1f22', '#f4f4f6', 'bg');
  const card = ground(colors, '#2a2a2e', '#ffffff', 'surface');

  const item = (icon: any, label: string, onPress: () => void) => (
    <Press onPress={() => go(onPress)} scaleTo={0.98} style={[row, { gap: 18, paddingHorizontal: 22, paddingVertical: 16 }]}>
      <Icon name={icon} size={26} />
      <T size={17}>{label}</T>
    </Press>
  );

  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={onClose}><ClockOver dark={colors.dark} />
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.4)' }, dim]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <View pointerEvents="box-none" style={{ flex: 1, flexDirection: rtl ? 'row-reverse' : 'row' }}>
        <Animated.View style={[{ width: panelWidth, backgroundColor: panel, paddingTop: insets.top + 16 }, slide]}>
          <View style={{ marginHorizontal: 10, borderRadius: 14, backgroundColor: card, overflow: 'hidden' }}>
            {/* Who is using the app now: the listener, or the artist page linked to this account. */}
            {account.asArtist && me.artist ? (
              <Press onPress={() => go(() => router.push('/profile'))} scaleTo={0.98} style={[row, { gap: 14, padding: 14 }]}>
                <Avatar name={me.artist.name} uri={me.artist.avatar || undefined} size={52} />
                <View style={{ flex: 1 }}>
                  <View style={[row, { gap: 6 }]}>
                    <T weight="bold" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{me.artist.name}</T>
                    {me.artist.verified ? <VerifiedBadge page={me.artist} tone={me.artist.verified} size={15} owner={me.artist.owner} /> : null}
                  </View>
                  <T muted size={14}>{t('viewProfile')}</T>
                </View>
              </Press>
            ) : (
              <Press onPress={() => go(() => router.push('/profile'))} scaleTo={0.98} style={[row, { gap: 14, padding: 14 }]}>
                <Avatar name={me.name} uri={myPicture(me)} size={52} />
                <View style={{ flex: 1 }}>
                  <View style={[row, { gap: 6 }]}>
                    <T weight="bold" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{me.name}</T>
                    {me.verified ? <VerifiedBadge of={me} tone={me.verified} size={15} /> : null}
                  </View>
                  <T muted size={14}>{t('viewProfile')}</T>
                </View>
              </Press>
            )}
            {/* The other accounts as small round pictures, then "Add account", like Spotify. */}
            <View style={[row, { gap: 18, paddingHorizontal: 14, paddingTop: 4, paddingBottom: 14, flexWrap: 'wrap' }]}>
              {others.map((x) => {
                const name = x.listener.artist?.name || x.listener.name;
                return (
                  <Press key={x.listener.id} onPress={() => go(async () => {
                    // Signed out on this phone (or the session ended): log in to it instead of doing nothing.
                    // The page underneath stays: the music, now that account's.
                    if (!(await account.switchTo(x.token, Boolean(x.listener.artist)))) router.push('/account');
                  })} scaleTo={0.92} style={{ alignItems: 'center', gap: 6, width: 58 }}>
                    {/* An artist account shows as the artist. */}
                    <Avatar name={name} uri={x.listener.artist ? x.listener.artist.avatar || undefined : x.listener.avatar} size={40} />
                    <T size={11} numberOfLines={1} muted>{(name || '').split(' ')[0]}</T>
                  </Press>
                );
              })}
              <Press onPress={() => go(() => router.push('/welcome'))} scaleTo={0.92} style={{ alignItems: 'center', gap: 6, width: 58 }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: ground(colors, '#3a3a3f', '#e6e6ea'), alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="add" size={24} color={colors.muted} />
                </View>
                <T size={11} numberOfLines={1} muted>{t('addAccount')}</T>
              </Press>
            </View>
          </View>
          <View style={{ marginTop: 14 }}>
            {item('time-outline', t('recentsMenu'), () => router.push({ pathname: '/collection', params: { kind: 'recent' } }))}
            {item('heart-outline', t('likedMenu'), () => router.push({ pathname: '/playlist/[id]', params: { id: 'liked' } }))}
            {account.listener && !account.listener.artist ? item('cloud-upload-outline', t('uploadSong'), () => startUpload(account as any, t)) : null}
            {account.listener ? item('gift-outline', t('gifts'), () => router.push('/gifts')) : null}
            {item('stats-chart-outline', t('yourListening'), () => router.push('/listening' as any))}
            {account.listener ? item('sparkles-outline', t('wrapped'), () => router.push('/wrapped')) : null}
            {account.listener && !account.listener.artist ? item('people-circle-outline', t('joinTeam'), () => askName(t('teamCode'), '', async (code) => {
              try { const r = await api<{ artist: { name: string } }>('/api/app/x/team/join', { method: 'POST', body: { code }, token: account.token }); await account.reload(); Alert.alert(t('joined'), r.artist.name); }
              catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
            }, t)) : null}
            {item('settings-outline', t('settingsPrivacy'), () => router.push('/settings'))}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
