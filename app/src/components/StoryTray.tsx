// The row of stories at the top of Home, like Instagram: yours first (with a + to add one), then the
// people and artists you follow — a coloured ring while there's something you haven't seen (green for
// a Close friends story), grey after; people you muted come last, faded.
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { loadStories, useStories, useStoryPosting, type StoryGroup } from '../lib/stories';
import { CLOSE_GREEN } from './StoryLayers';
import { Avatar, Icon, Press, T } from './ui';

export const STORY_RING = ['#f7b24a', '#ee5a6f', '#b34fd8'] as const;

/** A face with the story ring around it (coloured: something new; green: new for close friends; grey: all seen). */
export function StoryRing({ uri, name, size, fresh, close, children }: { uri?: string; name: string; size: number; fresh: boolean; close?: boolean; children?: React.ReactNode }) {
  const { colors } = useSettings();
  const ring = Math.max(2, Math.round(size * 0.045));
  const gap = Math.max(2, Math.round(size * 0.04));
  const inner = size - (ring + gap) * 2;
  const face = (
    <View style={{ width: size - ring * 2, height: size - ring * 2, borderRadius: size, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Avatar name={name} uri={uri} size={inner} />
    </View>
  );
  return (
    <View style={{ width: size, height: size }}>
      {fresh && close
        ? <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: CLOSE_GREEN, alignItems: 'center', justifyContent: 'center' }}>{face}</View>
        : fresh
        ? <LinearGradient colors={[...STORY_RING]} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>{face}</LinearGradient>
        : <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' }}>{face}</View>}
      {children}
    </View>
  );
}

export function StoryTray() {
  const account = useAccount();
  const { t, colors, rtl } = useSettings();
  const groups = useStories();
  const posting = useStoryPosting();
  useFocusEffect(useCallback(() => { loadStories(account.token); }, [account.token]));
  if (!account.listener) return null;
  const mine = groups.find((g) => g.mine);
  const others = groups.filter((g) => !g.mine);
  const me = account.asArtist && account.listener.artist ? { name: account.listener.artist.name, avatar: account.listener.artist.avatar } : { name: account.listener.name, avatar: account.listener.avatar };
  const open = (g: StoryGroup) => router.push({ pathname: '/story', params: { key: g.key } });
  const add = () => router.push('/story-create');
  const SIZE = 68;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 10 }}
      contentContainerStyle={{ paddingHorizontal: 12, gap: 12, flexDirection: rtl ? 'row-reverse' : 'row' }}>
      <View style={{ width: 74, alignItems: 'center', gap: 5 }}>
        <Press onPress={mine ? () => open(mine) : add} onLongPress={add} scaleTo={0.94} accessibilityLabel={t('yourStory')}>
          <StoryRing uri={me.avatar || undefined} name={me.name} size={SIZE} fresh={Boolean(mine)}>
            {posting === 'up' ? (
              <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: SIZE / 2, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator color="#fff" />
              </View>
            ) : null}
            <Press onPress={add} hitSlop={6} accessibilityLabel={t('addStory')}
              style={{ position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.accent, borderWidth: 2.5, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="add" size={15} color={colors.accentText} />
            </Press>
          </StoryRing>
        </Press>
        <T size={12} numberOfLines={1} muted={!mine} style={{ textAlign: 'center' }}>{posting === 'failed' ? t('storyFailed') : t('yourStory')}</T>
      </View>
      {others.map((g) => (
        <Press key={g.key} onPress={() => open(g)} scaleTo={0.94} style={{ width: 74, alignItems: 'center', gap: 5, opacity: g.muted ? 0.45 : 1 }} accessibilityLabel={g.owner.name}>
          <StoryRing uri={g.owner.avatar || undefined} name={g.owner.name} size={SIZE} fresh={!g.allSeen} close={g.closeFriends} />
          <T size={12} numberOfLines={1} muted={g.allSeen} style={{ textAlign: 'center', width: 74 }}>{g.owner.name}</T>
        </Press>
      ))}
    </ScrollView>
  );
}
