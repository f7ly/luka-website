// The pieces the music's pages are made of: their names, their rows, their squares and circles.
import { router } from 'expo-router';
import { memo, type ReactNode } from 'react';
import { Platform, TextInput, useWindowDimensions, View } from 'react-native';
import { useCatalog, type Track } from '../lib/catalog';
import type { Mix } from '../lib/forYou';
import { shapeOf, useCoverSize } from '../lib/coverSize';
import { goBack } from '../lib/goBack';
import { playFrom, warmTrack } from '../lib/player';
import { useSettings } from '../lib/settings';
import { shortName } from './MixCard';
import { Avatar, Cover, Icon, Press, RowCover, T, tight, useRow, WholeCover } from './ui';
import { RowScroll } from './WaveSheets';

export const SIDE = 20;
const ARABIC = /[\u0600-\u06ff]/;

/** A page's name, or a song's, as big as it fits: long ones get smaller and take more lines, never cut. */
export function Big({ children, room, most = 44, tall = 999, center }: { children: string; center?: boolean; /** How high all its lines may be. */ tall?: number; /** How wide it may be; left out: the page. */ room?: number; most?: number }) {
  const { width } = useWindowDimensions(); const { bigger } = useSettings(); const wide = (room ?? width - SIDE * 2) / bigger; const arabic = ARABIC.test(children);
  const each = arabic ? 0.52 : 0.57; const longest = Math.max(...children.split(/\s+/).map((w) => w.length));
  const lines = (n: number) => Math.ceil((children.length * each * n) / wide); const high = arabic ? 1.42 : 1.05;
  const fits = (n: number, many: number) => n <= most && longest * each * n <= wide && lines(n) <= many && lines(n) * n * high <= tall;
  const size = [46, 44, 42, 40, 36, 32].find((n) => fits(n, 2)) ?? [32, 28, 24].find((n) => fits(n, 3)) ?? 24;
  return <T weight="bold" size={size} style={{ lineHeight: Math.round(size * high), letterSpacing: tight(children, size * -0.055), ...(center ? { textAlign: 'center' as const } : {}) }}>{children}</T>;
}

/** The top of a page you came into: the way back, then its name. */
export function BackTop({ title, end, children }: { title?: string; end?: ReactNode; children?: ReactNode }) {
  const row = useRow();
  return (
    <View style={{ paddingHorizontal: SIDE, paddingBottom: 10 }}>
      <View style={[row, { height: 38, alignItems: 'center', justifyContent: 'space-between' }]}><BackArrow />{end}</View>
      {title ? <View style={{ marginTop: 16 }}><Big>{title}</Big></View> : null}
      {children}
    </View>
  );
}
export function BackArrow() {
  const { t } = useSettings();
  return <Press onPress={goBack} hitSlop={12} scaleTo={0.85} accessibilityLabel={t('back')} style={{ marginHorizontal: -6 }}><Icon name="chevron-back" flip size={28} /></Press>;
}
/** The page's name in the small bar. */
export const SmallTitle = ({ children }: { children: string }) => <T weight="bold" size={18} numberOfLines={1} style={{ textAlign: 'center', letterSpacing: tight(children, -0.54) }}>{children}</T>;

/** The parts of a page side by side: the one in use is whole with a dot under it. They slide when they don't fit. */
export function Tabs<K extends string>({ items, on, onPick, style }: { items: [K, string][]; on: NoInfer<K>; onPick: (key: NoInfer<K>) => void; style?: object }) {
  const row = useRow();
  return (
    <RowScroll keyboardShouldPersistTaps="handled" style={style} contentContainerStyle={[row, { gap: 22, paddingHorizontal: SIDE, flexGrow: 1 }]}>
      {items.map(([key, name]) => (
        <Press key={key} onPress={() => onPick(key)} hitSlop={8} accessibilityRole="tab" accessibilityState={{ selected: on === key }} style={{ alignItems: 'center', height: 32, opacity: on === key ? 1 : 0.55 }}>
          <T weight="semi" size={17} style={{ letterSpacing: tight(name, -0.34) }}>{name}</T>
          {on === key ? <Dot /> : null}
        </Press>
      ))}
    </RowScroll>
  );
}
function Dot() { const { colors } = useSettings(); return <View style={{ position: 'absolute', bottom: 0, width: 5, height: 5, borderRadius: 3, backgroundColor: colors.text }} />; }

