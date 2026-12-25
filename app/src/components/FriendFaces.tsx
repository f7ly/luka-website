// Over the name on a wave: who reposted it among the people you follow, and you. And the repost button beside it: the
// arrows turn round and a tick draws itself.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Animated, { Easing, FadeInUp, FadeOutUp, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { useAccount } from '../lib/account';
import { apart } from '../lib/words';
import type { Wave } from '../lib/waves';
import { Avatar, Glass, Icon, Press, T } from './ui';
import { shadow } from './WaveActions';
import { NoteCard, Reposts, tookReposts, useMe } from './WaveRepost';

type One = { key: string; id: number; name: string; avatar: string; note?: string; mine?: boolean };

/** Over the name: the words someone you follow (or you) put with their repost, in a bubble by their picture, and under it
 *  who reposted it. When there are several words they take turns, fading into one another. */
export function FriendFaces({ wave, active }: { wave: Wave; active: boolean }) {
  const { rtl, t } = useSettings();
  const { token } = useAccount();
  const me = useMe();
  const [note, setNote] = useState(false);
  const [list, setList] = useState(() => tookReposts(wave.id));
  const mine: One | null = wave.reposted && token && !wave.mine ? { key: 'me', id: 0, name: me.name, avatar: me.avatar, note: wave.myNote || '', mine: true } : null;
  const theirs: One[] = (wave.repostedBy || []).map((p) => ({ ...p, key: 'p' + p.id }));
  // On yours they float up over it instead.
  const loved: One[] = theirs.length || mine || wave.mine ? [] : (wave.likedBy || []).map((p) => ({ ...p, key: 'l' + p.id }));
  const n = Math.max(theirs.length, wave.repostedCount || 0);
  // Yours first; without any, a place to say something.
  const said: One[] = [...(mine ? [mine] : []), ...theirs.filter((p) => p.note)];
  const faces = loved.length ? loved.slice(0, 3) : [...(mine ? [mine] : []), ...theirs].slice(0, 3);
  const words = loved.length ? (loved.length > 1 ? t('nLiked', { n: loved.length }) : t('oneLiked', { name: apart(loved[0].name) }))
    : mine ? (!n ? t('youRepostedToo') : n > 1 ? t('youAndNReposted', { n }) : t('youAndOneReposted', { name: apart(theirs[0]?.name || '') }))
    : n > 1 ? t('nReposted', { n }) : theirs.length ? t('oneReposted', { name: apart(theirs[0].name) }) : '';

  // Taking turns, only while it's being watched.
  const [at, setAt] = useState(0);
  const p = useSharedValue(1);
  const keys = said.map((x) => x.key + x.note).join();
  useEffect(() => { setAt(0); p.value = withTiming(1, { duration: 160 }); }, [wave.id, Boolean(mine)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!active || note || list || said.length < 2) return;
    let swap: ReturnType<typeof setTimeout> | undefined;
    const id = setTimeout(() => {
      p.value = withTiming(0, { duration: 180 });
      swap = setTimeout(() => { setAt((x) => (x + 1) % said.length); p.value = withTiming(1, { duration: 220 }); }, 190);
    }, 3600);
    return () => { clearTimeout(id); if (swap) { clearTimeout(swap); p.value = withTiming(1, { duration: 120 }); } };
  }, [active, at, keys, note, list]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: p.value }));

  const now = said[at % (said.length || 1)];
  if (!words && !note && !list) return null;
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const start = rtl ? 'marginRight' as const : 'marginLeft' as const;
  const person = (one: One) => { const x = (wave.likedBy || []).find((y) => y.id === one.id); if (x) router.push({ pathname: '/wave-profile', params: x.artistId ? { kind: 'artist', id: String(x.artistId) } : { kind: 'person', id: String(x.id) } }); };
  return (
    <>
      {now ? (
        <Animated.View style={[{ flexDirection: dir, alignItems: 'flex-end', gap: 8, marginBottom: 8 }, look]}>
          <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#fff', overflow: 'hidden' }}><Avatar name={now.name} uri={now.avatar || undefined} size={28} /></View>
          <Press haptic onPress={() => (now.mine ? setNote(true) : setList(true))} scaleTo={0.96} accessibilityLabel={now.note || t('saySomething')} style={{ flexShrink: 1, flexDirection: dir, alignItems: 'center', gap: 6, borderRadius: 18, [rtl ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: 5, backgroundColor: 'rgba(18,19,23,0.86)', paddingHorizontal: 14, paddingVertical: 8 }}>
            {now.note ? null : <Icon name="w-pen" size={16} color="rgba(255,255,255,0.7)" />}
            <T weight="medium" size={15.5} numberOfLines={2} style={{ flexShrink: 1, color: now.note ? '#fff' : 'rgba(255,255,255,0.7)', lineHeight: 21, writingDirection: 'auto' as any }}>{now.note || t('saySomething')}</T>
          </Press>
        </Animated.View>
      ) : null}
      {words ? (
        <Press onPress={() => (loved.length ? person(loved[0]) : setList(true))} hitSlop={6} scaleTo={0.97} accessibilityLabel={words} style={{ flexDirection: dir, alignItems: 'center', alignSelf: rtl ? 'flex-end' : 'flex-start', gap: 7, height: 20, marginBottom: 10 }}>
          <View style={{ flexDirection: dir }}>{faces.map((f, i) => <View key={f.key} style={{ [start]: i ? -8 : 0, zIndex: 3 - i }}><Avatar name={f.name} uri={f.avatar || undefined} size={20} /></View>)}</View>
          <T weight="semi" size={13.5} numberOfLines={1} style={{ flexShrink: 1, color: '#fff' }}>{words}</T>
        </Press>
      ) : null}
      {note ? <NoteCard wave={wave} me={me} onClose={() => setNote(false)} /> : null}
      {list ? <Reposts wave={wave} me={me} onClose={() => setList(false)} /> : null}
    </>
  );
}

