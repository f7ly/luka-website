// Over the name on a wave: who reposted it among the people you follow, and you. And the repost button beside it: the
// arrows turn round and a tick draws itself.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Animated, { Easing, FadeInUp, FadeOutUp, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { useAccount } from '../lib/account';
import { apart } from '../lib/words';
import type { Wave } from '../lib/waves';
import { Avatar, Glass, Icon, Press, T } from './ui';
import { shadow } from './WaveActions';
import { NoteCard, Reposts, tookReposts, useMe } from './WaveRepost';

type One = { key: string; id: number; name: string; avatar: string; note?: string; mine?: boolean };
/** What the line says now: everyone together, or one person's words. */
type Turn = { key: string; faces: One[]; words: string; ask?: boolean; button?: 'repost' | 'pencil'; press: 'list' | 'note' | 'person' };
const FACE = 28, STEP = 24, TALL = 29, PAPER = '#f1f1f2';

/** Over the name: who among the people you follow reposted it ("Sara reposted", "2 reposted" once you do too), with a button
 *  to repost it yourself or put words to it. When there are words they take turns, fading into one another. */
export function FriendFaces({ wave, active, onRepost }: { wave: Wave; active: boolean; onRepost?: () => void }) {
  const { rtl, t } = useSettings();
  const { token } = useAccount();
  const me = useMe();
  const [note, setNote] = useState(false);
  const [list, setList] = useState(() => tookReposts(wave.id));
  const mine: One | null = wave.reposted && token && !wave.mine ? { key: 'me', id: 0, name: me.name, avatar: me.avatar, note: wave.myNote || '', mine: true } : null;
  const theirs: One[] = (wave.repostedBy || []).map((p) => ({ ...p, key: 'p' + p.id }));
  const all = [...theirs, ...(mine ? [mine] : [])];
  // On yours they float up over it instead.
  const loved: One[] = all.length || wave.mine ? [] : (wave.likedBy || []).map((p) => ({ ...p, key: 'l' + p.id }));
  const n = Math.max(theirs.length, wave.repostedCount || 0) + (mine ? 1 : 0);
  const turns: Turn[] = [];
  if (theirs.length) turns.push({ key: 'all', faces: [...theirs.slice(0, mine ? 2 : 3), ...(mine ? [mine] : [])], words: n > 1 ? t('nReposted', { n }) : t('oneReposted', { name: apart(theirs[0].name) }), button: mine ? 'pencil' : onRepost ? 'repost' : undefined, press: 'list' });
  for (const p of theirs) if (p.note) turns.push({ key: 'n' + p.key, faces: [p], words: p.note, press: 'list' });
  if (mine) turns.push({ key: 'mine', faces: [mine], words: mine.note || t('saySomething'), ask: !mine.note, press: 'note' });
  if (loved.length) turns.push({ key: 'loved', faces: loved.slice(0, 3), words: loved.length > 1 ? t('nLiked', { n: loved.length }) : t('oneLiked', { name: apart(loved[0].name) }), press: 'person' });

  // Taking turns, only while it's being watched.
  const [at, setAt] = useState(0);
  const p = useSharedValue(1);
  const keys = turns.map((x) => x.key).join();
  useEffect(() => { setAt(0); p.value = withTiming(1, { duration: 160 }); }, [wave.id, Boolean(mine)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!active || note || list || turns.length < 2) return;
    let swap: ReturnType<typeof setTimeout> | undefined;
    const id = setTimeout(() => {
      p.value = withTiming(0, { duration: 180 });
      swap = setTimeout(() => { setAt((x) => (x + 1) % turns.length); p.value = withTiming(1, { duration: 220 }); }, 190);
    }, turns[at % turns.length]?.key === 'all' ? 4700 : 3200);
    return () => { clearTimeout(id); if (swap) { clearTimeout(swap); p.value = withTiming(1, { duration: 120 }); } };
  }, [active, at, keys, note, list]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ opacity: p.value }));

  const now = turns[at % (turns.length || 1)];
  if (!now && !note && !list) return null;
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const start = rtl ? 'right' as const : 'left' as const;
  const person = (one: One) => { const x = [...(wave.repostedBy || []), ...(wave.likedBy || [])].find((y) => y.id === one.id); if (x) router.push({ pathname: '/wave-profile', params: x.artistId ? { kind: 'artist', id: String(x.artistId) } : { kind: 'person', id: String(x.id) } }); };
  const press = (x: Turn) => (x.press === 'note' ? setNote(true) : x.press === 'list' ? setList(true) : person(x.faces[0]));
  return (
    <>
      {now ? (
        <Animated.View style={[{ flexDirection: dir, alignItems: 'center', height: TALL, marginBottom: 4 }, look]}>
          <Press onPress={() => press(now)} hitSlop={6} scaleTo={0.96} accessibilityLabel={now.faces.map((f) => f.name).join(', ')} style={{ width: FACE + (now.faces.length - 1) * STEP, height: FACE }}>
            {now.faces.map((f, i) => (
              // Yours comes in from a dot as you repost it; each one is cut out of the one before.
              <Animated.View key={f.key} entering={f.mine && now.key === 'all' ? ZoomIn.duration(260).easing(Easing.out(Easing.back(1.3))) : undefined} style={{ position: 'absolute', top: i ? -1.5 : 0, [start]: i * STEP - (i ? 1.5 : 0), borderRadius: 16, borderWidth: i ? 1.5 : 0, borderColor: 'rgba(0,0,0,0.75)' }}><Avatar name={f.name} uri={f.avatar || undefined} size={FACE} /></Animated.View>
            ))}
          </Press>
          <Press haptic onPress={() => press(now)} scaleTo={0.96} accessibilityLabel={now.words} style={{ flexShrink: 1, height: TALL, borderRadius: TALL / 2, marginHorizontal: 4, paddingHorizontal: 11, flexDirection: dir, alignItems: 'center', gap: 5, backgroundColor: PAPER }}>
            <Image source={require('../../assets/bubble-tail.png')} tintColor={PAPER} style={{ position: 'absolute', bottom: -0.6, [start]: -1, width: 17, height: 8, transform: [{ scaleX: rtl ? -1 : 1 }] }} />
            {now.ask ? <Icon name="pencil" size={14} color="#111" /> : null}
            <T weight="medium" size={13.5} numberOfLines={1} style={{ flexShrink: 1, color: now.ask ? '#77777c' : '#111', lineHeight: 19 }}>{now.words}</T>
          </Press>
          {now.button ? (
            <Press haptic onPress={() => (now.button === 'pencil' ? setNote(true) : onRepost?.())} hitSlop={8} scaleTo={0.9} accessibilityLabel={t(now.button === 'pencil' ? 'saySomething' : 'repostWave')}
              style={{ width: 32, height: FACE, borderRadius: FACE / 2, borderWidth: 0.7, borderColor: 'rgba(255,255,255,0.28)', backgroundColor: 'rgba(28,28,30,0.82)', alignItems: 'center', justifyContent: 'center' }}>
              {now.button === 'pencil' ? <Icon name="pencil" size={14} color="#fff" /> : <Image source={require('../../assets/repost.png')} style={{ width: 18, height: 18, transform: [{ rotate: '90deg' }] }} />}
            </Press>
          ) : null}
        </Animated.View>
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
    <Press haptic onPress={onPress} scaleTo={0.88} accessibilityLabel={t(on ? 'removeRepost' : 'repostWave')} style={{ alignItems: 'center', width: 56, height: count ? 66 : 54 }}>
      <View style={[{ width: 36, height: 36 }, shadow]}>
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
