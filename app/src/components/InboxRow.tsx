// One line of the Inbox, whatever it is (a chat, a group, activity, the app's own): the same picture size, the same two
// lines of words and the same place for what's at the end.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

export const FACE = 56;
export function Count({ n, quiet }: { n: number; /** Muted: a grey one. */ quiet?: boolean }) {
  const { colors } = useSettings();
  return <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: quiet ? colors.faint : colors.solid, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={11.5} maxFontSizeMultiplier={1} style={{ color: quiet ? '#fff' : colors.solidText, lineHeight: 15 }}>{n > 99 ? '99+' : n}</T></View>;
}
export function RoundIcon({ icon, color }: { icon: any; color: string }) {
  return <View style={{ width: FACE, height: FACE, borderRadius: FACE / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={26} color="#fff" /></View>;
}
export function InboxRow({ face, title, marks, line, bold, end, label, onPress, onPressIn, onLongPress }: {
  face: ReactNode; title: string; /** Beside the name: a badge, muted, pinned. */ marks?: ReactNode; line: ReactNode; /** Something new in it. */ bold?: boolean; end?: ReactNode; label?: string; onPress: () => void; onPressIn?: () => void; onLongPress?: () => void;
}) {
  const { rtl } = useSettings(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  return (
    <Press onPress={onPress} onPressIn={onPressIn} onLongPress={onLongPress} delayLongPress={320} scaleTo={0.98} accessibilityLabel={label} style={{ flexDirection: dir, alignItems: 'center', gap: 12, height: 72 }}>
      <View style={{ width: FACE, height: FACE, alignItems: 'center', justifyContent: 'center' }}>{face}</View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}><T weight={bold ? 'bold' : 'medium'} size={16} numberOfLines={1} style={{ flexShrink: 1, ...side }}>{title}</T>{marks}</View>
        {typeof line === 'string' ? <T muted={!bold} weight={bold ? 'bold' : 'regular'} size={14} numberOfLines={1} style={{ ...side, writingDirection: rtl ? 'rtl' : 'ltr' }}>{line}</T> : line}
      </View>
      {end ? <View style={{ minWidth: 26, alignItems: 'center' }}>{end}</View> : null}
    </Press>
  );
}
/** While the chats are on their way: the shape of them. */
export function InboxShapes() {
  const { colors, rtl } = useSettings();
  return <View>{[0.5, 0.36, 0.44, 0.3].map((w, i) => <View key={i} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, height: 74, opacity: 1 - i * 0.2 }}><View style={{ width: FACE, height: FACE, borderRadius: FACE / 2, backgroundColor: colors.raised }} /><View style={{ flex: 1, gap: 9, alignItems: rtl ? 'flex-end' : 'flex-start' }}><View style={{ width: `${w * 100}%`, height: 12, borderRadius: 6, backgroundColor: colors.raised }} /><View style={{ width: `${(1 - w) * 100}%`, height: 10, borderRadius: 5, backgroundColor: colors.raised }} /></View></View>)}</View>;
}
