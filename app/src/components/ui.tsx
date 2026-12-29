// Shared building blocks with the website's look: glass panels, springy buttons, covers, text.
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSquare, placeOf, sawPicture, useCoverSize } from '../lib/coverSize';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from '../lib/haptics';
import { Image } from 'expo-image';
import { isValidElement, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { usePagePull } from '../lib/pageScroll';
import { lift, useOverPicture } from '../lib/onPicture';
import { useLogo, useMain, type Tied, type Whose } from '../lib/affiliates';
import { useSettings } from '../lib/settings';
import { pressSpring, type Weight } from '../lib/theme';
import { clear } from '../lib/themes';

export const ARABIC = /[\u0600-\u06ff]/;
/** Letters stand a little closer together: names and titles more, small words less (never Arabic ones: their letters are joined). */
const closer = (size: number, words: ReactNode) => { const by = size >= 22 ? -0.022 : size >= 16 ? -0.02 : -0.012; return !(Array.isArray(words) ? words : [words]).some((w) => typeof w === 'string' && ARABIC.test(w)) ? { letterSpacing: size * by } : null; };
/** The same for a very large name, by as much as it asks; nothing for Arabic. */
export const tight = (words: string, by: number) => (ARABIC.test(words) ? undefined : by);
import { Icon, type IconName } from './icons';
import { absolute as absoluteUrl } from '../lib/api';


/** Text in the right font for the language, aligned to the start of the reading direction. */
export function T({ weight = 'regular', muted, faint, size = 15, style, ...props }: TextProps & { weight?: Weight; muted?: boolean; faint?: boolean; size?: number }) {
  const { colors, font, rtl, bigger } = useSettings();
  // Larger text (Settings): what a screen sized itself grows too, with its lines.
  const given = style ? StyleSheet.flatten(style as StyleProp<TextStyle>) : null; const own = bigger === 1 ? null : given;
  const over = useOverPicture(); const up = over ? lift(true, given?.color) : null;
  const grown = own && (own.fontSize || own.lineHeight) ? { ...(own.fontSize ? { fontSize: own.fontSize * bigger } : {}), ...(own.lineHeight ? { lineHeight: own.lineHeight * bigger } : {}) } : null;
  return (
    <Text
      maxFontSizeMultiplier={1.5}
      {...props}
      style={[{
        ...(given?.fontFamily ? null : font[weight]), ...closer((Number(given?.fontSize) || size) * bigger, props.children),
        fontSize: size * bigger,
        color: muted ? colors.muted : faint ? colors.faint : colors.text,
        textAlign: rtl ? 'right' : 'left',
        writingDirection: 'auto',
        // Browsers give the Arabic font almost two lines of height for one: the same as English, so both sit alike.
        ...(Platform.OS === 'web' ? { lineHeight: Math.round(size * bigger * (rtl ? 1.5 : 1.32)) } : {}),
      }, up, style as StyleProp<TextStyle>, grown]}
    />
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A button that dips when pressed and springs back, like the website's glass buttons. */
// VoiceOver: a button that shows only an icon is read by what the icon does ("Close", "Share"...),
// not as a bare "button". Buttons with their own label keep it.
const ICON_WORDS: Record<string, string> = {
  close: 'closeWord', 'close-circle': 'closeWord', 'chevron-back': 'back', 'arrow-back': 'back', play: 'play', 'play-circle': 'play', pause: 'pause', 'pause-circle': 'pause',
  'ellipsis-horizontal': 'more', 'ellipsis-vertical': 'more', share: 'share', 'share-social': 'share', heart: 'like', search: 'search', add: 'add', 'add-circle': 'add',
  shuffle: 'shuffle', repeat: 'repeat', trash: 'delete', 'play-skip-forward': 'next', 'play-skip-back': 'previous', settings: 'settings', send: 'send', 'arrow-up-circle': 'send',
  download: 'download', 'arrow-down-circle': 'download', pencil: 'edit', create: 'edit', chatbubble: 'comments', 'chatbubble-ellipses': 'comments', bookmark: 'save',
  'volume-mute': 'unmuteWord', 'volume-high': 'muteWord', mic: 'recordVoice', camera: 'cameraWord', image: 'photoWord', images: 'photoWord', 'notifications': 'notificationsWord',
};
function iconLabel(children: ReactNode, t: (key: any) => string): string | undefined {
  if (!isValidElement(children)) return undefined;
  const name = String((children.props as any)?.name || '');
  if (!name || (children.props as any)?.children) return undefined;
  const key = ICON_WORDS[name.replace(/-(outline|sharp)$/, '')];
  return key ? t(key) : undefined;
}

export function Press({ children, style, scaleTo = 0.94, haptic, song, words, ...props }: PressableProps & { /** Only writing: it dims, and stays the size it is, so its letters stay sharp. */ words?: boolean; /** A song's button: down and back in one go, no bounce, all by the same amount. */ song?: boolean; children: ReactNode; style?: StyleProp<ViewStyle>; scaleTo?: number; haptic?: boolean | 'strong' }) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => (words ? { opacity: scale.value } : { transform: [{ scale: scale.value }] }) as any);
  const { t } = useSettings();
  const label = props.accessibilityLabel ?? iconLabel(children, t);
  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...props}
      accessibilityLabel={label}
      style={[style, animated]}
      onPressIn={(event) => {
        scale.value = words ? withTiming(0.55, { duration: 80 }) : song ? withTiming(0.94, { duration: 80 }) : withSpring(scaleTo, pressSpring);
        // A light tap felt in the hand, like the iPhone's own apps.
        if (haptic && Platform.OS !== 'web') Haptics.impactAsync(haptic === 'strong' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        props.onPressIn?.(event);
      }}
      onPressOut={(event) => { scale.value = song || words ? withTiming(1, { duration: 140 }) : withSpring(1, pressSpring); props.onPressOut?.(event); }}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Frosted glass with a thin bright rim. */
/** Apple's own Liquid Glass (iOS 26 and later); older iPhones get the blurred glass. */
export const liquid = Platform.OS === 'ios' && (() => { try { return isLiquidGlassAvailable(); } catch { return false; } })();

export function Glass({ children, style, radius = 22, intensity = 40, tint, interactive, scheme, light }: { /** Barely there: what's behind stays clear. */ light?: boolean; children?: ReactNode; style?: StyleProp<ViewStyle>; radius?: number; intensity?: number; tint?: string; interactive?: boolean; /** Dark or light whatever the app's look (e.g. over a story: dark). */ scheme?: 'dark' | 'light' }) {
  const settings = useSettings();
  const colors = scheme ? { ...settings.colors, dark: scheme === 'dark', glass: scheme === 'dark' ? 'rgba(30,30,34,0.35)' : 'rgba(255,255,255,0.35)', glassEdge: scheme === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)' } : settings.colors;
  // On a page of the app's the glass takes a little of the theme.
  const hue = tint ?? (!scheme && colors.theme ? clear(colors.raised, 0.55) : undefined);
  if (liquid) {
    return (
      <GlassView glassEffectStyle={light ? 'clear' : 'regular'} isInteractive={interactive} tintColor={hue} colorScheme={colors.dark ? 'dark' : 'light'} style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  }
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassEdge }, style]}>
      <BlurView intensity={light ? 10 : intensity} tint={colors.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.glass }]} />
      {children}
    </View>
  );
}

