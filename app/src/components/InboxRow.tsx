// One line of the Inbox, whatever it is (a chat, a group, activity, the app's own): the same picture size, the same two
// lines of words and the same place for what's at the end.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

export const FACE = 64;
export function Count({ n, quiet }: { n: number; /** Muted: a grey one. */ quiet?: boolean }) {
  const { colors } = useSettings();
  return <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, backgroundColor: quiet ? colors.faint : colors.solid, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={13.4} maxFontSizeMultiplier={1} style={{ color: quiet ? '#fff' : colors.solidText, lineHeight: 18 }}>{n > 99 ? '99+' : n}</T></View>;
}
export function RoundIcon({ icon }: { icon: any }) {
  const { colors } = useSettings();
  return <View style={{ width: FACE, height: FACE, borderRadius: FACE / 2, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={28} /></View>;
}
export function InboxRow({ face, title, marks, line, bold, end, label, lines = 1, onPress, onPressIn, onLongPress }: {
  face: ReactNode; title: string; /** Beside the name: a badge, muted, pinned. */ marks?: ReactNode; line: ReactNode; /** Something new in it. */ bold?: boolean; end?: ReactNode; label?: string; /** Of words under the name. */ lines?: number; onPress: () => void; onPressIn?: () => void; onLongPress?: () => void;
}) {
  const { rtl } = useSettings(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  return (
    <Press onPress={onPress} onPressIn={onPressIn} onLongPress={onLongPress} delayLongPress={320} scaleTo={0.98} accessibilityLabel={label} style={{ flexDirection: dir, alignItems: 'center', gap: 15, minHeight: 86, paddingVertical: 8 }}>
      <View style={{ width: FACE, height: FACE, alignItems: 'center', justifyContent: 'center' }}>{face}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight={bold ? 'bold' : 'semi'} size={18} numberOfLines={1} style={{ flexShrink: 1, lineHeight: 24, ...side }}>{title}</T>{marks}</View>
        {typeof line === 'string' ? !line ? null : <T muted={!bold} size={15} numberOfLines={lines} style={{ ...side, lineHeight: 21, writingDirection: rtl ? 'rtl' : 'ltr' }}>{line}</T> : line}
      </View>
      {end ? <View style={{ minWidth: 26, alignItems: 'center' }}>{end}</View> : null}
    </Press>
  );
}
/** While the chats are on their way: the shape of them. */
export function InboxShapes() {
  const { colors, rtl } = useSettings();
  return <View>{[0.5, 0.36, 0.44, 0.3].map((w, i) => <View key={i} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 15, height: 86, opacity: 1 - i * 0.2 }}><View style={{ width: FACE, height: FACE, borderRadius: FACE / 2, backgroundColor: colors.raised }} /><View style={{ flex: 1, gap: 9, alignItems: rtl ? 'flex-end' : 'flex-start' }}><View style={{ width: `${w * 100}%`, height: 12, borderRadius: 6, backgroundColor: colors.raised }} /><View style={{ width: `${(1 - w) * 100}%`, height: 10, borderRadius: 5, backgroundColor: colors.raised }} /></View></View>)}</View>;
}
