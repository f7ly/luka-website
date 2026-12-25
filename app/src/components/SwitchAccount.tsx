// Your accounts in a sheet, like Instagram's: this one first, what's waiting in the others, then Add account. The page
// behind steps back; picking one slides its page in.
import { useEffect } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Easing, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inWaves, useAccount } from '../lib/account';
import { dipped, slideTo } from '../lib/accountSlide';
import { warm } from '../lib/api';
import { useSettings } from '../lib/settings';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export function SwitchAccount({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors, t, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const list = [...account.saved].sort((a, b) => Number(b.listener.id === account.listener?.id) - Number(a.listener.id === account.listener?.id));
  useEffect(() => {
    dipped.value = withTiming(open ? 1 : 0, { duration: open ? 280 : 200, easing: Easing.out(Easing.cubic) });
    if (!open) return;
    // Names, pictures and what's waiting in each, as they are now; and their pages, so they come in full.
    account.refreshSaved().catch(() => {});
    account.saved.filter((x) => x.token && x.listener.id !== account.listener?.id).slice(0, 4).forEach((x) => warm(`/api/app/w/profile/${x.listener.artist ? 'artist/' + Number(x.listener.artist.id) : 'person/' + Number(x.listener.id)}`, x.token));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { dipped.value = 0; }, []);
  const line = { borderTopWidth: 0.5, borderTopColor: colors.line };
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} accessibilityLabel={t('closeWord')} style={{ flex: 1 }} />
      <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 8, paddingHorizontal: 14, paddingBottom: insets.bottom + 14 }}>
        <View style={{ alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: colors.muted, opacity: 0.5, marginBottom: 12 }} />
        <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 460, borderRadius: 16, borderWidth: 0.5, borderColor: colors.line }}>
          {list.map((x, i) => {
            const here = x.listener.id === account.listener?.id;
            const p = x.listener.artist ? inWaves(x.listener.artist) : x.listener;
            const n = x.listener.unread || 0;
            return (
              <Press key={x.listener.id} haptic onPress={() => { onClose(); if (here) return; if (x.token) slideTo({ token: x.token, listener: x.listener }); else router.push('/welcome'); }}
                style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingHorizontal: 14, height: 66, ...(i ? line : {}) }}>
                <Avatar name={p.name} uri={p.avatar || undefined} size={44} />
                <View style={{ flex: 1, gap: 2, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
                  <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
                    <T weight="bold" size={15.5} numberOfLines={1} style={{ flexShrink: 1 }}>{p.username || p.name}</T>
                    {(x.listener.artist ? x.listener.artist.verified : x.listener.verified) ? <VerifiedBadge of={x.listener} tone={x.listener.verified} size={14} owner={x.listener.artist?.owner} /> : null}
                  </View>
                  {n && !here ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /><T muted size={13}>{n === 1 ? t('oneMessageWaiting') : t('messagesWaiting', { n: n > 99 ? '99+' : n })}</T></View> : null}
                </View>
                {here ? <Icon name="checkmark-circle" size={23} color={colors.blueInk} /> : null}
              </Press>
            );
          })}
          <Press onPress={() => { onClose(); router.push('/welcome'); }} style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingHorizontal: 14, height: 66, ...(list.length ? line : {}) }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={25} /></View>
            <T weight="bold" size={15.5}>{t('addAccount')}</T>
          </Press>
        </ScrollView>
      </View>
    </Modal>
  );
}
