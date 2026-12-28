// A number that runs up to its value when it shows or changes (minutes listened, views, followers).
import { useEffect, useRef, useState } from 'react';
import type { TextStyle } from 'react-native';
import { T } from './ui';

export function Count({ value, format = (n) => n.toLocaleString('en-US'), ms = 700, known, ...rest }: { value: number; /** It stands there from the start; only a change rolls. */ known?: boolean; format?: (n: number) => string; ms?: number; size?: number; weight?: 'regular' | 'medium' | 'bold'; muted?: boolean; style?: TextStyle }) {
  const [shown, setShown] = useState(known ? value : 0);
  const from = useRef(known ? value : 0);
  useEffect(() => {
    const start = from.current; const began = Date.now();
    if (start === value) { setShown(value); return; }
    let frame = 0;
    const step = () => {
      const p = Math.min(1, (Date.now() - began) / ms); const e = 1 - Math.pow(1 - p, 4);
      const now = p === 1 ? value : Math.round(start + (value - start) * e);
      from.current = now; setShown(now);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return <T {...rest}>{format(shown)}</T>;
}
