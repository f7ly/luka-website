import { useEffect } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inWaves, useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

/** Switch account, like TikTok: your accounts in a sheet, a tick on this one, then Add account. */
export function SwitchAccount({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors, t, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  // Names, pictures and what's waiting in each, as they are now.
  useEffect(() => { if (open) account.refreshSaved().catch(() => {}); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} />
      <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 14, paddingBottom: insets.bottom + 14 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 }}>
          <View style={{ width: 28 }} />
          <T weight="bold" size={16} style={{ flex: 1, textAlign: 'center' }}>{t('switchAccount')}</T>
          <Press onPress={onClose} hitSlop={10} style={{ width: 28, alignItems: 'flex-end' }}><Icon name="close" size={24} /></Press>
        </View>
        <ScrollView style={{ maxHeight: 420 }}>
          {account.saved.map((x) => {
            const here = x.listener.id === account.listener?.id;
            return (
              <Press key={x.listener.id} onPress={async () => { if (here) { onClose(); return; } onClose(); if (await account.switchTo(x.token, Boolean(x.listener.artist))) router.replace('/waves'); else router.push('/welcome'); }}
                style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
                {/* An account that runs an artist page shows as the artist (picture, name, @, badge). */}
                <Avatar name={(x.listener.artist && inWaves(x.listener.artist))?.name || x.listener.name} uri={(x.listener.artist ? inWaves(x.listener.artist).avatar : x.listener.avatar) || undefined} size={48} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
                    <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{(x.listener.artist && inWaves(x.listener.artist))?.name || x.listener.name}</T>
                    {(x.listener.artist ? x.listener.artist.verified : x.listener.verified) ? <VerifiedBadge size={14} owner={x.listener.artist?.owner} /> : null}
                  </View>
                  {((x.listener.artist && inWaves(x.listener.artist))?.username || x.listener.username) ? <T muted size={13}>@{(x.listener.artist && inWaves(x.listener.artist))?.username || x.listener.username}</T> : null}
                </View>
                {here ? <Icon name="checkmark" size={22} color="#fe2c55" /> : x.listener.unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={12} style={{ color: '#fff' }}>{x.listener.unread > 9 ? '9+' : x.listener.unread}</T></View> : null}
              </Press>
            );
          })}
          <Press onPress={() => { onClose(); router.push('/welcome'); }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={26} /></View>
            <T weight="bold" size={15}>{t('addAccount')}</T>
          </Press>
        </ScrollView>
      </View>
    </Modal>
  );
}
