// A song sent in a chat, like a record in its sleeve: the cover with its name on it, and the record
// peeking out beside it (turning while it plays). A tap plays it right here in the chat; leaving the
// chat, or the app, stops it.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useId } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useCatalog } from '../lib/catalog';
import { stopChatSong, tapChatSong, useChatSong } from '../lib/chatSong';
import { usePlayer } from '../lib/player';
import { Icon, Press, smallCover, T } from './ui';

const SIDE = 164, DISC = 158, OUT = 80;

export function ChatSong({ id, onLong }: { id: number | null; onLong?: () => void }) {
  const catalog = useCatalog();
  const player = usePlayer();
  const x = id ? catalog.byId(id) : undefined;
  const key = useId(); const here = useChatSong(); const on = here.key === key && here.on;
  useFocusEffect(useCallback(() => stopChatSong, []));
  // The music itself was started from somewhere else: this one gives way.
  useEffect(() => { if (player.playing) stopChatSong(); }, [player.playing]);
  const turn = useSharedValue(0);
  useEffect(() => {
    if (on) turn.value = withRepeat(withTiming(turn.value + 360, { duration: 5200, easing: Easing.linear }), -1);
    else { cancelAnimation(turn); turn.value = turn.value % 360; }
    return () => cancelAnimation(turn);
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  if (!x) return null;
  const by = catalog.artistOf(x).name;
  const cover = smallCover(x.cover);
  return (
    <Press onPress={() => { if (!x.audioUrl) return; if (!on && player.playing) player.hush(); tapChatSong(key, x.audioUrl); }} onLongPress={onLong} delayLongPress={350} scaleTo={0.97} accessibilityLabel={x.title + ' · ' + by}
      style={{ width: SIDE + OUT, height: SIDE }}>
      <Animated.View style={[{ position: 'absolute', left: SIDE + OUT - DISC, top: (SIDE - DISC) / 2, width: DISC, height: DISC, borderRadius: DISC / 2, backgroundColor: '#0c0c0d', borderWidth: 1, borderColor: '#2a2a2c', alignItems: 'center', justifyContent: 'center' }, spin]}>
        {[142, 126, 110, 94].map((d) => <View key={d} style={{ position: 'absolute', width: d, height: d, borderRadius: d / 2, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }} />)}
        <LinearGradient colors={['rgba(255,255,255,0.16)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0.12)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', width: DISC - 2, height: DISC - 2, borderRadius: DISC / 2 }} />
        <Image source={{ uri: cover }} style={{ width: 70, height: 70, borderRadius: 35, backgroundColor: '#333' }} contentFit="cover" />
        <View style={{ position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: '#0c0c0d' }} />
      </Animated.View>
      <View style={{ width: SIDE, height: SIDE, borderRadius: 10, overflow: 'hidden', backgroundColor: '#222' }}>
        <Image source={{ uri: x.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" />
        <LinearGradient colors={['rgba(0,0,0,0.3)', 'rgba(0,0,0,0)']} locations={[0, 0.4]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <View style={{ position: 'absolute', top: 11, left: 11 }}><Icon name={on ? 'pause' : 'play'} size={21} color="#fff" /></View>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: SIDE * 0.6, justifyContent: 'flex-end', paddingHorizontal: 12, paddingBottom: 11, gap: 2 }}>
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.72)']} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
          <T weight="bold" size={13.5} numberOfLines={1} style={{ color: '#fff', textAlign: 'left' }}>{x.title}</T>
          <T weight="medium" size={12.5} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)', textAlign: 'left' }}>{by}</T>
        </View>
      </View>
    </Press>
  );
}
