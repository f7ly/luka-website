// Beside the name of Friends: your picture (your story, or a + to add one), then your friends' stories, new ones first.
import { router } from 'expo-router';
import { View } from 'react-native';
import { inWaves, useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { useStories, type StoryGroup } from '../lib/stories';
import { OnEdge } from './FaceFrame';
import { StoryRing } from './StoryTray';
import { Icon, Press } from './ui';
import { RowScroll } from './WaveSheets';

const FACE = 42, RING = 48;
export function FriendStories() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const stories = useStories();
  const me = account.listener;
  if (!me) return null;
  const mine = stories.find((g) => g.mine);
  const theirs = stories.filter((g) => !g.mine && !g.muted).sort((a, b) => Number(a.allSeen) - Number(b.allSeen)).slice(0, 30);
  const face = account.asArtist && me.artist ? inWaves(me.artist) : me;
  const open = (g: StoryGroup) => router.push({ pathname: '/story', params: { key: g.key } });
  const add = () => router.push('/story-create');
  return (
    <RowScroll style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 9, paddingHorizontal: 3, height: 54 }}>
      <Press onPress={mine ? () => open(mine) : add} onLongPress={add} hitSlop={4} scaleTo={0.9} accessibilityLabel={t(mine ? 'yourStory' : 'addStory')}>
        <StoryRing uri={face.avatar || undefined} name={face.name} size={mine ? RING : FACE} fresh={Boolean(mine && !mine.allSeen)} close={mine?.closeFriends} none={!mine} who={me.id} />
        <View style={{ position: 'absolute', right: -3, bottom: -2 }}><OnEdge size={19} rim={2} color={colors.over} back="#000"><Icon name="w-plus-b" size={12} color={colors.overText} /></OnEdge></View>
      </Press>
      {theirs.map((g) => <Press key={g.key} onPress={() => open(g)} hitSlop={2} scaleTo={0.9} accessibilityLabel={g.owner.name}><StoryRing uri={g.owner.avatar || undefined} name={g.owner.name} size={RING} fresh={!g.allSeen} close={g.closeFriends} who={g.owner.id} /></Press>)}
    </RowScroll>
  );
}
