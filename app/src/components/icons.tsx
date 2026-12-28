import Ionicons from '@expo/vector-icons/Ionicons';
import createIconSet from '@expo/vector-icons/createIconSet';
import type { ComponentProps } from 'react';
import { GLYPHS, SAME } from '../lib/glyphs';
import { lift, useOverPicture } from '../lib/onPicture';
import { useSettings } from '../lib/settings';

/** A name from the older set, or one of the app's own family with `w-` before it (w-heart, w-heart-on): see lib/glyphs.ts. */
export type IconName = ComponentProps<typeof Ionicons>['name'] | `w-${string}`;

const Ours = createIconSet(GLYPHS, 'LukaIcons2', require('../../assets/icons/luka-icons.ttf'));
/** Loaded before the first page, so no icon comes in late. */
export const ICON_FONTS = { ...Ionicons.font, ...Ours.font };

export function Icon({ name, size = 24, color, flip }: { name: IconName; size?: number; color?: string; flip?: boolean }) {
  const { colors, rtl } = useSettings();
  const up = lift(useOverPicture(), color);
  const style = flip && rtl ? [{ transform: [{ scaleX: -1 }] }, up] : up || undefined;
  const own = name.startsWith('w-') ? name.slice(2) : SAME[name];
  if (own) return <Ours name={own} size={size} color={color ?? colors.text} style={style} />;
  return <Ionicons name={name as ComponentProps<typeof Ionicons>['name']} size={size} color={color ?? colors.text} style={style} />;
}
