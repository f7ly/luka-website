// The season's drawing, one still picture under a page that doesn't scroll with it. Drawn in one tone and coloured by the theme.
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSettings } from '../lib/settings';
import type { Palette } from '../lib/theme';
import { ART } from '../lib/themes';

const PICTURES: Record<string, number> = {
  ramadan: require('../../assets/themes/ramadan.webp'), eid: require('../../assets/themes/eid.webp'), national: require('../../assets/themes/national.webp'), founding: require('../../assets/themes/founding.webp'),
  winter: require('../../assets/themes/winter.webp'), rain: require('../../assets/themes/rain.webp'), desert: require('../../assets/themes/desert.webp'), sea: require('../../assets/themes/sea.webp'),
  moon: require('../../assets/themes/moon.webp'), stars: require('../../assets/themes/stars.webp'), palms: require('../../assets/themes/palms.webp'), roses: require('../../assets/themes/roses.webp'),
};

/** What these are about is in the sky: a small one shows that end. */
const SKY = ['moon', 'stars', 'rain', 'winter'];

export function Backdrop({ colors, small }: { colors: Palette; /** On a card, where it doesn't all fit. */ small?: boolean }) {
  const picture = PICTURES[colors.art];
  if (!picture) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Image source={picture} tintColor={colors.artColor} contentFit="cover" contentPosition={small && SKY.includes(colors.art) ? 'top' : 'bottom'} cachePolicy="memory" style={{ flex: 1, opacity: ART }} />
    </View>
  );
}

/** Wraps a screen of the app: its ground, the drawing, then the page. Screens with a ground of their own (videos, stories, the player) are left as they are. */
export function Ground({ children, own }: { children: ReactNode; /** It has its own ground. */ own?: boolean }) {
  const { colors } = useSettings();
  return <View style={{ flex: 1, backgroundColor: own ? undefined : colors.bg }}>{own ? null : <Backdrop colors={colors} />}{children}</View>;
}