/** What a button is made of where it stands on a picture or a video. */
export const ON_PICTURE = 'rgba(18,19,22,0.72)';
/** The round button (back, close, search…), the same everywhere in the app. `over`: on a picture; white icons are taken to be on one. */
export function GlassIcon({ icon, onPress, size = 42, iconSize, flip, color, label, disabled, over }: { icon: IconName; onPress?: () => void; size?: number; iconSize?: number; flip?: boolean; color?: string; label?: string; disabled?: boolean; over?: boolean }) {
  const { colors } = useSettings(); const picture = over ?? /^#fff(fff)?$/i.test(color || '');
  return (
    <Press onPress={onPress} hitSlop={8} scaleTo={0.9} disabled={disabled} accessibilityLabel={label} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: picture ? ON_PICTURE : colors.raised }}>
      <Icon name={icon} size={iconSize || Math.round(size * 0.52)} flip={flip} color={picture ? color || '#fff' : color} />
    </Press>
  );
}

/** A word in a capsule at the top of a page (Save, Done…): the page's main action. */
export function GlassText({ label, onPress, busy, disabled }: { label: string; onPress?: () => void; busy?: boolean; disabled?: boolean }) {
  const { colors } = useSettings();
  return (
    <Press onPress={onPress} hitSlop={8} scaleTo={0.92} disabled={disabled || busy} style={{ height: 42, minWidth: 74, paddingHorizontal: 20, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.solid, opacity: disabled ? 0.45 : 1 }}>
      {busy ? <ActivityIndicator color={colors.solidText} /> : <T weight="bold" size={15.5} style={{ color: colors.solidText }}>{label}</T>}
    </Press>
  );
}

