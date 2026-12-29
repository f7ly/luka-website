// Text placed on a wave: the same look in the editor and in the feed (plain with a shadow, in a box,
// or outlined), at the spot it was dragged to.
import type { WordKey } from '../lib/i18n';
import { useEffect, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { pop, settle } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { wordsFont } from '../lib/theme';
import type { Overlay } from '../lib/waveDraft';
import { MovingPicture } from './MovingPicture';
import { Placed } from './StoryLayers';
import { T } from './ui';

export const OVERLAY_COLORS = ['#ffffff', '#000000', '#fe2c55', '#25f4ee', '#facd00', '#20d56b', '#3b82f6', '#a855f7', '#ff8a00', '#f472b6'];
const dark = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 150;
};

// Text styles, like Instagram's: each one an iPhone font (other places use the app's own).
export const FONT_STYLES: { key: string; word: WordKey; ios?: string; upper?: boolean; /** For Arabic letters. */ ar?: string; /** Lit from behind. */ glow?: boolean; /** Leans: by its own letters, or tilted where they have none (Arabic). */ lean?: boolean; /** Two more of the same words under it, down to the right. */ deep?: boolean; /** On waves only. */ wave?: boolean }[] = [
  { key: 'modern', word: 'wordsModern' },
  { key: 'sans', word: 'wordsClassic', wave: true },
  { key: 'classic', word: 'wordsClassic' },
  { key: 'depth', word: 'wordsDepth', ios: 'AvenirNext-HeavyItalic', lean: true, deep: true },
  { key: 'signature', word: 'wordsSignature', ios: 'SnellRoundhand-Bold' },
  { key: 'typewriter', word: 'wordsTypewriter', ios: 'AmericanTypewriter-Semibold' },
  { key: 'strong', word: 'wordsStrong', ios: 'Futura-CondensedExtraBold', upper: true },
  { key: 'squeeze', word: 'wordsSqueeze', ios: 'AvenirNextCondensed-Heavy' },
  { key: 'deco', word: 'wordsDeco', ios: 'MarkerFelt-Wide' },
  { key: 'poster', word: 'wordsPoster', ios: 'Copperplate-Bold', upper: true },
  { key: 'slant', word: 'wordsSlant', ios: 'AvenirNext-HeavyItalic', lean: true, wave: true },
  { key: 'elegance', word: 'wordsElegance', ios: 'Didot', ar: 'DiwanMishafi', wave: true },
  { key: 'neon', word: 'wordsNeon', glow: true, wave: true },
  { key: 'retro', word: 'wordsRetro', ios: 'Georgia-BoldItalic', ar: 'Farah', wave: true },
  { key: 'comic', word: 'wordsComic', ios: 'ChalkboardSE-Bold', ar: 'DamascusBold', wave: true },
];
/** The styles for new words on a story. The others above stay for stories that were written with them. */
export const STORY_FONTS = ['classic', 'depth'];
/** The styles for new words on a wave: the same two. The others stay for waves that were written with them. */
export const WAVE_FONTS = ['sans', 'depth'];
/** The same words as a wave shows them: the first style there is its own. */
export const waveWords = (o: Overlay): Overlay => (!o.font || o.font === 'modern' ? { ...o, font: 'sans' } : o);
const ARABIC = /[\u0600-\u06ff]/; const LATIN = /[A-Za-z]/;
/** The letters of the editor. Arabic is the phone's own. */
export const SANS = Platform.OS === 'web' ? 'TikTokSans_600SemiBold, Cairo_700Bold, system-ui, sans-serif' : 'TikTokSans_600SemiBold';
export const sansFor = (words: string) => (Platform.OS === 'ios' && ARABIC.test(words) && !LATIN.test(words) ? { fontFamily: 'System', fontWeight: '600' as const } : { fontFamily: SANS });
/** Classic, on a wave or a story: those letters have no Arabic, so Arabic is in Geeza Pro, light and with slanted tops. */
const classicFor = (words: string) => (Platform.OS === 'ios' && ARABIC.test(words) && !LATIN.test(words) ? { fontFamily: 'GeezaPro' } : { fontFamily: SANS });
const fontOf = (key: string | undefined, fallback: string, words = '') => {
  if (key === 'sans' || key === 'classic') return classicFor(words);
  const f = FONT_STYLES.find((x) => x.key === key);
  // Those letters have no Arabic: the phone's own, as heavy.
  if (Platform.OS === 'ios' && f?.deep && ARABIC.test(words) && !LATIN.test(words)) return { fontFamily: 'System', fontWeight: '900' as const };
  if (Platform.OS === 'ios' && f?.ar && ARABIC.test(words)) return { fontFamily: f.ar };
  return { fontFamily: Platform.OS === 'ios' && f?.ios ? f.ios : fallback };
};

