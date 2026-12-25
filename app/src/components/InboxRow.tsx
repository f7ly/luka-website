// One line of the Inbox, of Activity and of the requests, whatever it is: the same picture size, the same two lines of words and
// the same place for what's at the end. All of it grows a little on a wider phone, with the picture at the top of the Inbox.
import type { ReactNode } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

/** Sizes for this phone's width. (The phone's own letters are a touch smaller than the browser's at the same size.) */
export function useFit() {
  const { width } = useWindowDimensions(); const k = Math.max(0.96, Math.min(1.12, width / 393)); const w = k * (Platform.OS === 'web' ? 1 : 1.035); const at = (n: number) => Math.round(n * w * 2) / 2;
  return { k, face: Math.round(62 * k), row: Math.round(84 * k), name: at(17), line: at(14.5), part: at(19), title: at(31) };
}
export function Count({ n, quiet, small }: { n: number; /** Muted: a grey one. */ quiet?: boolean; /** Over an icon. */ small?: boolean }) {
  const { colors } = useSettings(); const side = small ? 20 : 24;
  return <View style={{ minWidth: side, height: side, borderRadius: side / 2, paddingHorizontal: small ? 5 : 7, backgroundColor: quiet ? colors.faint : colors.solid, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={small ? 12 : 13.5} maxFontSizeMultiplier={1} style={{ color: quiet ? '#fff' : colors.solidText, lineHeight: small ? 16 : 18, letterSpacing: 0 }}>{n > 99 ? '99+' : n}</T></View>;
}
export function RoundIcon({ icon }: { icon: any }) {
  const { colors } = useSettings(); const { face } = useFit();
  return <View style={{ width: face, height: face, borderRadius: face / 2, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={28} /></View>;
}
/** The words under a name. */
export function Said({ children, lines = 1, strong, color, weight }: { children: ReactNode; lines?: number; /** In the page's own ink. */ strong?: boolean; color?: string; weight?: 'semi' }) {
  const { rtl } = useSettings(); const { line } = useFit();
  return <T muted={!strong && !color} weight={weight} size={line} numberOfLines={lines} style={{ lineHeight: Math.round(line * 1.36), textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr', ...(color ? { color } : {}) }}>{children}</T>;
}
/** The name of a part, and what's at its far side. */
export function PartTitle({ title, end }: { title: string; end?: ReactNode }) {
  const { rtl } = useSettings(); const { part } = useFit();
  return <View style={{ minHeight: 33, paddingTop: 6, paddingBottom: 4, paddingHorizontal: 2, gap: 12, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between' }}><T weight="bold" size={part} numberOfLines={1} accessibilityRole="header" style={{ flexShrink: 1, letterSpacing: rtl ? 0 : -part * 0.025 }}>{title}</T>{end}</View>;
}
export function InboxRow({ face, title, marks, line, bold, end, label, lines = 1, onPress, onPressIn, onLongPress }: {
  face: ReactNode; title: string; /** Beside the name: a badge, muted, pinned. */ marks?: ReactNode; line: ReactNode; /** Something new in it. */ bold?: boolean; end?: ReactNode; label?: string; /** Of words under the name. */ lines?: number; onPress: () => void; onPressIn?: () => void; onLongPress?: () => void;
}) {
  const { rtl } = useSettings(); const fit = useFit(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <Press onPress={onPress} onPressIn={onPressIn} onLongPress={onLongPress} delayLongPress={320} scaleTo={0.98} accessibilityLabel={label} style={{ flexDirection: dir, alignItems: 'center', gap: 15, minHeight: fit.row, paddingVertical: 8 }}>
      <View style={{ width: fit.face, height: fit.face, alignItems: 'center', justifyContent: 'center' }}>{face}</View>
      <View style={{ flex: 1, minWidth: 0, gap: 1.5 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}><T weight={bold ? 'bold' : 'semi'} size={fit.name} numberOfLines={1} style={{ flexShrink: 1, lineHeight: Math.round(fit.name * 1.3), textAlign: rtl ? 'right' : 'left' }}>{title}</T>{marks}</View>
        {typeof line === 'string' ? !line ? null : <Said lines={lines}>{line}</Said> : line}
      </View>
      {end ? <View style={{ minWidth: 26, alignItems: 'center', [rtl ? 'marginRight' : 'marginLeft']: -9 }}>{end}</View> : null}
    </Press>
  );
}
/** While the chats are on their way: the shape of them. */
export function InboxShapes() {
  const { colors, rtl } = useSettings(); const { face, row } = useFit();
  return <View>{[0.5, 0.36, 0.44, 0.3].map((w, i) => <View key={i} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 15, height: row, opacity: 1 - i * 0.2 }}><View style={{ width: face, height: face, borderRadius: face / 2, backgroundColor: colors.raised }} /><View style={{ flex: 1, gap: 9, alignItems: rtl ? 'flex-end' : 'flex-start' }}><View style={{ width: `${w * 100}%`, height: 12, borderRadius: 6, backgroundColor: colors.raised }} /><View style={{ width: `${(1 - w) * 100}%`, height: 10, borderRadius: 5, backgroundColor: colors.raised }} /></View></View>)}</View>;
}