const fromYouTube = (uri?: string) => Boolean(uri && /i\.ytimg\.com\/vi\//.test(uri));

/**
 * Cover with a quiet fallback when there is no picture.
 * `ratio` is the picture's real shape (width / height). A YouTube thumbnail carries black bars
 * around the video; showing it in a frame of the video's own shape with "cover" removes exactly
 * those bars and nothing else, so the picture is never zoomed.
 * Square by default, cut from the middle like music apps. `natural` drops the square and uses
 * the picture's own shape.
 */
/** Data saver: smaller YouTube pictures (the 480px version instead of the full HD one, small channel photos). */
export function lighter(uri: string | undefined, on: boolean) {
  if (!on || !uri) return uri;
  return uri.replace(/maxresdefault|sddefault/, 'hqdefault').replace(/=s\d{3,4}-/, '=s240-');
}

/** The small copy of a YouTube cover (a tenth of the size), for rows and tiles: lists fill in at once. */
export const smallCover = (uri: string | undefined) => uri?.replace(/(i\.ytimg\.com\/vi\/[\w-]+\/)(?:maxres|sd|hq)default\.jpg/, '$1mqdefault.jpg');

/** A song's picture, whole, as big as it can be in the room it's given (see lib/coverSize.ts). `round`: a square one is a circle. */
export function WholeCover({ track, room, radius, round }: { track: { cover?: string; coverRatio?: number | null }; room: { width: number; height: number }; radius: number; round?: boolean }) {
  const { shape, width, height } = useCoverSize(track, room); const circle = round && isSquare(shape) ? Math.min(room.width, room.height) : 0;
  return <Cover square uri={track.cover} ratio={track.coverRatio} width={circle || width} size={circle || height} radius={circle ? circle / 2 : radius} />;
}
/** A song's cover in a list, whole, in the middle of a place every row has the same. */
export function RowCover({ track, high = 58, radius = 14 }: { track: { cover?: string; coverRatio?: number | null }; high?: number; radius?: number }) {
  return <RowPlace high={high}><WholeCover track={track} room={placeOf(high)} radius={radius} /></RowPlace>;
}
/** That place, for what stands in the same list and isn't a song (a face, an icon). */
export function RowPlace({ high = 58, children }: { high?: number; children: ReactNode }) {
  return <View style={{ ...placeOf(high), alignItems: 'center', justifyContent: 'center' }}>{children}</View>;
}
export function Cover({ uri: original, size, radius = 6, style, natural = false, maxHeight, ratio, square, width: across }: { /** With `square`: how wide the frame is, when it isn't one. */ width?: number; /** Fills the square whatever its shape. */ square?: boolean; uri?: string; size: number; radius?: number; style?: StyleProp<ViewStyle>; natural?: boolean; maxHeight?: number; ratio?: number | null }) {
  const { colors, font, flags } = useSettings();
  const small = smallCover(original);
  const uri = Math.max(size, across || 0) <= 134 ? small : lighter(original, flags.dataSaver);
  const [loaded, setLoaded] = useState<number | null>(null);
  useEffect(() => { setLoaded(null); }, [uri]);
  // YouTube pictures without a known shape are almost always 16:9 videos.
  const real = ratio || (fromYouTube(uri) ? 16 / 9 : loaded || 1);
  const image = (
    <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={natural ? 0 : 160} cachePolicy="memory-disk" recyclingKey={uri} priority={natural ? 'high' : 'normal'}
      // The big one shows the small one (already on the phone from the list) until it arrives.
      placeholder={small && small !== uri ? { uri: small } : undefined} placeholderContentFit="cover"
      onLoad={(e: any) => { const w = e?.source?.width; const h = e?.source?.height; if (w && h && !fromYouTube(uri)) { setLoaded(w / h); sawPicture(original, w, h); } }} />
  );
  if (!uri) {
    return (
      <View style={[{ width: across || size, height: size, borderRadius: radius, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }, style]}>
        <Text style={{ ...font.bold, color: colors.faint, fontSize: Math.min(13, Math.max(6, size / 7)) }} numberOfLines={1}>LuKaWaves</Text>
      </View>
    );
  }
  if (natural) {
    // The frame takes the picture's exact shape; very tall pictures get narrower instead of taller.
    let width = size;
    if (maxHeight && width / real > maxHeight) width = maxHeight * real;
    return <View style={[{ width, aspectRatio: real, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.raised }, style]}>{image}</View>;
  }
  // A square picture fills the square. A YouTube-size picture (16:9, like 1920x1080) or an upright
  // one keeps its own shape: the frame becomes that shape, the whole picture shows, never zoomed or cut.
  // The frame has the video's real shape, which drops YouTube's black bars exactly.
  const fits = square || (real > 0.9 && real < 1.12);
  const w = across || size; const fill = real >= w / size ? { height: size, width: size * real } : { width: w, height: w / real };
  const whole = real >= 1 ? { width: size, height: Math.round(size / real) } : { height: size, width: Math.round(size * real) };
  if (fits) {
    return (
      <View style={[{ width: w, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }, style]}>
        <View style={[fill, { overflow: 'hidden' }]}>{image}</View>
      </View>
    );
  }
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View style={[whole, { borderRadius: radius, overflow: 'hidden', backgroundColor: colors.raised }]}>{image}</View>
    </View>
  );
}