/** Round the letters, close enough together for a smooth line. */
const ROUND = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 8) * Math.PI), Math.sin((i / 8) * Math.PI)]);
const isDeep = (font?: string) => Boolean(FONT_STYLES.find((x) => x.key === font)?.deep);
/** The next look for the words: what's behind or round them. Depth has neither: its letters go white, then black. */
export const nextLook = (o: Overlay, looks: Overlay['style'][]): Overlay => (isDeep(o.font) ? { ...o, style: 'plain', color: o.style === 'plain' && o.color === '#ffffff' ? '#000000' : '#ffffff' } : { ...o, style: looks[(looks.indexOf(o.style) + 1) % looks.length] });
/** The same words in these letters. */
export const inFont = (o: Overlay, font: string): Overlay => ({ ...o, font, ...(isDeep(font) ? { style: 'plain' as const } : {}) });
/** What the button for it shows: black letters look as the box does. */
export const lookShown = (o: Overlay): Overlay['style'] => (isDeep(o.font) ? (o.color === '#000000' ? 'box' : 'plain') : o.style);
/** Halfway between two colours. */
export const between = (a: string, b: string) => '#' + [1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, '0')).join('');
/** How far each one under the words stands from the last, for the size of the letters. */
const STEP = 0.05;
export const wordLook = (o: Overlay, fallback: string) => ({
  ...fontOf(o.font, fallback, o.text), fontSize: o.size, lineHeight: o.size * 1.25, textAlign: (o.align || 'center') as 'left' | 'center' | 'right',
  ...(FONT_STYLES.find((x) => x.key === o.font)?.upper ? { textTransform: 'uppercase' as const } : {}),
});
/** Room after the letters for what leans or stands out of them there. The field over them has it too, or its cursor is a little off. */
export const sideRoom = (o: Overlay) => (o.style === 'lift' || FONT_STYLES.find((x) => x.key === o.font)?.lean ? o.size * 0.12 : 0);
/** `max`: the widest a line gets; what's behind the words then stands outside it, so the lines never break elsewhere. */
export function OverlayText({ o, max, input, still, flat }: { o: Overlay; /** Only the letters (the button that picks them). */ flat?: boolean; max?: number; /** Its picture doesn't move (the wave isn't on screen). */ still?: boolean; /** Written in place (stories). */ input?: (style: any) => React.ReactNode }) {
  const { rtl } = useSettings();
  const style = FONT_STYLES.find((x) => x.key === o.font);
  const box = o.style === 'box'; const soft = o.style === 'soft'; const glow = Boolean(style?.glow) && !box; const lean = Boolean(style?.lean) && (Platform.OS !== 'ios' || ARABIC.test(o.text));
  if (o.pic && !input) return <MovingPicture pic={o.pic} size={o.size} text={o.text} still={still} />;
  if (o.style === 'emoji') return input ? <>{input({ fontSize: o.size, lineHeight: Math.round(o.size * 1.2), textAlign: 'center' })}</> : <T style={{ fontSize: o.size, lineHeight: Math.round(o.size * 1.2), textAlign: 'center' }}>{o.text}</T>;
  const line = o.style === 'outline' && !glow; const under = line && Boolean(input); const ink = dark(o.color) ? '#fff' : '#000'; const deep = Boolean(style?.deep) && !flat && (o.style === 'plain' || o.style === 'lift'); const thick = o.size * 0.075;
  const text = {
    ...wordLook(o, wordsFont(rtl)), ...(max ? { maxWidth: max } : {}),
    ...(o.style === 'lift' || style?.lean ? { paddingRight: sideRoom(o), paddingBottom: o.size * 0.06 } : {}),
    // The light round the letters needs room of its own, or it's cut to a square.
    ...(glow ? { padding: o.size * 0.6, margin: -o.size * 0.6, ...(max ? { maxWidth: max + o.size * 1.2 } : {}) } : {}),
    color: box ? (dark(o.color) ? '#fff' : '#000') : glow ? '#fff' : o.color,
    // A hard shadow, down to the right.
    ...(deep || (flat && style?.deep) ? {} : o.style === 'lift' ? { textShadowColor: ink, textShadowRadius: 0.1, textShadowOffset: { width: o.size * 0.07, height: o.size * 0.085 } } : glow ? { textShadowColor: o.color, textShadowRadius: Math.max(6, o.size * 0.4), textShadowOffset: { width: 0, height: 0 } }
      : o.style === 'outline' ? (input ? { textShadowColor: ink, textShadowRadius: 3, textShadowOffset: { width: 0, height: 0 } } : {})
      : box || soft || o.font === 'sans' ? {} : { textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } }),
  };
  const pad = max ? { paddingHorizontal: o.size * 0.42, marginHorizontal: -o.size * 0.42, paddingVertical: o.size * 0.12, marginVertical: -o.size * 0.12, borderRadius: o.size * 0.2 } : { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 };
  return (
    <View style={[lean ? { transform: [{ skewX: '-12deg' }] } : null, box || soft ? { backgroundColor: soft ? o.color + '55' : o.color, ...pad } : null]}>
      {/* The line round the letters: the same words behind, a little to each side. While writing, the words are drawn over it here, so it's there from the first letter. */}
      {line ? ROUND.map(([x, y], i) => <T key={i} aria-hidden importantForAccessibility="no" accessibilityElementsHidden style={[text, { position: 'absolute', left: 0, right: 0, top: 0, maxWidth: undefined, color: ink, textShadowRadius: 0, textShadowColor: 'transparent', transform: [{ translateX: x * thick }, { translateY: y * thick }] }]}>{o.text}</T>) : null}
      {/* The two under the words, the far one first. While writing, the words are drawn here too, so the three always sit together. */}
      {deep ? [2, 1, ...(input ? [0] : [])].map((n) => <T key={'deep' + n} aria-hidden importantForAccessibility="no" accessibilityElementsHidden pointerEvents="none" style={[text, { position: 'absolute', left: 0, right: 0, top: 0, maxWidth: undefined, color: n === 2 ? (ink === '#fff' ? '#ffffff' : '#000000') : n ? between(o.color, ink === '#fff' ? '#ffffff' : '#000000') : o.color, transform: [{ translateX: n * STEP * o.size }, { translateY: n * STEP * o.size }] }]}>{o.text}</T>) : null}
      {under ? <T aria-hidden importantForAccessibility="no" accessibilityElementsHidden pointerEvents="none" style={[text, { position: 'absolute', left: 0, right: 0, top: 0, maxWidth: undefined, textShadowRadius: 0, textShadowColor: 'transparent' }]}>{o.text}</T> : null}
      {input ? input(deep || under ? { ...text, paddingTop: 0, color: 'transparent' } : text) : <T style={text}>{o.text}</T>}
    </View>
  );
}

