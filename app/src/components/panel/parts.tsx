// What the control panel's pages are made of.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, PanResponder, TextInput, View, type TextInputProps } from 'react-native';
import { absolute } from '../../lib/api';
import { useSettings } from '../../lib/settings';
import { clear, ink } from '../../lib/themes';
import type { IconName } from '../icons';
import { LoadFailed } from '../LoadFailed';
import { Avatar, Icon, Press, T, VerifiedBadge } from '../ui';

export const EDGE = 20;
export type Who = { id?: number; name: string; avatar?: string; verified?: any };
export const useDir = () => (useSettings().rtl ? 'row-reverse' as const : 'row' as const);
export const n2 = (n: number) => Number(n || 0).toLocaleString('en-US');

/** A picture and two lines, with something at the far side. */
export function Row({ art, who, round, title, under, end, dot, onPress, onHold }: { art?: string; who?: Who; /** A picture in a circle. */ round?: boolean; title: string; under?: ReactNode; end?: ReactNode; /** How it is, when it isn't simply there. */ dot?: string; onPress?: () => void; onHold?: () => void }) {
  const { colors } = useSettings(); const dir = useDir();
  return (
    <Press onPress={onPress} onLongPress={onHold} disabled={!onPress} scaleTo={0.985} style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingVertical: 9 }}>
      {who ? <Avatar name={who.name} uri={absolute(who.avatar) || undefined} size={50} /> : <Image source={art ? { uri: absolute(art) } : undefined} style={{ width: 54, height: 54, borderRadius: round ? 27 : 9, backgroundColor: colors.raised }} contentFit="cover" />}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}><T weight="semi" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{title}</T>{who?.verified ? <VerifiedBadge tone={who.verified} size={14} /> : null}</View>
        {under || dot ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>{dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} /> : null}{typeof under === 'string' ? <T muted size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{under}</T> : under}</View> : null}
      </View>
      {end}
    </Press>
  );
}
export const AMBER = '#ffb020', GREEN = '#30d158';

/** A round-ended button. */
export function Pill({ label, icon, onPress, quiet, busy, flex, tall = 44 }: { label: string; icon?: IconName; onPress: () => void; quiet?: boolean; busy?: boolean; flex?: boolean; tall?: number }) {
  const { colors } = useSettings(); const dir = useDir(); const c = quiet ? colors.text : colors.solidText;
  return <Press haptic onPress={onPress} disabled={busy} scaleTo={0.96} accessibilityLabel={label} style={{ height: tall, borderRadius: tall / 2, paddingHorizontal: 18, flexDirection: dir, gap: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: quiet ? colors.inSheet : colors.solid, ...(flex ? { flex: 1 } : {}) }}>{busy ? <ActivityIndicator color={c} /> : <>{icon ? <Icon name={icon} size={19} color={c} /> : null}<T weight="semi" size={15.5} numberOfLines={1} style={{ color: c }}>{label}</T></>}</Press>;
}
export function Two({ children }: { children: ReactNode }) { return <View style={{ flexDirection: useDir(), gap: 9, marginTop: 14 }}>{children}</View>; }
export function Plate({ children }: { children: ReactNode }) { const { colors } = useSettings(); return <View style={{ backgroundColor: colors.raised, borderRadius: 22, padding: 16 }}>{children}</View>; }
export function Head({ children, end }: { children: string; end?: ReactNode }) { return <View style={{ flexDirection: useDir(), alignItems: 'center', justifyContent: 'space-between', marginTop: 26, marginBottom: 8 }}><T weight="bold" size={20}>{children}</T>{end}</View>; }
/** Nothing there: still coming, couldn't be read (`again` reads it), or really empty. */
export function None({ word, load, again }: { word?: string; load?: boolean; again?: (() => unknown) | false }) { const { colors, t } = useSettings(); if (again) return <LoadFailed again={again} />; return <View style={{ alignItems: 'center', paddingVertical: 60 }}>{load ? <ActivityIndicator color={colors.muted} /> : <T muted weight="medium" size={16}>{word || t('pnNothing')}</T>}</View>; }

/** A box to write in, with its name over it. */
export function Field({ label, tall, ...rest }: { label: string; tall?: boolean } & TextInputProps) {
  const { colors, font, rtl } = useSettings();
  return <View style={{ gap: 7, marginBottom: 14 }}><T muted size={14}>{label}</T><TextInput placeholderTextColor={colors.muted} {...rest} accessibilityLabel={label} multiline={tall} style={{ ...font.medium, fontSize: 16, color: colors.text, textAlign: rtl ? 'right' : 'left', backgroundColor: colors.card, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, minHeight: tall ? 150 : 50, ...(tall ? { maxHeight: 300, textAlignVertical: 'top' as const } : {}) }} /></View>;
}
export async function pickPicture(quality = 0.9) {
  const got = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality }); const a = got.canceled ? null : got.assets?.[0]; if (!a) return null;
  const kind = a.mimeType === 'image/png' ? 'png' : a.mimeType === 'image/gif' || /\.gif$/i.test(a.fileName || a.uri) ? 'gif' : 'jpg';
  return { uri: a.uri, name: 'picture.' + kind, type: kind === 'jpg' ? 'image/jpeg' : 'image/' + kind, ratio: (a.width || 1) / (a.height || 1) };
}

