// Text placed on a wave: the same look in the editor and in the feed (plain with a shadow, in a box,
// or outlined), at the spot it was dragged to.
import { Platform, useWindowDimensions, View } from 'react-native';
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
export const FONT_STYLES: { key: string; en: string; ar: string; ios?: string; upper?: boolean }[] = [
  { key: 'modern', en: 'Modern', ar: 'حديث' },
  { key: 'classic', en: 'Classic', ar: 'كلاسيك', ios: 'Didot-Bold' },
  { key: 'signature', en: 'Signature', ar: 'توقيع', ios: 'SnellRoundhand-Bold' },
  { key: 'typewriter', en: 'Typewriter', ar: 'آلة كاتبة', ios: 'AmericanTypewriter-Semibold' },
  { key: 'strong', en: 'Strong', ar: 'عريض', ios: 'Futura-CondensedExtraBold', upper: true },
  { key: 'squeeze', en: 'Squeeze', ar: 'مضغوط', ios: 'AvenirNextCondensed-Heavy' },
  { key: 'deco', en: 'Deco', ar: 'ديكو', ios: 'MarkerFelt-Wide' },
  { key: 'poster', en: 'Poster', ar: 'بوستر', ios: 'Copperplate-Bold', upper: true },
];
const fontOf = (key: string | undefined, fallback: string) => {
  const f = FONT_STYLES.find((x) => x.key === key);
  return Platform.OS === 'ios' && f?.ios ? f.ios : fallback;
};

export function OverlayText({ o, input }: { o: Overlay; input?: (style: any) => React.ReactNode }) {
  const { font } = useSettings();
  const upper = FONT_STYLES.find((x) => x.key === o.font)?.upper;
  const box = o.style === 'box';
  if (o.style === 'emoji') return input ? <>{input({ fontSize: o.size, lineHeight: Math.round(o.size * 1.2), textAlign: 'center' })}</> : <T style={{ fontSize: o.size, lineHeight: Math.round(o.size * 1.2), textAlign: 'center' }}>{o.text}</T>;
  const text = {
    fontFamily: fontOf(o.font, font.bold), fontSize: o.size, lineHeight: Math.round(o.size * 1.25), textAlign: (o.align || 'center') as 'left' | 'center' | 'right',
    ...(upper ? { textTransform: 'uppercase' as const } : {}),
    color: box ? (dark(o.color) ? '#fff' : '#000') : o.color,
    ...(o.style === 'outline'
      ? { textShadowColor: dark(o.color) ? '#fff' : '#000', textShadowRadius: 2, textShadowOffset: { width: 1, height: 1 } }
      : box ? {} : { textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } }),
  };
  return (
    <View style={box ? { backgroundColor: o.color, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 } : undefined}>
      {input ? input(text) : <T style={text}>{o.text}</T>}
    </View>
  );
}

/** Words with their own time: on or off at this moment of the wave (the rest are always on). */
export const showsAt = (o: Overlay, at: number) => !(Number(o.to) > 0) || (at >= (o.from || 0) - 0.05 && at < Number(o.to));
/** Which of a wave's words are on now, as a short key that changes only when one comes or goes. */
export const onNow = (list: Overlay[] | undefined, at: number) => (list || []).map((o) => (showsAt(o, at) ? '1' : '0')).join('');

/** Every text on a wave, laid over the picture; taps go through to the wave. */
export function WaveOverlays({ overlays, width: w, height: h, now }: { overlays?: Overlay[]; /** Which are on (see onNow); all of them when left out. */ now?: string; /** A smaller box than the screen (the post page): positions and sizes follow it. */ width?: number; height?: number }) {
  const screen = useWindowDimensions();
  const width = w || screen.width; const height = h || screen.height;
  const scale = h ? h / screen.height : 1;
  if (!overlays?.length) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {overlays.map((o, i) => (now && now[i] === '0' ? null :
        <Placed key={i} x={o.x} y={o.y} w={width} h={height} rotate={o.rotate}>
          <OverlayText o={scale === 1 ? o : { ...o, size: o.size * scale }} />
        </Placed>
      ))}
    </View>
  );
}