/** Across: how wide lines get on a picture this wide, at the size they were written. */
export const wordsRoom = (w: number) => w - 88;

/** Words with their own time: on or off at this moment of the wave (the rest are always on). */
export const showsAt = (o: Overlay, at: number) => !(Number(o.to) > 0) || (at >= (o.from || 0) - 0.05 && at < Number(o.to));
/** Which of a wave's words are on now, as a short key that changes only when one comes or goes. */
export const onNow = (list: Overlay[] | undefined, at: number) => (list || []).map((o) => (showsAt(o, at) ? '1' : '0')).join('');

/** Every text on a wave, laid over the picture; taps go through to the wave. */
export const MOVES: { key: NonNullable<Overlay['move']> | ''; word: WordKey }[] = [
  { key: '', word: 'wordsStill' }, { key: 'fade', word: 'wordsFade' }, { key: 'rise', word: 'wordsRise' }, { key: 'pop', word: 'wordsPop' }, { key: 'type', word: 'wordsTyping' }, { key: 'beat', word: 'wordsBeat' }, { key: 'swing', word: 'wordsSwing' },
];
/** Words that come on with a movement: played each time they show (or `run` changes). */
export function MovingWords({ o, run = 0, max, still }: { o: Overlay; run?: number | boolean; max?: number; still?: boolean }) {
  const p = useSharedValue(o.move ? 0 : 1);
  const [letters, setLetters] = useState(o.move === 'type' ? 0 : -1);
  useEffect(() => {
    if (!o.move) { p.value = 1; setLetters(-1); return; }
    p.value = 0;
    if (o.move === 'fade') p.value = withTiming(1, { duration: 700 });
    else if (o.move === 'rise') p.value = withSpring(1, settle);
    else if (o.move === 'pop') p.value = withSpring(1, pop);
    else if (o.move === 'beat') p.value = withRepeat(withSequence(withTiming(1, { duration: 260, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 420, easing: Easing.in(Easing.quad) })), -1);
    else if (o.move === 'swing') p.value = withRepeat(withSequence(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.sin) }), withTiming(-1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 700, easing: Easing.inOut(Easing.sin) })), -1);
    if (o.move !== 'type') { setLetters(-1); return () => cancelAnimation(p); }
    // Typed out, the whole taking two seconds at most.
    p.value = 1; const all = [...o.text].length; let n = 0; setLetters(0);
    const id = setInterval(() => { n++; setLetters(n); if (n >= all) clearInterval(id); }, Math.min(70, 2000 / Math.max(1, all)));
    return () => clearInterval(id);
  }, [o.move, run, o.text]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = o.move;
  const style = useAnimatedStyle(() => {
    if (move === 'fade') return { opacity: p.value };
    if (move === 'rise') return { opacity: Math.min(1, p.value * 1.4), transform: [{ translateY: (1 - p.value) * 46 }] };
    if (move === 'pop') return { opacity: Math.min(1, p.value * 3), transform: [{ scale: 0.3 + p.value * 0.7 }] };
    if (move === 'beat') return { transform: [{ scale: 1 + p.value * 0.1 }] };
    if (move === 'swing') return { transform: [{ rotate: p.value * 5 + 'deg' }] };
    return {};
  }) as any;
  if (!move) return <OverlayText o={o} max={max} still={still} />;
  // The whole text keeps its room while it's typed, so nothing jumps.
  if (letters >= 0 && letters < [...o.text].length) return <View><View style={{ opacity: 0 }}><OverlayText o={o} max={max} /></View><View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}><OverlayText o={{ ...o, text: [...o.text].slice(0, letters).join('') || ' ' }} max={max} /></View></View>;
  return <Animated.View style={style}><OverlayText o={o} max={max} still={still} /></Animated.View>;
}

export function WaveOverlays({ overlays, width: w, height: h, now, run }: { /** Changes when the wave comes on screen: moving words start again. */ run?: boolean; overlays?: Overlay[]; /** Which are on (see onNow); all of them when left out. */ now?: string; /** A smaller box than the screen (the post page): positions and sizes follow it. */ width?: number; height?: number }) {
  const screen = useWindowDimensions();
  const width = w || screen.width; const height = h || screen.height;
  const scale = h ? h / screen.height : 1;
  if (!overlays?.length) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {overlays.map((one, i) => {
        if (now && now[i] === '0') return null;
        const o = waveWords(scale === 1 ? one : { ...one, size: one.size * scale });
        const max = o.base && o.style !== 'emoji' ? (wordsRoom(screen.width) * scale * one.size) / o.base : undefined;
        return <Placed key={i} x={o.x} y={o.y} w={width} h={height} rotate={o.rotate} wide={Boolean(max)}><MovingWords o={o} run={run} max={max} still={run === false} /></Placed>;
      })}
    </View>
  );
}
