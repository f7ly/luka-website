// What the lists of people share (followers, following, follow requests): the search, a row, and the shape of rows on their way.
import { router } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { handStories, type StoryGroup } from '../lib/stories';
import { StoryRing } from './StoryTray';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export type Face = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: any; owner?: boolean };

export function SearchPeople({ value, onChange, off }: { value: string; onChange: (q: string) => void; off?: boolean }) {
  const { t, colors, font, rtl } = useSettings();
  return (
    <View pointerEvents={off ? 'none' : 'auto'} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 8, marginBottom: 6, height: 42, paddingHorizontal: 14, borderRadius: 21, backgroundColor: colors.raised, opacity: off ? 0.5 : 1 }}>
      <Icon name="search" size={17} color={colors.muted} />
      <TextInput value={value} onChangeText={onChange} placeholder={t('searchPeopleHint')} placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" style={{ flex: 1, color: colors.text, ...font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left', outlineStyle: 'none' } as any} />
    </View>
  );
}

/** Someone in a list: the username, the name under it, and what's on the other side. With a story up, the ring opens it. */
export function PersonLine({ person: p, story, under, extra, end, onPress }: { person: Face; story?: StoryGroup; /** In place of the name. */ under?: string; extra?: ReactNode; end?: ReactNode; onPress: () => void }) {
  const { colors, rtl } = useSettings();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const watch = () => { if (!story) return; handStories([story]); router.push({ pathname: '/story', params: { key: story.key, from: 'profile' } }); };
  const first = p.username || p.name; const second = under ?? (p.username ? p.name : '');
  return (
    <Press onPress={onPress} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 72 }}>
      {story ? <Press onPress={watch} hitSlop={4}><StoryRing uri={p.avatar} name={p.name} size={60} fresh={!story.allSeen} close={story.closeFriends} who={p.id} /></Press> : <View style={{ width: 60, alignItems: 'center' }}><Avatar name={p.name} uri={p.avatar || undefined} size={54} /></View>}
      <View style={{ flex: 1, gap: 1 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={14.5} numberOfLines={1} style={{ flexShrink: 1, ...side }}>{first}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} owner={p.owner} /> : null}</View>
        {second ? <T size={13.5} numberOfLines={1} style={{ color: colors.muted, ...side }}>{second}</T> : null}
        {extra}
      </View>
      {end}
    </Press>
  );
}

/** A button beside someone. */
export function RowButton({ label, onPress, main, off }: { label: string; onPress: () => void; main?: boolean; off?: boolean }) {
  const { colors } = useSettings();
  return <Press haptic={main} onPress={onPress} disabled={off} scaleTo={0.95} style={{ height: 34, minWidth: 84, paddingHorizontal: 13, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? colors.brand : colors.raised, opacity: off ? 0.45 : 1 }}><T weight="bold" size={13.5} numberOfLines={1} style={main ? { color: colors.brandText } : undefined}>{label}</T></Press>;
}

/** Two pictures, one over the other. */
export function TwoFaces({ people }: { people: { name: string; avatar: string }[] }) {
  const { colors } = useSettings();
  const [a, b] = people;
  if (!b) return <View style={{ width: 60, alignItems: 'center' }}>{a ? <Avatar name={a.name} uri={a.avatar || undefined} size={50} /> : null}</View>;
  return (
    <View style={{ width: 60, height: 54 }}>
      <View style={{ position: 'absolute', left: 3, top: 1 }}><Avatar name={a.name} uri={a.avatar || undefined} size={38} /></View>
      <View style={{ position: 'absolute', right: 1, bottom: 0, borderWidth: 2.5, borderColor: colors.bg, borderRadius: 24 }}><Avatar name={b.name} uri={b.avatar || undefined} size={38} /></View>
    </View>
  );
}

export function PeopleShapes({ rows = 9, button = true }: { rows?: number; button?: boolean }) {
  const { colors, rtl } = useSettings();
  const p = useSharedValue(1);
  useEffect(() => { p.value = withRepeat(withTiming(0.45, { duration: 750, easing: Easing.inOut(Easing.quad) }), -1, true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: p.value }));
  const bar = (width: any, height: number) => <View style={{ width, height, borderRadius: 4, backgroundColor: colors.raised }} />;
  return (
    <Animated.View style={look}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, height: 72 }}>
          <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.raised }} />
          <View style={{ flex: 1, gap: 8, alignItems: rtl ? 'flex-end' : 'flex-start' }}>{bar('88%', 10)}{bar('45%', 10)}</View>
          {button ? <View style={{ width: 96, height: 32, borderRadius: 6, backgroundColor: colors.raised }} /> : null}
        </View>
      ))}
    </Animated.View>
  );
}
