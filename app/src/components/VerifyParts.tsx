// What the pages of asking to be verified are made of: the top, the big title, the cards and their rows, the seal.
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WordKey } from '../lib/i18n';
import { useSettings } from '../lib/settings';
import type { Site } from '../lib/verifyLinks';
import type { IconName } from './icons';
import { Icon, Press, T, VerifiedBadge } from './ui';

export const VERIFY = '/api/app/verify';
export type Asked = { status: 'open' | 'yes' | 'no'; sentAt: string; decidedAt: string | null; links: Partial<Record<Site, string>>; idKind: string; ageOk: boolean; reason?: string; words?: string; fix?: ('id' | 'links')[]; againAt?: string | null; remind?: boolean };
export type Mark = { kind: 'person' | 'artist' | 'official' | 'company'; at: string | null; /** Any moment of its month, when the day isn't known. */ month?: string; accounts: Site[] };
export type Verify = { can: boolean; marked?: boolean; /** What stands behind their mark. */ mark?: Mark; /** They may ask though they're verified (the owner, trying it). */ again?: boolean; email?: string; phoneOn?: boolean; phone?: string; asked?: Asked | null };

export const SITE_LOOK: Record<Site, { icon: IconName; name: WordKey; hint: WordKey }> = {
  youtube: { icon: 'w-youtube', name: 'siteYoutube', hint: 'youtubeLink' }, tiktok: { icon: 'w-note', name: 'siteTiktok', hint: 'tiktokLink' },
  instagram: { icon: 'w-instagram', name: 'siteInstagram', hint: 'instagramLink' }, spotify: { icon: 'w-wave', name: 'siteSpotify', hint: 'spotifyLink' },
};
export const WRONG = '#ff5a52';
/** The colours of these pages: the approved ones on plain dark, the theme's own otherwise. */
export function useLook() {
  const { colors } = useSettings(); const plain = colors.dark && !colors.theme;
  return { card: plain ? '#1a1b1e' : colors.surface, line: plain ? '#2a2b2f' : colors.line, soft: plain ? '#9b9ea6' : colors.muted, dim: plain ? '#6b6e76' : colors.faint, ring: plain ? '#55585f' : colors.faint, later: plain ? '#44464c' : colors.off, off: colors.dark ? '#4a4c53' : '#c4c7ce' };
}