/** A listener's round picture, or the first letter of their name when there is none. */
export function Avatar({ name, uri, size }: { name: string; uri?: string; size: number }) {
  const { colors, font, flags } = useSettings(); const logo = useLogo(uri);
  if (uri === 'gone') return <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: '#c9cacd', alignItems: 'center' }}><View style={{ marginTop: size * 0.24, width: size * 0.34, height: size * 0.34, borderRadius: size, backgroundColor: '#f1f1f2' }} /><View style={{ marginTop: size * 0.06, width: size * 0.74, height: size * 0.6, borderRadius: size, backgroundColor: '#f1f1f2' }} /></View>;
  const src = uri ? lighter(absoluteUrl(uri), flags.dataSaver) ?? '' : '';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: logo ? '#000' : src ? colors.raised : colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      {src
        ? <><Image source={{ uri: src }} style={logo ? { width: '70%', height: '70%' } : StyleSheet.absoluteFill} contentFit="cover" transition={200} cachePolicy="memory-disk" />
          {/* A dark picture on a dark page (or a light one on a light page) keeps its round edge. */}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: size / 2, borderWidth: size >= 40 ? 1 : StyleSheet.hairlineWidth, borderColor: colors.dark ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.08)' }]} /></>
        : <Text style={{ ...font.bold, fontSize: size * 0.42, color: colors.accentText }}>{(name || '?').slice(0, 1).toUpperCase()}</Text>}
    </View>
  );
}

/** Behind a profile's top, like Spotify: the colours of the person's picture, very blurred and
 *  fading into the page. Fill its parent (put it first inside the header). */
export function PictureGlow({ uri }: { uri?: string }) {
  const { colors } = useSettings();
  const src = uri ? absoluteUrl(uri) : '';
  if (!src) return null;
  return <GlowLayer src={src} bg={colors.bg} />;
}

