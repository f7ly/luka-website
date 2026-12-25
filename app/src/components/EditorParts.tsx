// The buttons that stand over the picture where a wave is made: the round ones, the tools down the side with their
// names, the song's own, and what's along the foot.
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, useWindowDimensions, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { SHADE } from './EditorSheets';
import type { IconName } from './icons';
import { Icon, Press, T } from './ui';

/** A round button over the picture. `bare`: the icon alone. */
export function Round({ icon, label, onPress, size = 42, glyph = 21, flip, bare, on, off }: { icon: IconName; label: string; onPress: () => void; size?: number; glyph?: number; flip?: boolean; bare?: boolean; on?: boolean; off?: boolean }) {
  const { colors } = useSettings();
  return (
    <Press onPress={onPress} disabled={off} hitSlop={8} scaleTo={0.92} accessibilityLabel={label} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.35 : 1, backgroundColor: on ? colors.over : bare ? 'transparent' : colors.veil }}>
      <View style={bare ? SHADE : undefined}><Icon name={icon} size={glyph} color={on ? colors.overText : colors.text} flip={flip} /></View>
    </Press>
  );
}

/** A white button with a word. */
export function Main({ label, onPress, tall = 42, wide, children, off }: { label: string; onPress: () => void; tall?: number; wide?: number; children?: ReactNode; off?: boolean }) {
  const { colors } = useSettings();
  return (
    <Press onPress={onPress} disabled={off} hitSlop={6} scaleTo={0.95} accessibilityLabel={label} style={{ height: tall, minWidth: wide, paddingHorizontal: wide ? 12 : 20, borderRadius: tall / 2, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center' }}>
      {children || <T weight="bold" size={tall > 50 ? 16 : 15} style={{ color: colors.overText }}>{label}</T>}
    </Press>
  );
}

/** One of the tools down the side: its name, then its icon. */
export function SideTool({ icon, label, onPress, on, said, words = true }: { icon: IconName; label: string; onPress: () => void; on?: boolean; /** What it's set to. */ said?: string; words?: boolean }) {
  const { colors, rtl } = useSettings();
  return (
    <Press onPress={onPress} hitSlop={{ left: 8, right: 14, top: 4, bottom: 4 }} accessibilityLabel={label} style={{ height: 49, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 11 }}>
      {words ? <View style={SHADE}><T weight="semi" size={14.5} style={{ color: colors.text }}>{label}</T></View> : null}
      {on ? <View style={{ width: 34, height: 34, margin: -3.5, borderRadius: 17, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center' }}>{said ? <T weight="bold" size={12.5} style={{ color: colors.overText }}>{said}</T> : <Icon name={icon} size={22} color={colors.overText} />}</View>
        : <View style={SHADE}><Icon name={icon} size={27} color={colors.text} /></View>}
    </Press>
  );
}

/** The song on it, or a word to add one. */
export function TrddPill({ title, waiting, onPress, onClear }: { title?: string; waiting?: boolean; onPress: () => void; onClear: () => void }) {
  const { t, colors, rtl } = useSettings(); const { width } = useWindowDimensions();
  return (
    <Press onPress={onPress} scaleTo={0.95} accessibilityLabel={t('addSound')} style={{ height: 42, /* clear of the tools' names */ maxWidth: Math.min(196, width - 236), borderRadius: 21, paddingHorizontal: 16, gap: 7, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', backgroundColor: colors.veil }}>
      {waiting && !title ? <ActivityIndicator size="small" color={colors.text} style={{ width: 18, height: 18 }} /> : <Icon name="w-song" size={18} color={colors.text} />}
      <T weight="semi" size={15} numberOfLines={1} style={{ flexShrink: 1, color: colors.text }}>{title || t('addSound')}</T>
      {title ? <Pressable onPress={onClear} hitSlop={12} accessibilityLabel={t('removeWord')} style={{ marginHorizontal: -3, paddingHorizontal: 3 }}><Icon name="w-close-b" size={15} color={colors.muted} /></Pressable> : null}
    </Press>
  );
}

/** A small list that drops from a button at the top. */
export function DropList<K extends string>({ items, value, onPick, onClose, top, side = 90 }: { items: [K, string][]; value: K; onPick: (k: K) => void; onClose: () => void; top: number; side?: number }) {
  const { colors, rtl } = useSettings();
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Pressable onPress={onClose} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: 'absolute', top, left: side, right: side, borderRadius: 28, paddingVertical: 6, backgroundColor: colors.sheet }}>
        {items.map(([k, label]) => (
          <Press key={k} onPress={() => { onClose(); onPick(k); }} style={{ height: 50, paddingHorizontal: 20, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T weight="semi" size={16} style={{ color: colors.text }}>{label}</T>{k === value ? <Icon name="w-check-b" size={18} color={colors.text} /> : null}
          </Press>
        ))}
      </View>
    </View>
  );
}