export function Head({ title, onBack, close, light }: { title?: string; onBack: () => void; close?: boolean; light?: boolean }) {
  const { t, rtl } = useSettings(); const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: Math.max(insets.top - 1, 12), zIndex: 2 }}>
      <View style={{ height: 44, paddingHorizontal: 18, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
        {title ? <T weight="semi" size={17} accessibilityRole="header" style={{ position: 'absolute', left: 58, right: 58, textAlign: 'center' }}>{title}</T> : null}
        <Press onPress={onBack} hitSlop={14} scaleTo={0.88} accessibilityLabel={t(close ? 'closeWord' : 'back')}><Icon name={close ? 'w-close' : 'w-back'} flip={!close} size={26} color={light ? '#fff' : undefined} /></Press>
      </View>
    </View>
  );
}
export function Big({ title, more, style }: { title: string; more?: string; style?: any }) {
  const { soft } = useLook();
  return <View style={[{ alignItems: 'center', paddingHorizontal: 20 }, style]}><T weight="bold" size={28} accessibilityRole="header" style={{ lineHeight: 34, textAlign: 'center' }}>{title}</T>{more ? <T size={16} style={{ lineHeight: 22, marginTop: 8, color: soft, textAlign: 'center' }}>{more}</T> : null}</View>;
}
/** The white button at the bottom, and the words under it. */
export function Foot({ label, onPress, off, busy, second, onSecond }: { label: string; onPress: () => void; off?: boolean; busy?: boolean; second?: string; onSecond?: () => void }) {
  const { colors } = useSettings(); const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: second ? Math.max(insets.bottom - 10, 14) : Math.max(insets.bottom - 2, 18) }}>
      <Press haptic onPress={onPress} disabled={off || busy} scaleTo={0.98} accessibilityLabel={label} style={{ height: 52, borderRadius: 16, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.35 : 1 }}>{busy ? <ActivityIndicator color={colors.solidText} /> : <T weight="semi" size={17} style={{ color: colors.solidText }}>{label}</T>}</Press>
      {second ? <Press onPress={onSecond} disabled={busy} hitSlop={10} scaleTo={0.96} style={{ marginTop: 16, alignSelf: 'center' }}><T weight="semi" size={16}>{second}</T></Press> : null}
    </View>
  );
}
export function Cards({ title, children, dark, style }: { title?: string; children: ReactNode; /** On a sheet. */ dark?: boolean; style?: any }) {
  const { colors, rtl } = useSettings(); const look = useLook(); const rows = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  return (
    <View style={[{ marginHorizontal: 20 }, style]}>
      {title ? <T weight="semi" size={14} style={{ color: look.soft, marginHorizontal: 6, marginBottom: 8, textAlign: rtl ? 'right' : 'left' }}>{title}</T> : null}
      <View style={{ borderRadius: 20, overflow: 'hidden', backgroundColor: dark ? (!colors.dark ? colors.raised : colors.theme ? 'rgba(0,0,0,0.35)' : '#000') : look.card }}>{rows.map((r, i) => <View key={i}>{i ? <View style={{ height: 0.7, backgroundColor: look.line, [rtl ? 'marginRight' : 'marginLeft']: 62 }} /> : null}{r}</View>)}</View>
    </View>
  );
}
export function Line({ icon, title, more, tall = 58, end, onPress, go, label, choice }: { icon: IconName; title: string; more?: string; tall?: number; end?: ReactNode; onPress?: () => void; /** An arrow. */ go?: boolean; label?: string; /** One of several to pick from. */ choice?: boolean }) {
  const { rtl } = useSettings(); const look = useLook(); const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  return (
    <Press onPress={onPress} disabled={!onPress} scaleTo={onPress ? 0.985 : 1} accessibilityRole={choice === undefined ? (onPress ? 'button' : 'text') : 'radio'} accessibilityState={choice === undefined ? undefined : { checked: choice }} accessibilityLabel={label || [title, more].filter(Boolean).join(', ')} style={{ minHeight: tall, paddingVertical: 8, paddingHorizontal: 16, gap: 16, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
      <View style={{ width: 30, alignItems: 'center' }}><Icon name={icon} size={25} /></View>
      <View style={{ flex: 1, minWidth: 0 }}><T weight="semi" size={16.5} style={side}>{title}</T>{more ? <T size={14} style={{ marginTop: 2, color: look.soft, ...side }}>{more}</T> : null}</View>
      {end}{go ? <Icon name="w-next" flip size={18} color={look.dim} /> : null}
    </Press>
  );
}
export const Tick = () => <Icon name="w-check" size={21} />;
export const Cross = () => <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: WRONG, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-close" size={15} color="#fff" /></View>;

/** The seal, as big as asked: blue, or grey where it wasn't given. */
export function BigSeal({ size, grey }: { size: number; grey?: boolean }) {
  const { colors } = useSettings(); const look = useLook(); const leaf = size * 0.76;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {[0, 30, 60].map((turn) => <View key={turn} style={{ position: 'absolute', width: leaf, height: leaf, borderRadius: leaf * 0.14, backgroundColor: grey ? look.off : '#3d97f5', transform: [{ rotate: turn + 'deg' }] }} />)}
      <Icon name="checkmark-sharp" size={Math.round(size * 0.6)} color={grey && colors.dark ? '#000' : '#fff'} />
    </View>
  );
}
/** Their picture, with a seal on its corner. */
export function SealedFace({ uri, name, size, seal, grey, tone, owner }: { uri?: string; name: string; size: number; seal?: number; grey?: boolean; /** Their own mark's colour, instead of the blue. */ tone?: unknown; owner?: boolean }) {
  const { colors } = useSettings();
  return (
    <View style={{ alignSelf: 'center', width: size, height: size }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>{uri ? <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" cachePolicy="memory-disk" /> : <T weight="bold" size={size * 0.42} style={{ color: colors.accentText }}>{(name || '?').slice(0, 1).toUpperCase()}</T>}</View>
      {seal ? <View style={{ position: 'absolute', right: -5, bottom: -3, padding: 4, borderRadius: seal, backgroundColor: colors.bg }}>{tone ? <VerifiedBadge size={Math.round(seal / 0.92)} tone={tone} owner={owner} /> : <BigSeal size={seal} grey={grey} />}</View> : null}
    </View>
  );
}
