// What the lists of people share (followers, following, friends, people to follow): the search, a row, a friend's card, and the shape of rows on their way.
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { activeLine, type Active } from '../lib/social';
import { handStories, type StoryGroup } from '../lib/stories';
import { SearchBox } from './kit';
import { StoryRing } from './StoryTray';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export type Face = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: any; owner?: boolean };

export function SearchPeople({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  const { t } = useSettings();
  return <SearchBox value={value} onChange={onChange} placeholder={t('searchPeopleHint')} style={{ marginHorizontal: 14, marginVertical: 8 }} />;
}

/** The name of a part of a list. */
export function PartName({ children, top = 17 }: { children: string; top?: number }) {
  const { rtl } = useSettings();
  return <T weight="bold" size={19} style={{ paddingHorizontal: 16, paddingTop: top, paddingBottom: 5, textAlign: rtl ? 'right' : 'left' }}>{children}</T>;
}

/** Someone in a list: the username, a line under it, and what's on the other side. With a story up, the ring opens it. */
export function PersonLine({ person: p, story, under, strong, end, onPress, onLongPress, size = 54, tall = 73 }: { person: Face; story?: StoryGroup; /** In place of the name. */ under?: string; /** The line under it is news. */ strong?: boolean; end?: ReactNode; onPress: () => void; onLongPress?: () => void; size?: number; tall?: number }) {
  const { colors, rtl } = useSettings();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const watch = () => { if (!story) return; handStories([story]); router.push({ pathname: '/story', params: { key: story.key, from: 'profile' } }); };
  const first = p.username || p.name; const second = under ?? (p.username ? p.name : '');
  return (
    <Press onPress={onPress} onLongPress={onLongPress} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 13, paddingHorizontal: 14, minHeight: tall, paddingVertical: 6 }}>
      {story ? <Press onPress={watch} hitSlop={4}><StoryRing uri={p.avatar} name={p.name} size={size} fresh={!story.allSeen} close={story.closeFriends} who={p.id} /></Press> : <StoryRing uri={p.avatar || undefined} name={p.name} size={size} fresh={false} none who={p.id} />}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="semi" size={16.5} numberOfLines={1} style={{ flexShrink: 1, ...side }}>{first}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={14} owner={p.owner} /> : null}</View>
        {second ? <T weight={strong ? 'semi' : undefined} size={14} numberOfLines={1} style={{ color: strong ? colors.text : colors.muted, ...side }}>{second}</T> : null}
      </View>
      {end}
    </Press>
  );
}

/** A friend: their picture and whether they're here, a message, and the camera. */
export function FriendCard({ person: p, story, active, news, follow, onPress, onLongPress }: { person: Face; story?: StoryGroup; active?: Active | null; /** New waves. */ news?: string; /** Not followed any more: this in place of Message. */ follow?: ReactNode; onPress: () => void; onLongPress: () => void }) {
  const { t, colors, rtl } = useSettings(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const [wide, setWide] = useState(200);
  const watch = () => { if (!story) return; handStories([story]); router.push({ pathname: '/story', params: { key: story.key, from: 'profile' } }); };
  const face = <StoryRing uri={p.avatar || undefined} name={p.name} size={82} fresh={Boolean(story && !story.allSeen)} close={story?.closeFriends} none={!story} here={Boolean(active?.now)} back={colors.raised} />;
  return (
    <Press onPress={onPress} onLongPress={onLongPress} scaleTo={0.98} style={{ flex: 1, borderRadius: 28, backgroundColor: colors.raised, paddingTop: 16, paddingHorizontal: 12, paddingBottom: 12, alignItems: 'center' }}>
      {story ? <Press onPress={watch}>{face}</Press> : face}
      <View style={{ maxWidth: '100%', flexDirection: dir, alignItems: 'center', gap: 4, marginTop: 9 }}><T weight="bold" size={17} numberOfLines={1} style={{ flexShrink: 1 }}>{p.username || p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={14} owner={p.owner} /> : null}</View>
      <T muted size={13.5} numberOfLines={1} style={{ marginTop: 1 }}>{activeLine(active, t) || news || p.name}</T>
      <View onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={{ alignSelf: 'stretch', flexDirection: dir, justifyContent: 'center', gap: 7, marginTop: 12 }}>
        {follow || <>
          <Press onPress={() => router.push({ pathname: '/chat', params: { id: String(p.id) } })} scaleTo={0.96} style={{ flex: 1, height: 42, borderRadius: 21, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.solid }}>
            {wide > 150 ? <Icon name="w-inbox" size={20} color={colors.solidText} /> : null}<T weight="bold" size={14.5} numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: colors.solidText }}>{t('message')}</T>
          </Press>
          <Press onPress={() => router.push({ pathname: '/story-create', params: { chat: String(p.id), name: p.name, face: p.avatar || '' } })} scaleTo={0.92} accessibilityLabel={t('cameraWord')} style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.dark ? '#2E3138' : '#fff' }}><Icon name="w-camera" size={21} /></Press>
        </>}
      </View>
    </Press>
  );
}

/** Two pictures, one over the other. */
export function TwoFaces({ people }: { people: { name: string; avatar: string }[] }) {
  const { colors } = useSettings();
  return <View style={{ flexDirection: 'row' }}>{people.slice(0, 2).map((p, i) => <View key={i} style={{ marginLeft: i ? -17 : 0, borderWidth: 3, borderColor: colors.raised, borderRadius: 24 }}><Avatar name={p.name} uri={p.avatar || undefined} size={36} /></View>)}</View>;
}

export function PeopleShapes({ rows = 9, button = true, cards }: { rows?: number; button?: boolean; /** Friends' cards. */ cards?: boolean }) {
  const { colors, rtl } = useSettings(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const p = useSharedValue(1);
  useEffect(() => { p.value = withRepeat(withTiming(0.45, { duration: 750, easing: Easing.inOut(Easing.quad) }), -1, true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: p.value }));
  const bar = (width: any, height: number) => <View style={{ width, height, borderRadius: height / 2, backgroundColor: colors.raised }} />;
  if (cards) return <Animated.View style={[look, { paddingHorizontal: 14, gap: 9 }]}>{[0, 1, 2].map((i) => <View key={i} style={{ flexDirection: 'row', gap: 9 }}>{[0, 1].map((j) => <View key={j} style={{ flex: 1, height: 210, borderRadius: 28, backgroundColor: colors.raised }} />)}</View>)}</Animated.View>;
  return (
    <Animated.View style={look}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: dir, alignItems: 'center', gap: 13, paddingHorizontal: 14, height: 73 }}>
          <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: colors.raised }} />
          <View style={{ flex: 1, gap: 9, alignItems: rtl ? 'flex-end' : 'flex-start' }}>{bar('55%', 12)}{bar('35%', 10)}</View>
          {button ? bar(92, 38) : null}
        </View>
      ))}
    </Animated.View>
  );
}