// ---- The line. No drawing library: short straight pieces along a smooth curve, over thin columns that fade out below it. ----
const H = 170, TOP = 18, STEP = 3;
function curve(points: number[], width: number) {
  const most = Math.max(1, ...points); const last = Math.max(1, points.length - 1); const y = (v: number) => TOP + (1 - v / most) * (H - TOP - 26);
  const out: { x: number; y: number }[] = []; for (let x = 0; x <= width; x += STEP) { const at = (x / width) * last; const i = Math.min(last, Math.floor(at)); const k = at - i; const s = k * k * (3 - 2 * k); out.push({ x, y: y((points[i] || 0) * (1 - s) + (points[Math.min(last, i + 1)] || 0) * s) }); }
  return out;
}
const Drawn = memo(function Drawn({ line, color, page }: { line: { x: number; y: number }[]; color: string; page: string }) {
  return (
    <>
      {line.map((p) => <View key={'c' + p.x} style={{ position: 'absolute', left: p.x, top: p.y, width: STEP, bottom: 0, backgroundColor: clear(color, 0.22) }} />)}
      <LinearGradient pointerEvents="none" colors={[clear(page, 0), page]} style={{ position: 'absolute', left: 0, right: 0, top: TOP, bottom: 0 }} />
      {line.slice(1).map((p, i) => { const a = line[i]; const dx = p.x - a.x; const dy = p.y - a.y; const long = Math.hypot(dx, dy) + 1.4; return <View key={'l' + p.x} style={{ position: 'absolute', left: (a.x + p.x) / 2 - long / 2, top: (a.y + p.y) / 2 - 1.3, width: long, height: 2.6, borderRadius: 1.3, backgroundColor: color, transform: [{ rotate: Math.atan2(dy, dx) + 'rad' }] }} />; })}
    </>
  );
});
/** The days as one line from edge to edge. A finger along it reads any day. */
export function Line({ points, onRead }: { points: { day: string; n: number }[]; onRead: (i: number | null) => void }) {
  const { colors } = useSettings(); const [w, setW] = useState(0); const [at, setAt] = useState<number | null>(null);
  const key = points.map((p) => p.n).join(); const line = useMemo(() => (w ? curve(points.map((p) => p.n), w) : []), [key, w]); // eslint-disable-line react-hooks/exhaustive-deps
  const pan = useMemo(() => { const read = (x: number) => { const i = Math.max(0, Math.min(points.length - 1, Math.round((x / (w || 1)) * (points.length - 1)))); setAt(i); onRead(i); }; const end = () => { setAt(null); onRead(null); };
    return PanResponder.create({ onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy), onPanResponderGrant: (e) => read(e.nativeEvent.locationX), onPanResponderMove: (e) => read(e.nativeEvent.locationX), onPanResponderRelease: end, onPanResponderTerminate: end }); }, [w, points.length, onRead]);
  const x = at === null ? 0 : (at / Math.max(1, points.length - 1)) * w; const spot = at === null ? null : line[Math.min(line.length - 1, Math.round(x / STEP))];
  return (
    <View {...pan.panHandlers} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={{ height: H, overflow: 'hidden', direction: 'ltr' } as any}>
      <View pointerEvents="none" style={{ flex: 1 }}>
        <Drawn line={line} color={colors.text} page={colors.bg} />
        {spot ? <><View style={{ position: 'absolute', left: x - 0.5, top: 0, bottom: 0, width: 1, backgroundColor: colors.faint }} /><View style={{ position: 'absolute', left: x - 6, top: spot.y - 6, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.text, borderWidth: 3, borderColor: colors.bg }} /></> : null}
      </View>
    </View>
  );
}
/** "+18%" against the same length before it. */
export function Against({ now, was }: { now: number; was: number }) {
  const { colors } = useSettings(); if (!was) return null; const p = Math.round(((now - was) / was) * 100);
  return <T weight="semi" size={17} style={{ color: p > 0 ? ink(colors, GREEN) : colors.muted, writingDirection: 'ltr' }}>{p > 0 ? '+' : ''}{p}%</T>;
}

/** Several picked at once: a bar of what can be done to them. */
export function PickBar({ n, bottom, busy, onClear, acts }: { n: number; bottom: number; busy: boolean; onClear: () => void; acts: { icon: IconName; label: string; go: () => void; red?: boolean }[] }) {
  const { t, colors } = useSettings(); const dir = useDir();
  const one = (icon: IconName, label: string, go: () => void, red?: boolean) => <Press key={label} haptic disabled={busy} onPress={go} scaleTo={0.88} accessibilityLabel={label} style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={24} color={red ? colors.red : colors.text} /></Press>;
  return (
    <View style={{ position: 'absolute', left: EDGE, right: EDGE, bottom, height: 58, borderRadius: 29, paddingHorizontal: 8, flexDirection: dir, alignItems: 'center', backgroundColor: colors.raised, borderWidth: 0.5, borderColor: colors.line }}>
      {one('w-close', t('cancel'), onClear)}<T weight="semi" size={15.5} numberOfLines={1} style={{ flex: 1 }}>{t('nPicked', { n })}</T>
      {acts.map((a) => one(a.icon, a.label, a.go, a.red))}
    </View>
  );
}
