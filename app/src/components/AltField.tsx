// Words for whoever can't see the picture: VoiceOver reads them on the wave.
import { Platform, TextInput, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { T } from './ui';

export function AltField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t, colors, font, rtl } = useSettings();
  return (
    <View style={{ gap: 7, paddingVertical: 8 }}>
      <T weight="medium" size={15}>{t('altWord')}</T>
      <TextInput value={value} onChangeText={onChange} maxLength={500} multiline placeholder={t('altHint')} placeholderTextColor={colors.faint}
        style={{ minHeight: 66, borderRadius: 12, padding: 12, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 14.5, textAlign: rtl ? 'right' : 'left', textAlignVertical: 'top', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
    </View>
  );
}