/** The glow, reaching up to the top of the screen while the page is pulled down (no empty gap). */
function GlowLayer({ src, bg }: { src: string; bg: string }) {
  const pull = usePagePull();
  const reach = useAnimatedStyle(() => ({ top: Math.min(0, pull ? pull.value : 0) }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' }, reach]}>
      <Image source={{ uri: src }} style={[StyleSheet.absoluteFill, { transform: [{ scale: 2.2 }] }]} contentFit="cover" blurRadius={70} cachePolicy="memory-disk" />
      <LinearGradient colors={['rgba(0,0,0,0.28)', 'rgba(0,0,0,0.38)', bg]} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

/** The verified mark next to an artist's name: blue, or black for the app's owner. */
/** The verified badge: a scalloped seal (three turned rounded squares make the 12 bumps), solid,
 *  with a bold check, sized a little under the name's capitals. The owner's is white with a black check;
 *  the app's own account has a seal of its own, drawn as large as the others and the opposite of the page. */
const OFFICIAL = { dark: require('../../assets/official-dark.png'), light: require('../../assets/official-light.png') };
type Mark = { size?: number; onImage?: boolean; owner?: boolean; /** The `verified` it came with: `true`, or a colour of its own. */ tone?: unknown };
/** The mark. (`of`, `page`: whose it is; the picture of their main account stands only on a profile, at the end of its label.) */
export const VerifiedBadge = ({ of: _of, page: _page, ...mark }: Mark & { of?: Whose; page?: Whose }) => <Seal {...mark} />;
function MainFace({ main, side }: { main: Tied; side: number }) {
  return <View style={{ width: side, height: side, borderRadius: Math.max(2.5, side * 0.24), overflow: 'hidden', backgroundColor: '#2a2a2c', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(128,128,128,0.55)' }} accessibilityLabel={'@' + main.username}><Image source={{ uri: absoluteUrl(main.avatar) }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" autoplay={false} /></View>;
}
function Seal({ size = 18, onImage, owner: owns = false, tone }: Mark) {
  const box = Math.round(size * 0.92);
  const leaf = box * 0.76;
  const { colors } = useSettings();
  // (Over a picture it's always the one for dark.)
  const over = useOverPicture(); const dark = colors.dark || over || onImage; const up = over || onImage ? { shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 2.5, shadowOffset: { width: 0, height: 0.5 } } : null;
  // The owner's seal (and a black one) is the opposite of the page: white on dark, black on light.
  const note = tone === 'music'; /* a company's: a note in the seal, instead of the check */ const owner = owns || tone === 'black' || note;
  const fill = owner ? (dark ? '#fff' : '#111') : tone === 'pink' ? '#ff5fa8' : '#3d97f5';
  const corner = leaf * 0.14;
  if (tone === 'official') {
    const wide = box * 1.06; // (the drawing has a little air around it)
    return (
      <View style={[{ width: box, height: box, marginHorizontal: -2, alignItems: 'center', justifyContent: 'center' }, Platform.OS === 'web' ? null : up]} accessibilityLabel="Verified">
        <Image source={dark ? OFFICIAL.dark : OFFICIAL.light} style={{ position: 'absolute', left: (box - wide) / 2, top: (box - wide) / 2, width: wide, height: wide }} contentFit="contain" />
      </View>
    );
  }
  return (
    <View style={[{ width: box, height: box, marginHorizontal: -2, alignItems: 'center', justifyContent: 'center' }, Platform.OS === 'web' ? null : up]} accessibilityLabel="Verified">
      {[0, 30, 60].map((turn) => (
        <View key={turn} style={{ position: 'absolute', width: leaf, height: leaf, borderRadius: corner, backgroundColor: fill, transform: [{ rotate: `${turn}deg` }] }} />
      ))}
      {note ? <Ionicons name="musical-note" size={Math.round(box * 0.58)} color={dark ? '#000' : '#fff'} /> : <Icon name="checkmark-sharp" size={Math.round(box * 0.6)} color={owner && dark ? '#000' : '#fff'} />}
    </View>
  );
}

/** The line under a profile's name: @username · Artist (or Special Access, or Official). A long username is the one that's cut. */
export function HandleLine({ username, labels, size = 15, of, onMain, strong }: { /** What they are stands out from the @username. */ strong?: boolean; username?: string; labels?: string[]; size?: number; /** Whose it is: their main account's picture ends the line. */ of?: Whose; /** A tap on it. */ onMain?: (main: Tied) => void }) {
  const { t, colors, rtl, bigger } = useSettings(); const main = useMain(of);
  const shown = (['artist', 'special', 'official', 'company'] as const).filter((l) => labels?.includes(l));
  if (!username && !shown.length && !main) return null;
  const line = { lineHeight: Math.round(size * 1.32), writingDirection: 'ltr' as const }; const most = shown.length ? 1.2 : 1.5;
  return (
    <View style={{ maxWidth: '100%', flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
      {username ? <T muted size={size} numberOfLines={1} maxFontSizeMultiplier={most} style={[line, { flexShrink: 1 }]}>@{username}</T> : null}
      {shown.map((l, i) => (
        <View key={l} pointerEvents="none" style={{ flexShrink: 0, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
          {username || i ? <View style={{ width: 2.2 * bigger, height: 2.2 * bigger, borderRadius: 2, marginHorizontal: 5.2, top: 0.5, backgroundColor: colors.muted }} /> : null}
          <T muted={!strong} weight={strong ? 'semi' : 'medium'} size={size} numberOfLines={1} maxFontSizeMultiplier={most} style={line}>{t(l === 'artist' ? 'labelArtist' : l === 'official' ? 'labelOfficial' : l === 'company' ? 'labelCompany' : 'labelSpecial')}</T>
        </View>
      ))}
      {main ? <Press onPress={() => onMain?.(main)} disabled={!onMain} hitSlop={12} scaleTo={0.9} style={{ flexShrink: 0, marginHorizontal: 8 }}><MainFace main={main} side={Math.round(size * 1.14 * Math.min(bigger, most))} /></Press> : null}
    </View>
  );
}

/** Row direction that follows the language (right to left in Arabic). */
export function useRow(): ViewStyle {
  const { rtl } = useSettings();
  return { flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' };
}

/** Simple line icons drawn with views, so no icon font is needed. */
export { Icon };