/** A place in a list: its picture (or a square with an icon), its name, what is in it, and its menu. */
export function PlaceRow({ art, title, under, onPress, onMore, end }: { art: ReactNode; title: string; under?: ReactNode; onPress: () => void; onMore?: () => void; end?: ReactNode }) {
  const row = useRow(); const { t } = useSettings();
  return (
    <Press onPress={onPress} onLongPress={onMore} scaleTo={0.98} style={[row, { gap: 15, alignItems: 'center', paddingHorizontal: SIDE, paddingVertical: 7 }]}>
      {art}<Names title={title} under={under} size={17} />{end}
      {onMore ? <Press onPress={onMore} hitSlop={12} accessibilityLabel={t('more')}><Icon name="w-t-dots" size={23} /></Press> : null}
    </Press>
  );
}
/** A square with an icon in place of a picture; `full`: in the page's opposite colour. */
export function IconTile({ icon, full, size = 64, radius = 16 }: { icon: string; full?: boolean; size?: number; radius?: number }) {
  const { colors } = useSettings();
  return <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: full ? colors.solid : colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon as any} size={Math.round(size * 0.46)} color={full ? colors.solidText : colors.text} /></View>;
}
export function FaceTile({ name, uri, size = 64 }: { name: string; uri?: string; size?: number }) { return <Avatar name={name} uri={uri} size={size} />; }

/** A search box to type in. */
export function Field({ value, onChange, placeholder, style }: { value: string; onChange: (words: string) => void; placeholder: string; style?: object }) {
  const { colors, font, rtl, t } = useSettings();
  return (
    <FieldBox style={style}>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.muted} selectionColor={colors.text} autoCorrect={false} returnKeyType="search"
        style={{ flex: 1, minWidth: 0, height: 50, ...font.medium, fontSize: 16, color: colors.text, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
      {value ? <Press onPress={() => onChange('')} hitSlop={10} accessibilityLabel={t('clear')}><Icon name="close-circle" size={19} color={colors.muted} /></Press> : null}
    </FieldBox>
  );
}
/** The search box. */
export function FieldBox({ children, onPress, style }: { children: ReactNode; onPress?: () => void; style?: object }) {
  const row = useRow(); const { colors, t } = useSettings();
  const all = [row, { height: 50, borderRadius: 25, paddingHorizontal: 17, gap: 11, alignItems: 'center' as const, backgroundColor: colors.raised }, style];
  const inside = <><Icon name="search-outline" size={22} color={colors.muted} />{children}</>;
  return onPress ? <Press onPress={onPress} scaleTo={0.98} accessibilityLabel={t('search')} style={all}>{inside}</Press> : <View style={all}>{inside}</View>;
}

/** What a part of the page is called; with more to see, the arrow. */
export function PartTitle({ title, onAll }: { title: string; onAll?: () => void }) {
  const row = useRow(); const { rtl } = useSettings();
  const line = <><T weight="bold" size={22} style={{ flexShrink: 1, letterSpacing: tight(title, -0.77) }}>{title}</T>{onAll ? <Icon name="chevron-forward" flip size={20} /> : null}</>;
  const style = [row, { justifyContent: 'space-between' as const, alignItems: 'center' as const, gap: 12, [rtl ? 'paddingRight' : 'paddingLeft']: SIDE, [rtl ? 'paddingLeft' : 'paddingRight']: 18 }];
  return onAll ? <Press onPress={onAll} scaleTo={0.98} style={style}>{line}</Press> : <View style={style}>{line}</View>;
}

/** A name in a list, and the quiet line under it. */
export function Names({ title, under, size = 16.5 }: { title: string; under?: ReactNode; size?: number }) {
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <T weight="semi" size={size} numberOfLines={1} style={{ letterSpacing: tight(title, size * -0.025) }}>{title}</T>
      {typeof under === 'string' ? <T muted size={14} numberOfLines={1}>{under}</T> : under}
    </View>
  );
}

