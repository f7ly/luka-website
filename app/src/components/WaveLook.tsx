// How a wave sits on the screen: any size is shown whole (nothing cut off) over a blurred copy of
// itself, unless it is already about the screen's shape; plus the colour filters picked in the editor.
import { Image } from 'expo-image';
import { View } from 'react-native';

export type Edits = { filter?: string; speed?: number; trimStart?: number; trimEnd?: number };

/** Fill the screen only when the picture is within a few percent of the screen's own shape. */
export function fitFor(width: number, height: number, screenW: number, screenH: number): 'cover' | 'contain' {
  if (!width || !height) return 'contain';
  const ratio = height / width;
  const screen = screenH / screenW;
  return Math.abs(ratio - screen) / screen < 0.12 ? 'cover' : 'contain';
}

/** The blurred picture behind one that does not fill the screen, like TikTok. */
export function Backdrop({ uri }: { uri?: string | null }) {
  if (!uri) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" blurRadius={40} />
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)' }} />
    </View>
  );
}

export const FILTERS: { key: string; en: string; ar: string; tint: string }[] = [
  { key: '', en: 'Normal', ar: 'عادي', tint: 'transparent' },
  { key: 'warm', en: 'Warm', ar: 'دافي', tint: 'rgba(255,140,0,0.16)' },
  { key: 'cool', en: 'Cool', ar: 'بارد', tint: 'rgba(0,120,255,0.16)' },
  { key: 'vivid', en: 'Vivid', ar: 'حيوي', tint: 'rgba(255,0,110,0.10)' },
  { key: 'rose', en: 'Rose', ar: 'وردي', tint: 'rgba(255,80,150,0.16)' },
  { key: 'fade', en: 'Fade', ar: 'باهت', tint: 'rgba(255,255,255,0.18)' },
  { key: 'night', en: 'Night', ar: 'ليل', tint: 'rgba(0,0,40,0.30)' },
];

/** The colour filter laid over the picture. */
export function FilterTint({ filter }: { filter?: string }) {
  const f = FILTERS.find((x) => x.key === (filter || ''));
  if (!f || !f.key) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: f.tint }} />;
}
