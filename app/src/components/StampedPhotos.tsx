// Someone's photos as they're saved: whose they are, small, in the corner. Drawn out of sight, one after another.
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { shotOf } from '../lib/shot';
import type { Wave } from '../lib/waves';
import { T } from './ui';

const WIDE = 360;
export function StampedPhotos({ wave, onDone }: { wave: Wave; onDone: (files: string[]) => void }) {
  const list = wave.photos?.length ? wave.photos : [wave.video]; const [i, setI] = useState(0); const [size, setSize] = useState({ w: 0, h: 0 }); const made = useRef<string[]>([]); const box = useRef<any>(null); const over = useRef(false);
  const end = (files: string[]) => { if (over.current) return; over.current = true; onDone(files); };
  // One that can't be drawn: they're saved as they are.
  useEffect(() => { const id = setTimeout(() => end([]), 12000); return () => clearTimeout(id); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  // The menu was closed halfway: they still get saved.
  useEffect(() => () => end([]), []); // eslint-disable-line react-hooks/exhaustive-deps
  const tall = size.w ? (WIDE * size.h) / size.w : WIDE;
  const shoot = async (w: number, h: number) => {
    await new Promise((ok) => setTimeout(ok, 160));
    try { const wide = Math.min(2160, w); made.current.push(await shotOf(box.current, wide, Math.round((wide * h) / w))); if (i + 1 < list.length) { setSize({ w: 0, h: 0 }); setI(i + 1); } else end(made.current); } catch { end([]); }
  };
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -3000, top: 0 }}>
      <View ref={box} collapsable={false} style={{ width: WIDE, height: tall, backgroundColor: '#000' }}>
        <Image key={i} source={{ uri: list[i] }} allowDownscaling={false} style={{ width: WIDE, height: tall }} contentFit="contain" onLoad={(e) => { const w = e.source?.width || wave.width || 1080, h = e.source?.height || wave.height || 1350; if (!size.w) { setSize({ w, h }); shoot(w, h); } }} onError={() => end([])} />
        <View style={{ position: 'absolute', right: 10, bottom: 9, alignItems: 'flex-end' }}>
          {['LuKaWaves', wave.author.username ? '@' + wave.author.username : wave.author.name].map((x, n) => <T key={x} maxFontSizeMultiplier={1} weight="bold" size={n ? 11 : 13} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.65)', textShadowRadius: 3 }}>{x}</T>)}
        </View>
      </View>
    </View>
  );
}
