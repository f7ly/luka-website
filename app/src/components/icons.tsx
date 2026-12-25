import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { lift, useOverPicture } from '../lib/onPicture';
import { useSettings } from '../lib/settings';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 24, color, flip }: { name: IconName; size?: number; color?: string; flip?: boolean }) {
  const { colors, rtl } = useSettings();
  const up = lift(useOverPicture(), color);
  return <Ionicons name={name} size={size} color={color ?? colors.text} style={flip && rtl ? [{ transform: [{ scaleX: -1 }] }, up] : up || undefined} />;
}
