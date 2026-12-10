// The pull-to-refresh wheel, drawn just under the page's top bar. The phone's own wheel sits at the
// very top of the page, under the status bar and the floating buttons, where it can't be seen; this
// one comes in as you pull (in the gap that opens above the page), and spins while it loads.
import { ActivityIndicator, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';

export function PullSpinner({ y, refreshing, top, light }: { y?: SharedValue<number>; refreshing: boolean; top: number; light?: boolean }) {
  const { colors } = useSettings();
  const style = useAnimatedStyle(() => {
    const pulled = y ? Math.max(0, -y.value) : 0;
    const shown = refreshing ? 1 : interpolate(pulled, [12, 64], [0, 1], Extrapolation.CLAMP);
    return { opacity: shown, transform: [{ translateY: Math.min(44, Math.max(0, (pulled - 38) / 2)) }, { scale: 0.75 + 0.25 * shown }] as any };
  }, [refreshing]);
  const dark = light || colors.dark;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top, left: 0, right: 0, alignItems: 'center', zIndex: 20 }, style]}>
      {/* Bare, like Instagram's: grey petals in the gap (white over a picture). */}
      <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator animating={refreshing} hidesWhenStopped={false} color={light ? '#fff' : dark ? '#a8a8a8' : '#8e8e8e'} />
      </View>
    </Animated.View>
  );
}
