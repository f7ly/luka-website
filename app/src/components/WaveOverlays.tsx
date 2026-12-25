// Text placed on a wave: the same look in the editor and in the feed (plain with a shadow, in a box,
// or outlined), at the spot it was dragged to.
import type { WordKey } from '../lib/i18n';
import { useEffect, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { pop, settle } from '../lib/motion';
import { useSettings } from '../lib/settings';
import type { Overlay } from '../lib/waveDraft';
import { Placed } from './StoryLayers';
import { T } from './ui';

export const OVERLAY_COLORS = ['#ffffff', '#000000', '#fe2c55', '#25f4ee', '#facd00', '#20d56b', '#3b82f6', '#a855f7', '#ff8a00', '#f472b6'];
const dark = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 150;
};

// Text styles, like Instagram's: each one an iPhone font (other places use the app's own).
export const FONT_STYLES: { key: string; word: WordKey; ios?: string; upper?: boolean; /** For Arabic letters. */ ar?: string; /** Lit from behind. */ glow?: boolean; /** Leans: by its own letters, or tilted where they have none (Arabic). */ lean?: boolean; /** On waves only. */ wave?: boolean }[] = [
  { key: 'modern', word: 'wordsModern' },
  { key: 'classic', word: 'wordsClassic', ios: 'Didot-Bold' },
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
/** The styles for words on a wave, in their order (a story has its own). */
export const WAVE_FONTS = ['modern', 'slant', 'elegance', 'neon', 'retro', 'comic', 'typewriter', 'signature', 'strong', 'squeeze', 'deco', 'poster'];
const ARABIC = /[\u0600-\u06ff]/;
const fontOf = (key: string | undefined, fallback: string, words = '') => {
  const f = FONT_STYLES.find((x) => x.key === key);
  if (Platform.OS === 'ios' && f?.ar && ARABIC.test(words)) return f.ar;
  return Platform.OS === 'ios' && f?.ios ? f.ios : fallback;
};

const ROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
export function OverlayText({ o, input }: { o: Overlay; input?: (style: any) => React.ReactNode }) {
  const { font } = useSettings();
  const style = FONT_STYLES.find((x) => x.key === o.font); const upper = style?.upper;
  const box = o.style === 'box'; const soft = o.style === 'soft'; const glow = Boolean(style?.glow) && !box; const lean = Boolean(style?.lean) && (Platform.OS !== 'ios' || ARABIC.test(o.text));
  if (o.style === 'emoji') return input ? <>{input({ fontSize: o.size, lineHeight: Math.round(o.size * 1.2), textAlign: 'center' })}</> : <T style={{ fontSize: o.size, lineHeight: Math.round(o.size * 1.2), textAlign: 'center' }}>{o.text}</T>;
  const text = {
    ...(o.style === 'lift' || style?.lean ? { paddingRight: o.size * 0.12, paddingBottom: o.size * 0.06 } : {}),
    fontFamily: fontOf(o.font, font.bold, o.text), fontSize: o.size, lineHeight: Math.round(o.size * 1.25), textAlign: (o.align || 'center') as 'left' | 'center' | 'right',
    ...(upper ? { textTransform: 'uppercase' as const } : {}),
    color: box ? (dark(o.color) ? '#fff' : '#000') : glow ? '#fff' : o.color,
    // A hard shadow, down to the right.
    ...(o.style === 'lift' ? { textShadowColor: dark(o.color) ? '#fff' : '#000', textShadowRadius: 0.1, textShadowOffset: { width: o.size * 0.07, height: o.size * 0.085 } } : glow ? { textShadowColor: o.color, textShadowRadius: Math.max(6, o.size * 0.4), textShadowOffset: { width: 0, height: 0 } } : o.style === 'outline'
      ? { textShadowColor: dark(o.color) ? '#fff' : '#000', textShadowRadius: input ? 3 : 2, textShadowOffset: input ? { width: 0, height: 0 } : { width: 1, height: 1 } }
      : box || soft ? {} : { textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } }),
  };
  return (
    <View style={[lean ? { transform: [{ skewX: '-12deg' }] } : null, box || soft ? { backgroundColor: soft ? o.color + '55' : o.color, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 } : null]}>
      {/* The line round the letters: the same words behind, a little to each side. */}
      {o.style === 'outline' && !glow && !input ? ROUND.map(([x, y], i) => <T key={i} aria-hidden importantForAccessibility="no" accessibilityElementsHidden style={[text, { position: 'absolute', left: x * o.size * 0.065, right: -x * o.size * 0.065, top: y * o.size * 0.065, color: dark(o.color) ? '#fff' : '#000', textShadowRadius: 0, textShadowColor: 'transparent' }]}>{o.text}</T>) : null}
      {input ? input(text) : <T style={text}>{o.text}</T>}
    </View>
  );
}

/** Words with their own time: on or off at this moment of the wave (the rest are always on). */
export const showsAt = (o: Overlay, at: number) => !(Number(o.to) > 0) || (at >= (o.from || 0) - 0.05 && at < Number(o.to));
/** Which of a wave's words are on now, as a short key that changes only when one comes or goes. */
export const onNow = (list: Overlay[] | undefined, at: number) => (list || []).map((o) => (showsAt(o, at) ? '1' : '0')).join('');

/** Every text on a wave, laid over the picture; taps go through to the wave. */
export const MOVES: { key: NonNullable<Overlay['move']> | ''; word: WordKey }[] = [
  { key: '', word: 'wordsStill' }, { key: 'fade', word: 'wordsFade' }, { key: 'rise', word: 'wordsRise' }, { key: 'pop', word: 'wordsPop' }, { key: 'type', word: 'wordsTyping' }, { key: 'beat', word: 'wordsBeat' }, { key: 'swing', word: 'wordsSwing' },
];
/** Words that come on with a movement: played each time they show (or `run` changes). */
export function MovingWords({ o, run = 0 }: { o: Overlay; run?: number | boolean }) {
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
  if (!move) return <OverlayText o={o} />;
  // The whole text keeps its room while it's typed, so nothing jumps.
  if (letters >= 0 && letters < [...o.text].length) return <View><View style={{ opacity: 0 }}><OverlayText o={o} /></View><View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}><OverlayText o={{ ...o, text: [...o.text].slice(0, letters).join('') || ' ' }} /></View></View>;
  return <Animated.View style={style}><OverlayText o={o} /></Animated.View>;
}

export function WaveOverlays({ overlays, width: w, height: h, now, run }: { /** Changes when the wave comes on screen: moving words start again. */ run?: boolean; overlays?: Overlay[]; /** Which are on (see onNow); all of them when left out. */ now?: string; /** A smaller box than the screen (the post page): positions and sizes follow it. */ width?: number; height?: number }) {
  const screen = useWindowDimensions();
  const width = w || screen.width; const height = h || screen.height;
  const scale = h ? h / screen.height : 1;
  if (!overlays?.length) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {overlays.map((o, i) => (now && now[i] === '0' ? null :
        <Placed key={i} x={o.x} y={o.y} w={width} h={height} rotate={o.rotate}>
          <MovingWords o={scale === 1 ? o : { ...o, size: o.size * scale }} run={run} />
        </Placed>
      ))}
    </View>
  );
}
