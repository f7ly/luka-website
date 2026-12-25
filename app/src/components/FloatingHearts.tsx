// Hearts floating up from your story's Activity, like Instagram's: one for each like (a few at most),
// each drifting a little side to side as it rises and fades.
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { Avatar, Icon } from './ui';

const SHADES = ['#ffffff', '#e6e6ea', '#f6f6f8', '#d8d8de'];

function Heart({ i, height, face }: { i: number; height: number; face?: { name: string; avatar: string } }) {
  const { colors } = useSettings(); const p = useSharedValue(0); const shade = colors.theme ? colors.over : SHADES[i % SHADES.length];
  const drift = (i % 2 ? 1 : -1) * (10 + (i * 7) % 14);
  useEffect(() => { p.value = withDelay(i * 260, withTiming(1, { duration: 1900, easing: Easing.out(Easing.quad) })); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({
    opacity: p.value < 0.05 ? p.value * 20 : 1 - Math.max(0, (p.value - 0.55) / 0.45),
    transform: [
      { translateY: -height * p.value },
      { translateX: Math.sin(p.value * Math.PI * 2) * drift },
      { scale: 0.5 + 0.6 * Math.min(1, p.value * 3) },
      { rotate: drift * 0.6 * p.value + 'deg' },
    ] as any,
  }));
  return (
    <Animated.View style={[{ position: 'absolute', bottom: 0, left: 0 }, look]}>
      {face ? (
        // Who liked it, with a heart on their picture (like Instagram's).
        <View>
          <Avatar name={face.name} uri={face.avatar || undefined} size={30} />
          <View style={{ position: 'absolute', right: -5, bottom: -4, width: 17, height: 17, borderRadius: 9, backgroundColor: shade, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#000' }}>
            <Icon name="heart" size={9} color={colors.overText} />
          </View>
        </View>
      ) : <Icon name="heart" size={26} color={shade} />}
    </Animated.View>
  );
}

export function FloatingHearts({ count, height = 260, left, bottom, faces = [] }: { count: number; height?: number; left: number; bottom: number; faces?: { name: string; avatar: string }[] }) {
  const n = Math.min(8, Math.max(0, count));
  if (!n) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left, bottom, width: 30, height: 30 }}>
      {Array.from({ length: n }, (_, i) => <Heart key={i} i={i} height={height} face={i % 2 === 0 ? faces[(i / 2) % Math.max(1, faces.length)] : undefined} />)}
    </View>
  );
}
