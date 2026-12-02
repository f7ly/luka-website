// Spotify's side menu from the avatar on Home: your account card, other accounts, then shortcuts.
import { router } from 'expo-router';
import { Modal, Pressable, View } from 'react-native';
import Animated, { FadeIn, SlideInLeft, SlideInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { Avatar, Icon, Press, T, useRow } from './ui';

export function SideMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const me = account.listener;
  if (!me) return null;
  const go = (fn: () => void) => { onClose(); setTimeout(fn, 180); };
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
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1, flexDirection: rtl ? 'row-reverse' : 'row' }}>
        <Animated.View entering={(rtl ? SlideInRight : SlideInLeft).duration(320)} style={{ width: '86%', backgroundColor: panel, paddingTop: insets.top + 16 }}>
          <View style={{ marginHorizontal: 10, borderRadius: 14, backgroundColor: card, overflow: 'hidden' }}>
            <Press onPress={() => go(() => router.push('/profile'))} scaleTo={0.98} style={[row, { gap: 14, padding: 14 }]}>
              <Avatar name={me.name} uri={me.avatar} size={52} />
              <View style={{ flex: 1 }}>
                <T weight="bold" size={18} numberOfLines={1}>{me.name}</T>
                <T muted size={14}>{t('viewProfile')}</T>
              </View>
            </Press>
            {others.map((x) => (
              <Press key={x.listener.id} onPress={() => go(async () => { await account.switchTo(x.token); router.replace('/'); })} scaleTo={0.98}
                style={[row, { gap: 14, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 0.5, borderColor: colors.faint }]}>
                <Avatar name={x.listener.name} uri={x.listener.avatar} size={40} />
                <T weight="medium" size={16} numberOfLines={1} style={{ flex: 1 }}>{x.listener.name}</T>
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
        <Pressable style={{ flex: 1 }} onPress={onClose}>
          <Animated.View entering={FadeIn.duration(300)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }} />
        </Pressable>
      </View>
    </Modal>
  );
}
