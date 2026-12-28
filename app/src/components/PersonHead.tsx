// The top of anyone else's profile: their name, @username and numbers at one side, the picture with its ring and note at the
// other. Over a background picture it comes down onto the end of it. The page and what stands in for it while a wave is still
// moving draw the same one, so nothing jumps when one takes the other's place.
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { useWindowDimensions, View } from 'react-native';
import type { Tied } from '../lib/affiliates';
import { useSettings } from '../lib/settings';
import { clear } from '../lib/themes';
import { short, type WaveAuthor } from '../lib/waves';
import { BIG_BOX, ProfilePicture, type FaceRing } from './StoryTray';
import { HandleLine, Icon, Press, T, VerifiedBadge } from './ui';

/** Where it starts, under the top of the screen: with a background picture, and without. How tall that picture is. */
export const headAt = (top: number, banner: boolean) => top + (banner ? 109 : 63);
export const bannerTall = (top: number) => top + 171;
/** The @username's line. A tap on it brings down when the account was made (`since`), and another puts it away. */
export function HandleTap({ children, since, label }: { children: ReactNode; since?: ReactNode; label?: string }) {
  const { rtl } = useSettings(); const [open, setOpen] = useState(false); const still = useReducedMotion(); const at = useSharedValue(0);
  useEffect(() => { at.value = withTiming(open ? 1 : 0, { duration: still ? 0 : 240, easing: Easing.out(Easing.cubic) }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const drop = useAnimatedStyle(() => ({ height: at.value * 24, opacity: at.value, transform: [{ translateY: (at.value - 1) * 7 }] }));
  if (!since) return <>{children}</>;
  return (
    <View style={{ maxWidth: '100%', alignItems: rtl ? 'flex-end' : 'flex-start' }}>
      <Press onPress={() => setOpen(!open)} hitSlop={{ top: 6, bottom: 8, left: 12, right: 24 }} scaleTo={0.97} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} style={{ maxWidth: '100%' }}>{children}</Press>
      <Animated.View pointerEvents={open ? 'auto' : 'none'} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} style={[{ overflow: 'hidden', alignItems: rtl ? 'flex-end' : 'flex-start' }, drop]}>{since}</Animated.View>
    </View>
  );
}
export type Numbers = { following: number; followers: number; likes: number };

export function PersonHead({ of, since, numbers, tied = 0, shut, locked, ring, turn, onDrawn, faceRef, note, onFace, onHold, faceLabel, onFollowing, onFollowers, onTied, onMain, onMark }: {
  of: WaveAuthor; /** Comes under the @username with a tap on it. */ since?: ReactNode; numbers: Numbers; /** Accounts that belong to it. */ tied?: number; /** Blocked: no numbers, and the picture is grey. */ shut?: boolean; locked?: boolean;
  ring: FaceRing; turn?: number; onDrawn?: () => void; faceRef?: Ref<any>; note?: ReactNode; onFace?: () => void; onHold?: () => void; faceLabel?: string;
  onFollowing?: () => void; onFollowers?: () => void; onTied?: () => void; /** A tap on the mark. */ onMark?: () => void; onMain?: (m: Tied) => void;
}) {
  const { t, rtl } = useSettings(); const { width } = useWindowDimensions(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const four = tied > 0 && !shut; const narrow = four && width < 390;
  const stat = (n: number, label: string, onPress?: () => void) => (
    <Press key={label} onPress={onPress} disabled={!onPress || shut} hitSlop={8} scaleTo={onPress ? 0.95 : 1} style={{ alignItems: rtl ? 'flex-end' : 'flex-start' }}>
      <T weight="bold" size={19} style={{ lineHeight: 23 }}>{n < 0 || shut ? '-' : short(n)}</T>
      <T muted size={narrow ? 13 : 14} numberOfLines={1} style={{ lineHeight: 18 }}>{label}</T>
    </Press>
  );
  return (
    <View style={{ flexDirection: dir, alignItems: 'center', gap: four ? 2 : 10, [rtl ? 'paddingRight' : 'paddingLeft']: 20, [rtl ? 'paddingLeft' : 'paddingRight']: 16 }}>
      <View style={{ flex: 1, minWidth: 0, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
        <View style={{ maxWidth: '100%', flexDirection: dir, alignItems: 'center', gap: 7 }}>
          {locked ? <Icon name="w-lock" size={23} /> : null}
          <T weight="bold" size={four ? 28 : 30} numberOfLines={1} accessibilityRole="header" style={{ flexShrink: 1, lineHeight: 38 }}>{of.name}</T>
          {of.verified ? <Press onPress={onMark} disabled={!onMark} hitSlop={12} scaleTo={0.9}><VerifiedBadge tone={of.verified} size={21} owner={of.owner} /></Press> : null}
        </View>
        <HandleTap key={of.id} since={since} label={'@' + (of.username || '')}><HandleLine username={of.username} labels={of.labels} of={of} onMain={onMain} size={15} strong /></HandleTap>
        <View style={{ flexDirection: dir, flexWrap: 'wrap', columnGap: narrow ? 8 : four ? 11 : 26, rowGap: 6, marginTop: 11, ...(four ? { [rtl ? 'marginLeft' : 'marginRight']: -7 } : {}) }}>
          {stat(numbers.following, t('followingTab'), onFollowing)}
          {stat(numbers.followers, t(numbers.followers === 1 ? 'followerOne' : 'followers'), onFollowers)}
          {four ? stat(tied, t(tied === 1 ? 'affiliateOne' : 'affiliatesWord'), onTied) : null}
          {stat(numbers.likes, t(numbers.likes === 1 ? 'likeOne' : 'likesWord'))}
        </View>
      </View>
      <View ref={faceRef} collapsable={false} style={{ width: BIG_BOX, height: BIG_BOX }}>
        <Press onPress={onFace} onLongPress={onHold} disabled={!onFace} scaleTo={0.96} accessibilityLabel={faceLabel}>
          <ProfilePicture big uri={of.avatar || undefined} name={of.name} ring={shut ? null : ring} who={shut || locked ? undefined : of.id} turn={turn} onDrawn={onDrawn} grey={shut} />
        </Press>
        {note ? <View pointerEvents="box-none" style={{ position: 'absolute', top: -15, left: -16, right: -16, alignItems: 'center' }}>{note}</View> : null}
      </View>
    </View>
  );
}

/** Over the background picture: a shade for the buttons, and its end going into the page's own colour. */
export function BannerFade() {
  const { colors } = useSettings(); const page = (a: number) => clear(colors.page, a);
  return (
    <>
      <LinearGradient colors={[page(0), page(0.72), page(1)]} locations={[0, 0.63, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: -1, height: '49%' }} />
      <LinearGradient colors={[colors.dark ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.4)', colors.dark ? 'rgba(0,0,0,0)' : 'rgba(255,255,255,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '42%' }} />
    </>
  );
}

/** Nothing to show here, and why: a sign in a ring, what it is, and what to do. */
export function PageNote({ icon, lock, title, more }: { icon?: any; lock?: boolean; title: string; more?: string }) {
  const { colors } = useSettings();
  return (
    <View style={{ alignItems: 'center', paddingTop: 60, paddingHorizontal: 40 }}>
      <View style={{ width: 74, height: 74, borderRadius: 37, borderWidth: 2, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' }}>{lock ? <Icon name="w-lock" size={36} /> : <Icon name={icon} size={34} />}</View>
      <T weight="bold" size={19} style={{ textAlign: 'center', marginTop: 15 }}>{title}</T>
      {more ? <T muted size={14.5} style={{ textAlign: 'center', marginTop: 5 }}>{more}</T> : null}
    </View>
  );
}
