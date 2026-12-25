// Where a message is written: the camera, the words, then a voice note, photos, stickers and the rest, all in one bar.
// While something is written, the send button takes the place of the four.
import { Platform, View, type TextInputProps } from 'react-native';
import { TextInput } from 'react-native';
import { cameraReady } from '../lib/waveDraft';
import { useSettings } from '../lib/settings';
import { Icon, Press } from './ui';

export function ChatBar({ box, value, onChange, ready, editing, onSend, onCamera, onTalk, onPhotos, onStickers, onMore }: {
  box: React.RefObject<any>; value: string; onChange: TextInputProps['onChangeText']; /** There is something to send. */ ready: boolean; editing: boolean;
  onSend: () => void; onCamera: () => void; onTalk: () => void; onPhotos: () => void; onStickers: () => void; onMore: () => void;
}) {
  const { t, rtl, colors, font } = useSettings(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const tool = (icon: any, label: string, on: () => void) => <Press key={label} onPress={on} scaleTo={0.86} hitSlop={{ top: 6, bottom: 6 }} accessibilityLabel={label} style={{ width: 38, height: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={25} /></Press>;
  return (
    <View style={{ flexDirection: dir, alignItems: 'flex-end', borderRadius: 24, backgroundColor: colors.raised, paddingHorizontal: 5 }}>
      <Press onPress={onCamera} scaleTo={0.9} accessibilityLabel={t('cameraWord')} style={{ width: 38, height: 38, marginVertical: 5, borderRadius: 19, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name={cameraReady ? 'camera' : 'images'} size={21} color={colors.solidText} /></Press>
      <TextInput ref={box} value={value} onChangeText={onChange} placeholder={t('writeMessage')} placeholderTextColor={colors.faint} multiline {...(Platform.OS === 'web' ? { rows: 1 } : {})} maxLength={1000}
        style={{ flex: 1, minHeight: 48, maxHeight: 124, paddingHorizontal: 10, paddingTop: 14, paddingBottom: 13, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto' } as any} />
      {ready ? <Press onPress={onSend} hitSlop={8} accessibilityLabel={t('sendWord')} style={{ width: 42, height: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name={editing ? 'checkmark-circle' : 'arrow-up-circle'} size={38} /></Press>
        : <>{tool('mic-outline', t('voiceNoteWord'), onTalk)}{tool('image-outline', t('photosWord'), onPhotos)}{tool('happy-outline', t('stickersWord'), onStickers)}{tool('add-circle-outline', t('more'), onMore)}</>}
    </View>
  );
}
