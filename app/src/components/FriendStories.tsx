// At the corner of Friends: your picture (your story, or a + to add one), then your friends' stories, new ones first.
import { router } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { inWaves, useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { useStories, type StoryGroup } from '../lib/stories';
import { StoryRing } from './StoryTray';
import { Avatar, Icon, Press } from './ui';

export function FriendStories() {
  const { t, colors } = useSettings();
  const { width } = useWindowDimensions();
  const account = useAccount();
  const stories = useStories();
  const me = account.listener;
  if (!me) return null;
  const mine = stories.find((g) => g.mine);
  const theirs = stories.filter((g) => !g.mine && !g.muted).sort((a, b) => Number(a.allSeen) - Number(b.allSeen)).slice(0, width < 390 ? 1 : 2);
  const face = account.asArtist && me.artist ? inWaves(me.artist) : me;
  const open = (g: StoryGroup) => router.push({ pathname: '/story', params: { key: g.key } });
  const add = () => router.push('/story-create');
  return (
    <View style={{ position: 'absolute', left: 15, top: 0, height: 30, flexDirection: 'row', alignItems: 'center', gap: 11 }}>
      <Press onPress={mine ? () => open(mine) : add} onLongPress={add} hitSlop={6} scaleTo={0.9} accessibilityLabel={t(mine ? 'yourStory' : 'addStory')}>
        {mine ? <StoryRing uri={face.avatar || undefined} name={face.name} size={28} fresh={!mine.allSeen} close={mine.closeFriends} /> : <Avatar name={face.name} uri={face.avatar || undefined} size={25} />}
        <View style={{ position: 'absolute', right: -3, bottom: -2, width: 13, height: 13, borderRadius: 7, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-plus-b" size={11} color={colors.solidText} /></View>
      </Press>
      {theirs.map((g) => <Press key={g.key} onPress={() => open(g)} hitSlop={4} scaleTo={0.9} accessibilityLabel={g.owner.name}><StoryRing uri={g.owner.avatar || undefined} name={g.owner.name} size={28} fresh={!g.allSeen} close={g.closeFriends} /></Press>)}
    </View>
  );
}