/** Two arrows chasing each other; on, they turn half round and a tick is drawn in the middle. Off, they turn back. */
export function RepostButton({ on, count, onPress }: { on?: boolean; count?: string; onPress: () => void }) {
  const { t } = useSettings();
  const turn = useSharedValue(on ? 1 : 0); const tick = useSharedValue(on ? 1 : 0); const squeeze = useSharedValue(1);
  const [first, setFirst] = useState(true);
  useEffect(() => {
    if (first) { setFirst(false); return; }
    turn.value = withTiming(on ? 1 : 0, { duration: 380, easing: Easing.bezier(0.3, 0.1, 0.2, 1) });
    tick.value = on ? withDelay(150, withTiming(1, { duration: 230, easing: Easing.out(Easing.quad) })) : withTiming(0, { duration: 110 });
    squeeze.value = withSequence(withTiming(0.84, { duration: 130 }), withSpring(1, { damping: 9, stiffness: 240 }));
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const arrows = useAnimatedStyle(() => ({ transform: [{ rotate: turn.value * 180 + 'deg' }, { scale: squeeze.value }] as any }));
  const drawn = useAnimatedStyle(() => ({ width: 36 * tick.value, opacity: tick.value > 0.02 ? 1 : 0 }));
  return (
    <Press haptic onPress={onPress} scaleTo={0.88} accessibilityLabel={t(on ? 'removeRepost' : 'repostWave')} style={{ alignItems: 'center', width: 68, height: 64 }}>
      <View style={[{ width: 36, height: 37 }, shadow]}>
        <Animated.View style={[{ position: 'absolute', width: 36, height: 36 }, arrows]}><Image source={require('../../assets/repost.png')} style={{ width: 36, height: 36 }} /></Animated.View>
        <Animated.View style={[{ position: 'absolute', left: 0, height: 36, overflow: 'hidden' }, drawn]}><Image source={require('../../assets/repost-tick.png')} style={{ width: 36, height: 36 }} /></Animated.View>
      </View>
      {count ? <T weight="semi" size={13} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: '#fff', lineHeight: 17, marginTop: 1, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 2 }}>{count}</T> : null}
    </Press>
  );
}

/** "Reposted · Undo", up top for a few seconds. */
export function RepostedBar({ top, onUndo }: { top: number; onUndo: () => void }) {
  const { t, rtl } = useSettings();
  return (
    <Animated.View entering={FadeInUp.duration(260)} exiting={FadeOutUp.duration(200)} style={{ position: 'absolute', top, left: 12, right: 12, zIndex: 20 }}>
      <Glass radius={22} scheme="dark" light style={{ height: 48 }}>
        <View style={{ height: 48, paddingHorizontal: 16, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 10 }}>
          <Image source={require('../../assets/repost.png')} style={{ width: 22, height: 22 }} />
          <T weight="bold" size={14.5} style={{ color: '#fff', flex: 1, textAlign: rtl ? 'right' : 'left' }}>{t('repostedToast')}</T>
          <Press onPress={onUndo} hitSlop={12} accessibilityLabel={t('undo')}><T weight="bold" size={14.5} style={{ color: '#fff' }}>{t('undo')}</T></Press>
        </View>
      </Glass>
    </Animated.View>
  );
}
