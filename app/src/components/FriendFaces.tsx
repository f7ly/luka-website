// Over the name on a wave: up to three faces that drift gently. Yours first once you repost it, with your note over
// it; then the people you follow who reposted it (their note over them) or liked it (a heart).
// And the repost button beside it: the arrows turn round and a tick draws itself.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Animated, { cancelAnimation, Easing, FadeIn, FadeInUp, FadeOut, FadeOutUp, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { useAccount } from '../lib/account';
import type { Wave } from '../lib/waves';
import { Avatar, Glass, Icon, Press, T } from './ui';
import { NoteCard, Reposts, useMe } from './WaveRepost';

const SIZE = 46, STEP = 64, WIDE = 90, LOW = 15;
type One = { key: string; id: number; artistId?: number; name: string; avatar: string; what: 'repost' | 'like'; note?: string; mine?: boolean };

export function FriendFaces({ wave, active }: { wave: Wave; active: boolean }) {
  const { rtl } = useSettings();
  const { token } = useAccount();
  const me = useMe();
  const [note, setNote] = useState(false);
  const [list, setList] = useState(false);
  const theirs = (wave.repostedBy || []);
  const all: One[] = [
    ...(wave.reposted && token && !wave.mine ? [{ key: 'me', id: 0, name: me.name, avatar: me.avatar, what: 'repost' as const, note: wave.myNote || '', mine: true }] : []),
    ...theirs.map((p) => ({ ...p, key: 'p' + p.id, what: 'repost' as const })),
    ...(wave.likedBy || []).filter((p) => !theirs.some((x) => x.id === p.id)).map((p) => ({ ...p, key: 'p' + p.id, what: 'like' as const })),
  ].slice(0, 3);
  if (!all.length && !note && !list) return null;
  const said = all.some((p) => p.mine || p.note);
  // One with words over it takes more room.
  const from = all.map((_, i) => all.slice(0, i).reduce((x, p) => x + (p.mine || p.note ? WIDE : STEP), 0));
  return (
    <>
      <View pointerEvents="box-none" style={{ height: SIZE + LOW + 6 + (said ? 40 : 0), alignSelf: 'stretch' }}>
        {all.map((p, i) => (
          <Face key={p.key} one={p} at={i} from={from[i]} active={active} rtl={rtl}
            onPress={() => { if (p.mine) setNote(true); else if (p.what === 'repost') setList(true); else router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } }); }} />
        ))}
      </View>
      {note ? <NoteCard wave={wave} me={me} onClose={() => setNote(false)} /> : null}
      {list ? <Reposts wave={wave} me={me} onClose={() => setList(false)} /> : null}
    </>
  );
}

function Face({ one, at, from, active, rtl, onPress }: { one: One; at: number; from: number; active: boolean; rtl: boolean; onPress: () => void }) {
  const { t } = useSettings();
  // Its place in the row: the others make room when yours comes in.
  const x = useSharedValue(from); const y = useSharedValue(at % 2 ? LOW : 0);
  useEffect(() => { x.value = withSpring(from, { damping: 26, stiffness: 190 }); y.value = withSpring(at % 2 ? LOW : 0, { damping: 26, stiffness: 190 }); }, [at, from]); // eslint-disable-line react-hooks/exhaustive-deps
  // Drifting, each at its own pace, only on the wave being watched.
  const a = useSharedValue(0); const b = useSharedValue(0);
  useEffect(() => {
    // Yours comes in with one small hop and stays put.
    if (!active || one.mine) { cancelAnimation(a); cancelAnimation(b); return; }
    const sway = (ms: number) => withRepeat(withSequence(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }), withTiming(-1, { duration: ms, easing: Easing.inOut(Easing.sin) })), -1, true);
    a.value = withDelay(at * 250, sway(2300 + (one.id % 5) * 160)); b.value = withDelay(at * 400, sway(1700 + (one.id % 7) * 130));
    return () => { cancelAnimation(a); cancelAnimation(b); };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: (rtl ? -1 : 1) * x.value + a.value * 2 }, { translateY: -y.value + b.value * 2 }] as any }));
  const words = one.note || (one.mine ? t('addThought') : '');
  const side = rtl ? 'right' : 'left';
  return (
    <Animated.View style={[{ position: 'absolute', bottom: 3, [side]: 2, width: SIZE, height: SIZE, zIndex: words ? 3 : 1 } as any, place]}>
      <Animated.View entering={ZoomIn.duration(280).easing(Easing.out(Easing.back(1.25)))} exiting={ZoomOut.duration(140)} style={{ width: SIZE, height: SIZE }}>
        <Press haptic onPress={onPress} scaleTo={0.92} accessibilityLabel={one.mine ? t('addThought') : one.name + ' ' + t(one.what === 'like' ? 'likeWord' : 'repostWave')}>
          <Avatar name={one.name} uri={one.avatar || undefined} size={SIZE} />
          {one.what === 'like'
            ? <View style={{ position: 'absolute', [side === 'left' ? 'right' : 'left']: -6, bottom: -5 } as any}><Icon name="heart" size={22} color="#fe2c55" /></View>
            : <View style={{ position: 'absolute', [side === 'left' ? 'right' : 'left']: -6, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: '#7a3df0', alignItems: 'center', justifyContent: 'center' } as any}><Image source={require('../../assets/repost.png')} style={{ width: 16, height: 16 }} /></View>}
        </Press>
        {words ? (
          <Animated.View entering={FadeIn.delay(90).duration(200)} style={{ position: 'absolute', bottom: SIZE - 5, [side]: -2, width: 150, alignItems: rtl ? 'flex-end' : 'flex-start' } as any} pointerEvents="box-none">
            <Press onPress={onPress} scaleTo={0.95} style={{ maxWidth: WIDE - 6, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 16, backgroundColor: 'rgba(38,38,42,0.86)' }}>
              <T weight="medium" size={12.5} numberOfLines={2} style={{ color: one.note ? '#fff' : 'rgba(255,255,255,0.6)', textAlign: 'center', writingDirection: 'auto' as any }}>{words}</T>
            </Press>
            <View style={{ width: 7, height: 7, borderRadius: 4, marginHorizontal: 13, marginTop: -3, backgroundColor: 'rgba(38,38,42,0.86)' }} />
          </Animated.View>
        ) : null}
      </Animated.View>
    </Animated.View>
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
    <Press haptic onPress={onPress} scaleTo={0.88} accessibilityLabel={t(on ? 'removeRepost' : 'repostWave')} style={{ alignItems: 'center', width: 56, height: count ? 66 : 54 }}>
      <View style={{ width: 36, height: 36, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }}>
        <Animated.View style={[{ position: 'absolute', width: 36, height: 36 }, arrows]}><Image source={require('../../assets/repost.png')} style={{ width: 36, height: 36 }} /></Animated.View>
        <Animated.View style={[{ position: 'absolute', left: 0, height: 36, overflow: 'hidden' }, drawn]}><Image source={require('../../assets/repost-tick.png')} style={{ width: 36, height: 36 }} /></Animated.View>
      </View>
      {count ? <T weight="medium" size={13} numberOfLines={1} style={{ color: '#fff', marginTop: -1, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 2 }}>{count}</T> : null}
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
