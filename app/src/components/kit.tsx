// The parts every page is made of: the filters, the row of a menu, the wide line between two groups, the main button, the search.
import { Image } from 'expo-image';
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityIndicator, Platform, ScrollView, TextInput, View, type ScrollViewProps, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import type { IconName } from './icons';
import { Switch } from './Switch';
import { GlassIcon, Icon, Press, T } from './ui';
import { RowScroll } from './WaveSheets';

export type Pill<K> = { key: K; label: string; /** What's waiting there. */ count?: number };
/** Filters: the one you're on is the opposite of the page. */
export function Pills<K extends string | number>({ items, value, onPick, pad = 14, small, style }: { items: Pill<K>[]; value: K | null; onPick: (k: K) => void; /** Before the first and after the last. */ pad?: number; small?: boolean; style?: StyleProp<ViewStyle> }) {
  const { colors, rtl } = useSettings(); const tall = small ? 36 : 38;
  return (
    <RowScroll style={style} contentContainerStyle={{ gap: 8, paddingHorizontal: pad, flexDirection: rtl ? 'row-reverse' : 'row', flexGrow: 1 }}>
      {items.map(({ key, label, count }) => {
        const on = key === value;
        return (
          <Press key={String(key)} onPress={() => onPick(key)} scaleTo={0.95} accessibilityRole="tab" accessibilityLabel={count ? `${label}, ${count}` : label} accessibilityState={{ selected: on }} style={{ height: tall, borderRadius: tall / 2, paddingLeft: count && rtl ? 9 : small ? 14 : 16, paddingRight: count && !rtl ? 9 : small ? 14 : 16, gap: 7, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', backgroundColor: on ? colors.solid : colors.raised }}>
            <T weight="semi" size={small ? 14.5 : 15} style={{ color: on ? colors.solidText : colors.text }}>{label}</T>
            {count ? <Count n={count} on={on} /> : null}
          </Press>
        );
      })}
    </RowScroll>
  );
}

/** How many are new. `on`: it stands on the page's opposite. */
export function Count({ n, on, size = 22 }: { n: number; on?: boolean; size?: number }) {
  const { colors } = useSettings();
  return <View style={{ minWidth: size, height: size, borderRadius: size / 2, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.solidText : colors.solid }}><T weight="bold" size={size * 0.57} maxFontSizeMultiplier={1.1} style={{ color: on ? colors.solid : colors.solidText, textAlign: 'center' }}>{n > 99 ? '99+' : n}</T></View>;
}

/** A page opened for one of its rows (from a search): it comes to the row, which lights up once. */
const Sought = createContext<{ label: string; to: (row: any) => void } | null>(null);
export function SeekScroll({ label, children, ...rest }: { /** The row's words, or none. */ label?: string } & ScrollViewProps) {
  const scroll = useRef<any>(null); const inside = useRef<any>(null); const went = useRef(false);
  const to = (row: any) => { if (went.current || !inside.current) return; went.current = true; row.measureLayout(inside.current, (_x: number, y: number) => { if (y > 220) scroll.current?.scrollTo({ y: y - 160, animated: true }); }, () => {}); };
  return <ScrollView ref={scroll} {...rest}><Sought.Provider value={label ? { label, to } : null}><View ref={inside}>{children}</View></Sought.Provider></ScrollView>;
}
/** Something with a name on such a page. */
export function Named({ label, children }: { label: string; children: ReactNode }) {
  const sought = useContext(Sought); return sought && (label === sought.label || label.startsWith(sought.label + ' · ')) ? <Lit to={sought.to}>{children}</Lit> : <>{children}</>;
}
function Lit({ to, children }: { to: (row: any) => void; children: ReactNode }) {
  const { colors } = useSettings(); const ref = useRef<any>(null); const lit = useSharedValue(0); const { raised, page } = colors;
  useEffect(() => { const id = setTimeout(() => { if (ref.current) to(ref.current); lit.value = withTiming(1, { duration: 220 }, () => { lit.value = withDelay(900, withTiming(0, { duration: 500 })); }); }, 380); return () => clearTimeout(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(lit.value, [0, 1], [page, raised]) }), [page, raised]);
  return <Animated.View ref={ref} style={look}>{children}</Animated.View>;
}

/** A row of a menu: the icon, the words, what it's set to, and an arrow (or a switch). */
export function MenuRow({ icon, image, label, value, hint, end, on, onSwitch, onPress, danger, disabled, tall = 58, pad = 20, arrow = true }: { icon?: IconName; /** A logo, in its own colours. */ image?: number; label: string; value?: string; hint?: string; /** In place of what it's set to. */ end?: ReactNode; on?: boolean; onSwitch?: (on: boolean) => void; onPress?: () => void; danger?: boolean; disabled?: boolean; tall?: number; pad?: number; arrow?: boolean }) {
  const { colors, rtl } = useSettings(); const ink = danger ? colors.red : colors.text; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  return (
    <Named label={label}><Press onPress={onSwitch ? () => onSwitch(!on) : onPress} disabled={disabled || !(onSwitch || onPress)} scaleTo={0.985} accessibilityRole={onSwitch ? 'switch' : 'button'} accessibilityState={onSwitch ? { checked: Boolean(on), disabled } : { disabled }} accessibilityLabel={value ? `${label}, ${value}` : label} style={{ minHeight: tall, paddingHorizontal: pad, paddingVertical: 8, gap: 18, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', opacity: disabled ? 0.45 : 1 }}>
      {image ? <Image source={image} style={{ width: 27, height: 27 }} contentFit="contain" /> : icon ? <Icon name={icon} size={27} color={ink} /> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}><T weight="medium" size={17.5} numberOfLines={2} style={{ color: ink, letterSpacing: Platform.OS === 'web' && !rtl ? -0.35 : undefined, ...side }}>{label}</T>{hint ? <T muted size={13.5} style={side}>{hint}</T> : null}</View>
      {end ?? (value ? <T muted size={15} numberOfLines={1} style={{ flexShrink: 1, maxWidth: '48%', textAlign: rtl ? 'left' : 'right' }}>{value}</T> : null)}
      {onSwitch ? <View pointerEvents="none"><Switch value={Boolean(on)} /></View> : onPress && arrow && !danger ? <Icon name="w-next-b" flip size={17} color={colors.muted} /> : null}
    </Press></Named>
  );
}

/** Between two groups of a menu: from edge to edge. */
export function Band() { const { colors } = useSettings(); return <View style={{ height: 7, marginVertical: 7, backgroundColor: colors.band }} />; }

/** The main button of a page. `quiet`: the second one beside it. */
export function MainButton({ label, icon, image, onPress, busy, disabled, quiet, end, style }: { label: string; icon?: IconName; /** A logo, in its own colours. */ image?: number; /** A small one after the word. */ end?: IconName; onPress: () => void; busy?: boolean; disabled?: boolean; quiet?: boolean; style?: StyleProp<ViewStyle> }) {
  const { colors, rtl } = useSettings(); const ink = quiet ? colors.text : colors.solidText;
  return (
    <Press haptic onPress={onPress} disabled={disabled || busy} scaleTo={0.97} accessibilityLabel={label} style={[{ height: 58, borderRadius: 29, paddingHorizontal: 22, gap: 9, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: quiet ? colors.raised : colors.solid, opacity: disabled ? 0.4 : 1 }, style]}>
      {busy ? <ActivityIndicator color={ink} /> : <>{image ? <Image source={image} style={{ width: 23, height: 23 }} contentFit="contain" /> : icon ? <Icon name={icon} size={23} color={ink} /> : null}<T weight="bold" size={16.5} numberOfLines={1} style={{ color: ink, flexShrink: 1 }}>{label}</T>{end ? <Icon name={end} size={15} color={ink} /> : null}</>}
    </Press>
  );
}

/** The search. */
export function SearchBox({ value, onChange, placeholder, style, end, ...rest }: { value: string; onChange: (q: string) => void; placeholder: string; style?: StyleProp<ViewStyle>; /** At its far side while it's empty. */ end?: ReactNode } & Omit<TextInputProps, 'style' | 'value' | 'onChange' | 'placeholder'>) {
  const { colors, rtl, font } = useSettings();
  return (
    <View style={[{ height: 46, borderRadius: 23, paddingHorizontal: 15, gap: 10, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', backgroundColor: colors.raised }, style]}>
      <Icon name="w-search" size={20} color={colors.muted} />
      <TextInput {...rest} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} returnKeyType="search" style={{ flex: 1, minWidth: 0, height: 46, paddingVertical: 0, color: colors.text, ...font.regular, fontSize: 16, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
      {value ? <Press onPress={() => onChange('')} hitSlop={10} scaleTo={0.9}><Icon name="close-circle" size={20} color={colors.muted} /></Press> : end}
    </View>
  );
}

/** The top of a page: back, its name in the middle, and what it has at the far side. */
export function PageHead({ title, onBack, close, done, end, size = 18, under, plain }: { /** The arrow alone, with nothing round it. */ plain?: boolean; title: ReactNode; onBack: () => void; /** An ✕ in place of the arrow. */ close?: boolean; /** A ✓ in place of the arrow. */ done?: boolean; end?: ReactNode; size?: number; /** A smaller line under the name. */ under?: string }) {
  const { t, rtl } = useSettings(); const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 4, paddingHorizontal: plain ? 16 : 14, zIndex: 2 }}>
      <View style={{ height: plain ? 52 : 46, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 58, right: 58, alignItems: 'center' }}>{typeof title === 'string' ? <T weight="bold" size={size} numberOfLines={1} style={{ textAlign: 'center' }}>{title}</T> : title}{under ? <T muted size={13} numberOfLines={1}>{under}</T> : null}</View>
        {plain ? <Press onPress={onBack} hitSlop={12} scaleTo={0.88} accessibilityLabel={t(close ? 'closeWord' : 'back')}><Icon name={close ? 'w-close' : 'w-back'} flip={!close} size={26} /></Press> : <GlassIcon icon={done ? 'w-check-b' : close ? 'close' : 'chevron-back'} flip={!close && !done} onPress={onBack} label={t(done ? 'done' : close ? 'closeWord' : 'back')} />}
        {end || null}
      </View>
    </View>
  );
}

/** Two halves of a page, side by side; the one you're on is filled. */
export function Segments<K extends string>({ items, value, onPick, style }: { items: { key: K; label: string }[]; value: K; onPick: (k: K) => void; style?: StyleProp<ViewStyle> }) {
  const { colors, rtl } = useSettings();
  return (
    <View style={[{ flexDirection: rtl ? 'row-reverse' : 'row', padding: 3, borderRadius: 24, backgroundColor: colors.raised }, style]}>
      {items.map((x) => <Press key={x.key} onPress={() => onPick(x.key)} scaleTo={0.98} accessibilityRole="tab" accessibilityState={{ selected: x.key === value }} style={{ flex: 1, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: x.key === value ? colors.solid : 'transparent' }}><T weight="semi" size={15.5} numberOfLines={1} style={{ color: x.key === value ? colors.solidText : colors.text }}>{x.label}</T></Press>)}
    </View>
  );
}

/** A group of rows on one card. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) { const { colors } = useSettings(); return <View style={[{ borderRadius: 24, overflow: 'hidden', backgroundColor: colors.raised }, style]}>{children}</View>; }
export function CardRow({ icon, image, label, value, on, onSwitch, onPress, danger, last, chevron = true }: { /** False: nothing opens, it's done at once. */ chevron?: boolean; icon?: IconName; /** A mark of its own in place of the icon. */ image?: number; label: string; value?: string; on?: boolean; onSwitch?: (on: boolean) => void; onPress?: () => void; danger?: boolean; last?: boolean }) {
  const { colors, rtl } = useSettings(); const ink = danger ? colors.red : colors.text;
  return (
    <Press onPress={onSwitch ? () => onSwitch(!on) : onPress} scaleTo={0.985} accessibilityRole={onSwitch ? 'switch' : 'button'} accessibilityState={onSwitch ? { checked: Boolean(on) } : undefined} accessibilityLabel={value ? `${label}, ${value}` : label} style={{ minHeight: 54, paddingHorizontal: 15, paddingVertical: 6, gap: 14, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
      {image ? <Image source={image} style={{ width: 24, height: 24 }} contentFit="contain" /> : icon ? <Icon name={icon} size={24} color={ink} /> : null}<T weight="medium" size={16.5} numberOfLines={2} style={{ flex: 1, color: ink, textAlign: rtl ? 'right' : 'left' }}>{label}</T>
      {value ? <T muted size={16}>{value}</T> : null}
      {onSwitch ? <View pointerEvents="none"><Switch value={Boolean(on)} /></View> : danger || !onPress || !chevron ? null : <Icon name="w-next-b" flip size={17} color={colors.muted} />}
      {last ? null : <View style={{ position: 'absolute', bottom: 0, height: 0.5, backgroundColor: colors.line, ...(rtl ? { left: 0, right: 53 } : { left: 53, right: 0 }) }} />}
    </Press>
  );
}
