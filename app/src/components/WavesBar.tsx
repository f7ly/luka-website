// The bar under Waves: a glass capsule floating over the page, with Home, Friends, the +, Inbox (with
// what's waiting) and your profile. A lighter oval sits behind the one you're on and slides between them.
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeOut, useAnimatedStyle, useSharedValue, withSpring, ZoomIn } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { useUnread } from '../lib/social';
import { startWave } from '../lib/waveDraft';
import { useBadge } from '../lib/waves';
import { goWaves, tapWaves, useFriendFaces, useWavesPlace, useWavesTab, type FriendFace } from '../lib/wavesNav';
import { Avatar, Glass, Icon, Press, T } from './ui';

const TALL = 60, SIDE = 18, OVAL = 73;
/** From the screen's bottom: where the bar begins to float, and where its top is. */
const under = (inset: number) => Math.max(10, inset - 16);
export const wavesBarTop = (inset: number) => under(inset) + TALL;

export function WavesBar({ inset }: { inset: number }) {
  const { t, rtl, colors } = useSettings();
  const account = useAccount();
  const tab = useWavesTab();
  const place = useWavesPlace(); const faces = useFriendFaces();
  const { width } = useWindowDimensions();
  const home = place === 'feed' && tab !== 'friends', friends = place === 'feed' && tab === 'friends';
  // Over the videos it's always dark; over the Inbox and your profile it follows the app.
  const dark = place === 'feed' || colors.dark;
  const ink = dark ? '#fff' : '#111';
  // From the Inbox or your profile, Home and Friends only go back to where they were.
  const feed = (to: 'foryou' | 'friends') => { if (place !== 'feed') { goWaves('feed'); if ((to === 'friends') !== (tab === 'friends')) tapWaves(to); } else tapWaves(to); };
  const badge = useBadge();
  const unread = useUnread();
  const waiting = badge.activity + badge.requests + badge.system.unread + (Number(unread) || 0);
  const me = account.listener;
  const signIn = () => router.push('/account');
  const wide = Math.min(width - SIDE * 2, 480), step = (wide - 12) / 5;
  const at = home ? 0 : friends ? 1 : place === 'inbox' ? 3 : 4;
  const spot = 6 + (rtl ? 4 - at : at) * step + (step - Math.min(OVAL, step)) / 2;
  const x = useSharedValue(spot);
  useEffect(() => { x.value = withSpring(spot, { damping: 19, stiffness: 210, mass: 0.8 }); }, [spot]); // eslint-disable-line react-hooks/exhaustive-deps
  // Something new since you last saw the bar: a red bubble over the Inbox says what, for a few seconds, then it's the number again.
  const kinds = badge.kinds;
  const news = ([['paper-plane', Number(unread) || 0], ['heart', kinds?.likes || 0], ['chatbubble', kinds?.comments || 0], ['person', (kinds?.followers || 0) + badge.requests]] as [any, number][]).filter(([, n]) => n > 0).slice(0, 3);
  const said = useRef(0); const [bubble, setBubble] = useState(false);
  const total = news.reduce((n, [, k]) => n + k, 0);
  useEffect(() => {
    const more = total > said.current; said.current = total;
    if (!total) { setBubble(false); return; }
    if (!more || place === 'inbox') return;
    setBubble(true);
    const id = setTimeout(() => setBubble(false), 5000);
    return () => clearTimeout(id);
  }, [total]); // eslint-disable-line react-hooks/exhaustive-deps
  const talks = bubble && place !== 'inbox' && news.length > 0;
  const wideAt = (width - wide) / 2 + 6 + (rtl ? 1 : 3) * step + step / 2;
  const oval = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const item = (key: string, icon: any, label: string, on: boolean, press: () => void, count = 0, faces: FriendFace[] = []) => (
    <Press key={key} haptic onPress={press} scaleTo={0.88} accessibilityRole="tab" accessibilityLabel={count ? `${label}, ${count}` : label} accessibilityState={{ selected: on }} style={{ width: step, height: TALL, alignItems: 'center', justifyContent: 'center' }}>
      <View>
        {faces.length && !on ? (
          // Two of your friends in place of the icon: something of theirs is there.
          <View style={{ flexDirection: 'row', height: 25, alignItems: 'center' }}>{faces.slice(0, 2).map((p, i) => <View key={p.id} style={{ marginLeft: i ? -8 : 0, borderRadius: 13, borderWidth: 1.5, borderColor: dark ? '#1c1c1e' : '#fff' }}><Avatar name={p.name} uri={p.avatar || undefined} size={22} /></View>)}</View>
        ) : <Icon name={icon} size={25} color={ink} />}
        {count > 0 ? (
          <View style={{ position: 'absolute', top: -7, left: 14, minWidth: 19, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" size={11.5} style={{ color: '#fff', lineHeight: 15 }}>{count > 99 ? '99+' : count}</T>
          </View>
        ) : null}
      </View>
    </Press>
  );
  return (
    <View pointerEvents="box-none" style={{ height: wavesBarTop(inset), alignItems: 'center' }}>
      <Glass radius={TALL / 2} interactive scheme={dark ? 'dark' : 'light'} intensity={55} style={{ width: wide, height: TALL }}>
        <View style={{ height: TALL, paddingHorizontal: 6, flexDirection: rtl ? 'row-reverse' : 'row', backgroundColor: dark ? 'rgba(28,28,30,0.55)' : 'rgba(255,255,255,0.35)' }}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 4, width: Math.min(OVAL, step), height: TALL - 8, borderRadius: (TALL - 8) / 2, backgroundColor: dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.09)' }, oval]} />
          {item('home', home ? 'home' : 'home-outline', t('home'), home, () => feed('foryou'))}
          {item('friends', friends ? 'people' : 'people-outline', t('friends'), friends, () => feed('friends'), 0, faces)}
          <View style={{ width: step, height: TALL, alignItems: 'center', justifyContent: 'center' }}>
            <Press haptic onPress={() => (me ? startWave(router.push) : signIn())} hitSlop={12} scaleTo={0.9} accessibilityLabel={t('postWave')} style={{ width: 40, height: 26 }}>
              <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 22, borderRadius: 8.5, backgroundColor: dark ? '#c9ced6' : '#5b6069' }} />
              <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 22, borderRadius: 8.5, backgroundColor: dark ? '#7d828b' : '#9aa0a8' }} />
              <View style={{ position: 'absolute', left: 3.5, right: 3.5, top: 0, bottom: 0, borderRadius: 7.5, backgroundColor: dark ? '#fff' : '#111', alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={21} color={dark ? '#000' : '#fff'} /></View>
            </Press>
          </View>
          {item('inbox', place === 'inbox' ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline', t('inboxWord'), place === 'inbox', () => (me ? goWaves('inbox') : signIn()), talks ? 0 : waiting)}
          {item('profile', place === 'profile' ? 'person' : 'person-outline', t('profile'), place === 'profile', () => (me ? goWaves('profile') : signIn()))}
        </View>
      </Glass>
      {talks ? (
        <Animated.View entering={ZoomIn.duration(200)} exiting={FadeOut.duration(180)} style={{ position: 'absolute', top: -44, left: wideAt - 70, width: 140, alignItems: 'center' }}>
          <Press onPress={() => goWaves('inbox')} accessibilityLabel={`${t('inboxWord')}, ${total}`} style={{ alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, height: 36, paddingHorizontal: 13, borderRadius: 11, backgroundColor: '#fe2c55' }}>
              {news.map(([icon, n]) => <View key={icon} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Icon name={icon} size={15} color="#fff" /><T weight="bold" size={14} style={{ color: '#fff' }}>{n > 99 ? '99+' : n}</T></View>)}
            </View>
            <View style={{ width: 11, height: 11, marginTop: -6, backgroundColor: '#fe2c55', transform: [{ rotate: '45deg' }], borderRadius: 2 }} />
          </Press>
        </Animated.View>
      ) : null}
    </View>
  );
}
