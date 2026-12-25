import { useEffect, useState } from 'react';
import { Modal, ScrollView, TextInput, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { GlassIcon, Icon, Press, T } from './ui';

const REASONS = ['reportSpam', 'reportAbuse', 'reportFake', 'reportOther'] as const;

/** Report this account: what's wrong, a note, send. */
export function ReportSheet({ open, onClose, onSend }: { open: boolean; onClose: () => void; onSend: (reasons: string[], note: string) => void }) {
  const { t, colors, font, rtl } = useSettings();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  useEffect(() => { if (open) { setPicked([]); setNote(''); } }, [open]);
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 20, gap: 14 }}>
        <View style={{ flexDirection: dir, alignItems: 'center' }}>
          <T weight="bold" size={20} style={{ flex: 1 }}>{t('reportTitle')}</T>
          <GlassIcon icon="close" size={36} iconSize={18} onPress={onClose} label={t('cancel')} />
        </View>
        <T muted size={14}>{t('reportWhat')}</T>
        {REASONS.map((r) => {
          const on = picked.includes(r);
          return (
            <Press key={r} onPress={() => setPicked(on ? picked.filter((x) => x !== r) : [...picked, r])} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 6 }}>
              <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: on ? colors.text : colors.faint, backgroundColor: on ? colors.solid : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {on ? <Icon name="checkmark" size={15} color={colors.solidText} /> : null}
              </View>
              <T weight="medium" size={15}>{t(r)}</T>
            </Press>
          );
        })}
        <TextInput value={note} onChangeText={setNote} placeholder={t('reportNote')} placeholderTextColor={colors.faint} multiline maxLength={1000}
          style={{ minHeight: 90, padding: 12, borderRadius: 12, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlignVertical: 'top', writingDirection: 'auto' } as any} />
        <Press onPress={() => picked.length && onSend(picked, note)} style={{ height: 46, borderRadius: 23, backgroundColor: colors.solid, opacity: picked.length ? 1 : 0.4, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={15} style={{ color: colors.solidText }}>{t('submitReport')}</T>
        </Press>
      </ScrollView>
    </Modal>
  );
}
