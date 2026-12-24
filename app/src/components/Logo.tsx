// The app's logo by itself: white on dark, black on light, or the colour it's given.
import { Image } from 'expo-image';
import { useSettings } from '../lib/settings';

export function Logo({ size, color, onReady }: { size: number; color?: string; onReady?: () => void }) {
  const { colors } = useSettings();
  return <Image source={require('../../assets/logo-mark.png')} tintColor={color || (colors.dark ? '#ffffff' : '#000000')} style={{ width: size, height: size }} contentFit="contain" priority="high" onLoad={onReady} onDisplay={onReady} />;
}