/** One song: its number if it has one, its picture, its names, and its menu. */
export const SongRow = memo(function SongRow({ track, list, number, onMenu }: { track: Track; list: Track[]; number?: number; onMenu: (track: Track) => void }) {
  const row = useRow(); const { t } = useSettings(); const { artistOf } = useCatalog();
  return (
    <Press onPressIn={() => warmTrack(track)} onPress={() => playFrom(list, track.id)} onLongPress={() => onMenu(track)} scaleTo={0.98} style={[row, { gap: 14, alignItems: 'center', paddingHorizontal: SIDE, paddingVertical: 6 }]}>
      {number ? <T weight="bold" size={40} style={{ width: 34, lineHeight: 48, letterSpacing: -2.8 }}>{number}</T> : null}
      <RowCover track={track} />
      <Names title={track.title} under={artistOf(track).name} />
      <Press onPress={() => onMenu(track)} hitSlop={12} accessibilityLabel={t('more')}><Icon name="w-t-dots" size={23} /></Press>
    </Press>
  );
});

/** Someone in a circle, their name under it. */
export function Round({ name, uri, size = 88, onPress, mark }: { name: string; uri?: string; size?: number; onPress: () => void; mark?: ReactNode }) {
  const row = useRow(); const short = shortName(name);
  return (
    <Press onPress={onPress} scaleTo={0.95} accessibilityLabel={name} style={{ width: size, alignItems: 'center' }}>
      <Cover square uri={uri} ratio={1} size={size} radius={size / 2} />
      <View style={[row, { marginTop: 6, gap: 4, alignItems: 'center', justifyContent: 'center', maxWidth: size }]}>
        <T weight="semi" size={13.5} numberOfLines={1} style={{ textAlign: 'center', flexShrink: 1, letterSpacing: tight(short, -0.27) }}>{short}</T>{mark}
      </View>
    </Press>
  );
}

/** A mix, as big as a wide song's card: four wide covers out of it, whole; without four, one, in its own shape. `size`: how wide, in a grid. */
export function MixTile({ mix, size }: { mix: Mix; size?: number }) {
  const { t, colors } = useSettings(); const catalog = useCatalog();
  const wide = size || 267; const high = Math.round((wide * 150) / 267);
  const who = catalog.artists.find((a) => a.id === mix.artist_id);
  const songs = mix.tracks.map((id) => catalog.byId(id)).filter((x): x is Track => Boolean(x?.cover)); const seen = new Set<string>();
  const four = songs.filter((x) => { const s = shapeOf(x); if (s < 1.6 || s > 1.95 || seen.has(x.cover)) return false; seen.add(x.cover); return true; }).slice(0, 4);
  const one = four[0] || songs[0] || { cover: who?.avatar || who?.cover, coverRatio: 1 }; const alone = useCoverSize(one, { width: wide, height: high });
  if (!who) return null;
  const name = t('mixTitle', { name: shortName(who.name) }); const all = four.length === 4; const half = { width: (wide - 2) / 2, height: (high - 2) / 2 };
  return (
    <Press onPress={() => router.push({ pathname: '/radio', params: { mix: String(mix.artist_id) } })} scaleTo={0.96} style={{ width: size || all ? wide : Math.max(110, alone.width) }}>
      {all ? (
        <View style={{ width: wide, height: high, borderRadius: 22, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap', gap: 2, backgroundColor: colors.bg }}>
          {four.map((x) => <Cover square key={x.id} uri={x.cover} ratio={x.coverRatio} width={half.width} size={half.height} radius={0} />)}
        </View>
      ) : <View style={{ height: high, alignItems: 'center' }}><WholeCover track={one} room={{ width: wide, height: high }} radius={22} /></View>}
      <T weight="semi" size={16} numberOfLines={2} style={{ marginTop: 10, letterSpacing: tight(name, -0.4) }}>{name}</T>
    </Press>
  );
}
