// In a browser the picture is drawn right on the page.
import { useEffect, useRef } from 'react';
import { startSea, type Sea } from '../lib/seaDraw';
import type { SeaProps } from './SeaView';

export function SeaView({ look, light, width, playing, pictures, colours, onColours, onReady }: SeaProps) {
  const at = useRef<HTMLDivElement | null>(null); const sea = useRef<Sea | null>(null);
  const px = Math.round(393 * Math.min(3, Math.max(1.5, ((globalThis.devicePixelRatio || 1) * width) / 393)));
  useEffect(() => {
    const c = document.createElement('canvas'); c.width = px; c.height = Math.round((px * 300) / 393); c.style.cssText = 'display:block;width:100%;height:100%'; at.current?.appendChild(c);
    const s = startSea(c, look, light, () => onReady(true), onColours); sea.current = s; if (!s) onReady(false); else if (colours) s.colours(colours, true);
    return () => { s?.stop(); c.remove(); sea.current = null; };
  }, [look, light, px]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { sea.current?.play(playing); }, [playing, look, light, px]);
  const all = pictures.join(' ');
  useEffect(() => { if (all) sea.current?.faces(all.split(' ')); }, [all, look, light, px]);
  return <div ref={at} style={{ width, height: (width * 300) / 393, pointerEvents: 'none' }} />;
}
