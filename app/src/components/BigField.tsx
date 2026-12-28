// The sign-in pages' own parts: one big line to write on, the round way on, and the logo between the way back and the step.
import { router } from 'expo-router';
import { type ReactNode, type Ref } from 'react';
import { ActivityIndicator, Platform, TextInput, useWindowDimensions, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../lib/settings';
import type { IconName } from './icons';
import { Logo } from './Logo';
import { Icon, Press, T } from './ui';

export const FAINT = (dark: boolean) => (dark ? '#4A4D55' : '#B9BCC3');

export function SignHead({ onBack, step, of, end }: { onBack: () => void; step?: number; of?: number; end?: ReactNode }) {
  const { t, colors, rtl } = useSettings(); const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 22 }}>
      <View style={{ height: 42, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, alignItems: 'center' }}><Logo size={42} /></View>
        <Press onPress={onBack} hitSlop={14} scaleTo={0.88} accessibilityLabel={t('back')} style={{ [rtl ? 'marginRight' : 'marginLeft']: -8 }}><Icon name="w-back" flip size={28} /></Press>
        {step ? <T weight="bold" size={17} maxFontSizeMultiplier={1.2} style={{ writingDirection: 'ltr' }}>{step}<T weight="bold" size={17} maxFontSizeMultiplier={1.2} style={{ color: colors.muted }}>{' / ' + of}</T></T> : end || null}
      </View>
    </View>
  );
}

/** The question, and what's under it. */
export function Asked({ title, children }: { title: string; children: ReactNode }) {
  const { colors, rtl } = useSettings();
  return <View style={{ paddingHorizontal: 22, paddingTop: 34 }}><T weight="bold" size={23} style={{ color: colors.muted, letterSpacing: rtl ? 0 : -0.8, textAlign: rtl ? 'right' : 'left' }}>{title}</T>{children}</View>;
}

/** One line, written big: it gets smaller as what's written grows. `end`: at its far side. */
export function BigField({ input, value, onChange, hint, lead = '', leadOn, onLead, leadLabel, end, latin, note, bad, ...rest }: { input?: Ref<any>; value: string; onChange: (v: string) => void; hint?: string; /** Before what's written, like @. */ lead?: string; /** It shows with nothing written too. */ leadOn?: boolean; /** Tapped to choose another. */ onLead?: () => void; leadLabel?: string; end?: ReactNode; /** Always from the left: an email, a username. */ latin?: boolean; /** One line under it. */ note?: string; bad?: boolean } & Omit<Partial<TextInputProps>, 'value' | 'onChange' | 'onChangeText' | 'style'>) {
  const { colors, rtl, font } = useSettings(); const { width } = useWindowDimensions(); const right = rtl && !(latin && (value || leadOn));
  const long = (value ? lead + value : (leadOn ? lead : '') + (hint || '')).length; const size = Math.max(20, Math.min(36, Math.floor((Math.min(width, 520) - 44 - (end ? 44 : 0) - (onLead ? 24 : 0)) / Math.max(1, long * (rtl ? (latin ? 0.61 : 0.5) : 0.54)))));
  const face = { ...font.bold, fontSize: size, letterSpacing: rtl ? 0 : -size * 0.04 };
  return (
    <>
      <View style={{ height: 48, marginTop: 24, flexDirection: right ? 'row-reverse' : 'row', alignItems: 'center' }}>
        {lead && (value || leadOn) ? (onLead ? <Press onPress={onLead} hitSlop={12} accessibilityLabel={leadLabel} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 10 }}><T weight="bold" maxFontSizeMultiplier={1} style={{ ...face, lineHeight: size * 1.25 }}>{lead.trim()}</T><Icon name="w-down" size={18} color={colors.muted} /></Press> : <T weight="bold" maxFontSizeMultiplier={1} style={{ ...face, lineHeight: size * 1.25 }}>{lead}</T>) : null}
        <TextInput ref={input} value={value} onChangeText={onChange} placeholder={hint} placeholderTextColor={FAINT(colors.dark)} selectionColor={colors.solid} cursorColor={colors.solid} maxFontSizeMultiplier={1} autoCorrect={false} {...rest}
          style={{ flex: 1, minWidth: 0, height: 48, padding: 0, color: colors.text, ...face, textAlign: right ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
        {end}
      </View>
      <Line />
      {note ? <T size={15} style={{ marginTop: 13, color: bad ? colors.danger : colors.muted, textAlign: rtl ? 'right' : 'left' }}>{note}</T> : null}
    </>
  );
}
export function Line() { const { colors } = useSettings(); return <View style={{ height: 2.5, borderRadius: 2, backgroundColor: colors.solid, marginTop: 11 }} />; }

export function OnButton({ onPress, busy, off, label }: { onPress: () => void; busy?: boolean; off?: boolean; label: string }) {
  const { colors } = useSettings();
  return <Press haptic onPress={onPress} disabled={busy || off} scaleTo={0.94} accessibilityLabel={label} style={{ width: 92, height: 56, borderRadius: 28, backgroundColor: colors.solid, opacity: off ? 0.35 : 1, alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color={colors.solidText} /> : <Icon name="w-next-b" flip size={24} color={colors.solidText} />}</Press>;
}
export function SmallPill({ icon, label, onPress, off }: { icon?: IconName; label: string; onPress: () => void; off?: boolean }) {
  const { colors, rtl } = useSettings();
  return <Press onPress={onPress} disabled={off} scaleTo={0.95} style={{ height: 48, borderRadius: 24, paddingHorizontal: 17, gap: 7, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', backgroundColor: colors.raised, opacity: off ? 0.5 : 1 }}>{icon ? <Icon name={icon} size={19} /> : null}<T weight="semi" size={15} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</T></Press>;
}
/** Under a new account's pages: what's agreed to (what was written stays while they're read). */
export function LegalLinks() {
  const { t, rtl } = useSettings(); const insets = useSafeAreaInsets();
  const one = (label: string, doc: 'terms' | 'privacy') => <Press onPress={() => router.push({ pathname: '/legal', params: { doc } })} hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }} accessibilityRole="link"><T muted size={13} style={{ textDecorationLine: 'underline' }}>{label}</T></Press>;
  return <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 20, rowGap: 6, paddingHorizontal: 22, paddingBottom: Platform.OS === 'web' ? insets.bottom + 18 : 12 }}>{one(t('termsOfService'), 'terms')}{one(t('privacyPolicy'), 'privacy')}</View>;
}
