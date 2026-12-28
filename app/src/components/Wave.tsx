// The waves between the two halves of a music page. One still picture of two whole waves, coloured by the page and pushed along so
// its crest is where the page wants it (the pictures have two spare lines above, so the crest is never under what stands over it): nothing is drawn again as the page scrolls. In Arabic the whole page is the other way round.
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSettings, Wearing } from '../lib/settings';
import { opposite } from '../lib/themes';

const LONG = 440; // from one crest to the next
export const WAVE = { tall: 102, up: 72, /** Halfway down it. */ middle: 51 };
const DOWN = require('../../assets/waves/down.webp'); const UP = require('../../assets/waves/up.webp');

/** From `color` above to the page below; `up`: from the page to `color`. */
export function Wave({ color, crest = 140, up }: { color: string; crest?: number; up?: boolean }) {
  const { rtl } = useSettings(); const { width } = useWindowDimensions();
  const tall = up ? WAVE.up : WAVE.tall; const from = (((crest % LONG) + LONG) % LONG) - LONG;
  const many = Math.ceil((width - from) / (LONG * 2));
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: tall, marginTop: up ? -2 : -1, marginBottom: up ? -1 : 0, overflow: 'hidden', transform: rtl ? [{ scaleX: -1 }] : undefined }}>
      {Array.from({ length: many }, (_, i) => <Image key={i} source={up ? UP : DOWN} tintColor={color} cachePolicy="memory" contentFit="fill" style={{ position: 'absolute', top: 0, left: from + i * LONG * 2, width: LONG * 2, height: tall }} />)}
    </View>
  );
}

/** A stretch of the page in the opposite colours, waves on both sides of it. */
export function Band({ children }: { children: ReactNode }) {
  const other = opposite(useSettings().colors);
  return (
    <View style={{ marginTop: 4 }}>
      <Wave up color={other.bg} crest={190} />
      <Wearing colors={other}><View style={{ backgroundColor: other.bg, paddingTop: 23, paddingBottom: 24 }}>{children}</View></Wearing>
      <Wave color={other.bg} crest={70} />
    </View>
  );
}
