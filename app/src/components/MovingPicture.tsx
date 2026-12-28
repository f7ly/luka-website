// A sticker that moves, or a GIF, on a wave. Its emoji stands in its place until it's here, so nothing is ever empty or jumps;
// on a wave that isn't being watched it holds still.
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { pictureUri, type Pic } from '../lib/movingStickers';
import { T } from './ui';

/** Its two sides at this size: one of the app's stands like an emoji, a GIF is larger. */
export const pictureBox = (pic: Pic, size: number) => { const long = size * (pic.u.startsWith('s/') ? 1.2 : 2); return pic.w >= pic.h ? { width: long, height: (long * pic.h) / pic.w } : { width: (long * pic.w) / pic.h, height: long }; };
export function MovingPicture({ pic, size, text, still }: { pic: Pic; size: number; text?: string; still?: boolean }) {
  const [here, setHere] = useState(false); const image = useRef<any>(null); const own = pic.u.startsWith('s/');
  useEffect(() => { if (here) (still ? image.current?.stopAnimating?.() : image.current?.startAnimating?.())?.catch?.(() => {}); }, [still, here]);
  return (
    <View style={{ ...pictureBox(pic, size), alignItems: 'center', justifyContent: 'center', ...(own ? {} : { borderRadius: size * 0.1, overflow: 'hidden' }) }}>
      {own && !here ? <T allowFontScaling={false} style={{ position: 'absolute', fontSize: size, lineHeight: Math.round(size * 1.2), textAlign: 'center' }}>{text}</T> : null}
      <Image ref={image} source={{ uri: pictureUri(pic.u) }} onLoad={() => setHere(true)} autoplay={!still} cachePolicy="memory-disk" contentFit="contain" style={{ width: '100%', height: '100%' }} />
    </View>
  );
}
