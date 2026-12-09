// Sheets shared by the wave post and edit screens: a bottom sheet, and the place picker.
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

type Vis = 'everyone' | 'followers' | 'friends' | 'me';

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { colors } = useSettings();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingHorizontal: 18, paddingTop: 10, paddingBottom: insets.bottom + 14 }}>
          <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.faint, marginBottom: 10 }} />
          <T weight="bold" size={16} style={{ textAlign: 'center', marginBottom: 8 }}>{title}</T>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function LocationPicker({ value, recent, onPick }: { value: string; recent: string[]; onPick: (v: string) => void }) {
  const { t, colors, font } = useSettings();
  const [q, setQ] = useState(value);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 42, borderRadius: 8, backgroundColor: colors.surface }}>
        <Icon name="search" size={16} color={colors.faint} />
        <TextInput autoFocus value={q} onChangeText={setQ} placeholder={t('searchLocation')} placeholderTextColor={colors.faint} returnKeyType="done" onSubmitEditing={() => onPick(q.trim())}
          style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15 } as any} />
      </View>
      {q.trim() ? (
        <Press onPress={() => onPick(q.trim())} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <Icon name="location" size={18} color="#fe2c55" /><T weight="bold" size={15}>{q.trim()}</T>
        </Press>
      ) : null}
      {recent.filter((p) => !q || p.toLowerCase().includes(q.toLowerCase())).map((p) => (
        <Press key={p} onPress={() => onPick(p)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <Icon name="time-outline" size={18} /><T size={15}>{p}</T>
        </Press>
      ))}
      {value ? <Press onPress={() => onPick('')} style={{ paddingVertical: 10 }}><T weight="bold" size={14} style={{ color: '#fe2c55' }}>{t('removeLocation')}</T></Press> : null}
    </View>
  );
}

/** Who can watch a wave: everyone, followers, or only you. */
export function VisibilityChoices({ value, onPick }: { value: Vis; onPick: (v: Vis) => void }) {
  const { t, colors, rtl } = useSettings();
  const options: [Vis, string, string, any][] = [
    ['everyone', t('everyone'), t('visEveryoneHint'), 'earth-outline'],
    ['followers', t('followersOnly'), t('visFollowersHint'), 'people-outline'],
    ['friends', t('closeFriends'), t('visFriendsHint'), 'star-outline'],
    ['me', t('onlyMe'), '', 'lock-closed-outline'],
  ];
  return (
    <>
      {options.map(([k, label, hint, icon]) => (
        <Press key={k} onPress={() => onPick(k)} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 13 }}>
          <Icon name={icon} size={21} />
          <View style={{ flex: 1, gap: 2 }}><T weight="medium" size={15}>{label}</T>{hint ? <T muted size={12}>{hint}</T> : null}</View>
          <Icon name={value === k ? 'radio-button-on' : 'radio-button-off'} size={22} color={value === k ? '#fe2c55' : colors.faint} />
        </Press>
      ))}
    </>
  );
}
