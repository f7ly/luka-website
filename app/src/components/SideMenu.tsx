// Spotify's side menu from the avatar on Home: your account card, other accounts, then shortcuts.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { preloadProfileCounts } from '../lib/profileCounts';
import { useSettings } from '../lib/settings';
import { Avatar, Icon, Press, T, useRow, VerifiedBadge } from './ui';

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
  const panel = colors.dark ? '#1f1f22' : '#f4f4f6';
  const card = colors.dark ? '#2a2a2e' : '#ffffff';

  const item = (icon: any, label: string, onPress: () => void) => (
    <Press onPress={() => go(onPress)} scaleTo={0.98} style={[row, { gap: 18, paddingHorizontal: 22, paddingVertical: 16 }]}>
      <Icon name={icon} size={26} />
      <T size={17}>{label}</T>
    </Press>
  );

  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.4)' }, dim]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <View pointerEvents="box-none" style={{ flex: 1, flexDirection: rtl ? 'row-reverse' : 'row' }}>
        <Animated.View style={[{ width: panelWidth, backgroundColor: panel, paddingTop: insets.top + 16 }, slide]}>
          <View style={{ marginHorizontal: 10, borderRadius: 14, backgroundColor: card, overflow: 'hidden' }}>
            {/* Who is using the app now: the listener, or the artist page linked to this account. */}
            {account.asArtist && me.artist ? (
              <Press onPress={() => go(() => router.push({ pathname: '/artist', params: { id: String(me.artist?.id) } }))} scaleTo={0.98} style={[row, { gap: 14, padding: 14 }]}>
                <Avatar name={me.artist.name} uri={me.artist.avatar || undefined} size={52} />
                <View style={{ flex: 1 }}>
                  <View style={[row, { gap: 6 }]}>
                    <T weight="bold" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{me.artist.name}</T>
                    {me.artist.verified ? <VerifiedBadge size={15} owner={me.artist.owner} /> : null}
                  </View>
                  <T muted size={14}>{t('viewProfile')}</T>
                </View>
              </Press>
            ) : (
              <Press onPress={() => go(() => router.push('/profile'))} scaleTo={0.98} style={[row, { gap: 14, padding: 14 }]}>
                <Avatar name={me.name} uri={me.avatar} size={52} />
                <View style={{ flex: 1 }}>
                  <View style={[row, { gap: 6 }]}>
                    <T weight="bold" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{me.name}</T>
                    {me.verified ? <VerifiedBadge size={15} /> : null}
                  </View>
                  <T muted size={14}>{t('viewProfile')}</T>
                </View>
              </Press>
            )}
            {/* The other side of the same account, one tap away. */}
            {me.artist ? (
              <Press onPress={() => go(() => { account.setAsArtist(!account.asArtist); router.replace('/'); })} scaleTo={0.98}
                style={[row, { gap: 14, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 0.5, borderColor: colors.faint }]}>
                {account.asArtist ? <Avatar name={me.name} uri={me.avatar} size={40} /> : <Avatar name={me.artist.name} uri={me.artist.avatar || undefined} size={40} />}
                <View style={{ flex: 1 }}>
                  <T weight="medium" size={16} numberOfLines={1}>{account.asArtist ? me.name : me.artist.name}</T>
                  <T muted size={12}>{account.asArtist ? t('listenerAccount') : t('artistAccount')}</T>
                </View>
              </Press>
            ) : null}
            {others.map((x) => (
              <Press key={x.listener.id} onPress={() => go(async () => { await account.switchTo(x.token, Boolean(x.listener.artist)); router.replace('/'); })} scaleTo={0.98}
                style={[row, { gap: 14, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 0.5, borderColor: colors.faint }]}>
                {/* An artist account shows as the artist. */}
                <Avatar name={x.listener.artist?.name || x.listener.name} uri={x.listener.artist ? x.listener.artist.avatar || undefined : x.listener.avatar} size={40} />
                <View style={{ flex: 1 }}>
                  <T weight="medium" size={16} numberOfLines={1}>{x.listener.artist?.name || x.listener.name}</T>
                  {x.listener.artist ? <T muted size={12}>{t('artistAccount')}</T> : null}
                </View>
              </Press>
            ))}
            <Press onPress={() => go(() => router.push('/welcome'))} scaleTo={0.98}
              style={[row, { gap: 14, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 0.5, borderColor: colors.faint }]}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.dark ? '#3a3a3f' : '#e6e6ea', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="add" size={24} color={colors.muted} />
              </View>
              <T size={16}>{t('addAccount')}</T>
            </Press>
          </View>
          <View style={{ marginTop: 14 }}>
            {item('time-outline', t('recentsMenu'), () => router.push({ pathname: '/collection', params: { kind: 'recent' } }))}
            {item('heart-outline', t('likedMenu'), () => router.push({ pathname: '/playlist/[id]', params: { id: 'liked' } }))}
            {item('settings-outline', t('settingsPrivacy'), () => router.push('/settings'))}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
