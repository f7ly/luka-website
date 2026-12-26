// The pieces the music's pages are made of: their names, their rows, their squares and circles.
import { router } from 'expo-router';
import { memo, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useCatalog, type Artist, type Track } from '../lib/catalog';
import type { Mix } from '../lib/forYou';
import { goBack } from '../lib/goBack';
import { playFrom, warmTrack } from '../lib/player';
import { useSettings } from '../lib/settings';
import { shortName } from './MixCard';
import { Cover, Icon, Press, T, tight, useRow } from './ui';

export const SIDE = 20;
const ARABIC = /[\u0600-\u06ff]/;

/** A page's name, or a song's, as big as it fits: long ones get smaller and take more lines, never cut. */
export function Big({ children, room, most = 44 }: { children: string; /** How wide it may be; left out: the page. */ room?: number; most?: number }) {
  const { width } = useWindowDimensions(); const { bigger } = useSettings(); const wide = (room ?? width - SIDE * 2) / bigger; const arabic = ARABIC.test(children);
  const each = arabic ? 0.52 : 0.57; const longest = Math.max(...children.split(/\s+/).map((w) => w.length));
  const fits = (n: number, lines: number) => n <= most && longest * each * n <= wide && Math.ceil((children.length * each * n) / wide) <= lines;
  const size = [44, 40, 36, 32].find((n) => fits(n, 2)) ?? [32, 28, 24].find((n) => fits(n, 3)) ?? 24;
  return <T weight="bold" size={size} style={{ lineHeight: Math.round(size * (arabic ? 1.42 : 1.05)), letterSpacing: tight(children, size * -0.055) }}>{children}</T>;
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
  const row = useRow(); const { t } = useSettings(); const { artistOf } = useCatalog(); const size = number ? 56 : 60;
  return (
    <Press onPressIn={() => warmTrack(track)} onPress={() => playFrom(list, track.id)} onLongPress={() => onMenu(track)} scaleTo={0.98} style={[row, { gap: 14, alignItems: 'center', paddingHorizontal: SIDE, paddingVertical: 6 }]}>
      {number ? <T weight="bold" size={40} style={{ width: 34, lineHeight: 48, letterSpacing: -2.8 }}>{number}</T> : null}
      <Cover square uri={track.cover} ratio={track.coverRatio} size={size} radius={14} />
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

/** A mix: four pictures out of it. */
export function MixTile({ mix, size = 170 }: { mix: Mix; size?: number }) {
  const { t, colors } = useSettings(); const catalog = useCatalog();
  const who = catalog.artists.find((a) => a.id === mix.artist_id); if (!who) return null;
  const songs = mix.tracks.map((id) => catalog.byId(id)).filter((x): x is Track => Boolean(x?.cover));
  const faces = [mix.artist_id, ...mix.close].map((id) => catalog.artists.find((a) => a.id === id)).filter((a): a is Artist => Boolean(a && (a.avatar || a.cover)));
  // A song's cover, then a face, and so on; no picture twice.
  const all: { uri: string; ratio?: number | null }[] = []; const add = (uri?: string, ratio?: number | null) => { if (uri && !all.some((x) => x.uri === uri)) all.push({ uri, ratio }); };
  for (let i = 0; i < Math.max(songs.length, faces.length) && all.length < 4; i += 1) { add(songs[i]?.cover, songs[i]?.coverRatio); add(faces[i]?.avatar || faces[i]?.cover, 1); }
  const four = all.length >= 4; const name = t('mixTitle', { name: shortName(who.name) }); const half = (size - 2) / 2;
  return (
    <Press onPress={() => router.push({ pathname: '/radio', params: { mix: String(mix.artist_id) } })} scaleTo={0.96} style={{ width: size }}>
      <View style={{ width: size, height: size, borderRadius: 22, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap', gap: 2, backgroundColor: colors.bg }}>
        {(four ? all.slice(0, 4) : all.slice(0, 1)).map((x) => <Cover square key={x.uri} uri={x.uri} ratio={x.ratio} size={four ? half : size} radius={0} />)}
      </View>
      <T weight="semi" size={16} numberOfLines={2} style={{ marginTop: 10, letterSpacing: tight(name, -0.4) }}>{name}</T>
    </Press>
  );
}
