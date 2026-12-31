// The bar under Waves: Home, Friends, the +, Inbox (with a dot while something waits) and your profile; and
// Studio after it, for LuKaWaves and its partners alone.
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { usePartner } from '../lib/panel';
import { useSettings } from '../lib/settings';
import { useUnread } from '../lib/social';
import { startWave } from '../lib/waveDraft';
import { useBadge } from '../lib/waves';
import { whoNow } from '../lib/who';
import { goWaves, tapWaves, useWavesPlace, useWavesTab } from '../lib/wavesNav';
import { barTop, BottomBar, type BarItem } from './BottomBar';
import { Icon, Press, T } from './ui';

export const wavesBarTop = barTop;

export function WavesBar({ inset, on }: { inset: number; /** Drawn over a page that isn't the one Waves is on: that page's place. */ on?: 'profile' }) {
  const { t, colors } = useSettings();
  const account = useAccount(); const partner = usePartner();
  const tab = useWavesTab();
  const now = useWavesPlace(); const place = on || now;
  const home = place === 'feed' && tab !== 'friends', friends = place === 'feed' && tab === 'friends';
  // Over the videos it's always dark; over the Inbox and your profile it follows the app.
  const dark = place === 'feed' || colors.dark;
  // From the Inbox or your profile, Home and Friends only go back to where they were.
  const feed = (to: 'foryou' | 'friends') => { if (place !== 'feed') { goWaves('feed'); if ((to === 'friends') !== (tab === 'friends')) tapWaves(to); } else tapWaves(to); };
  const badge = useBadge();
  const unread = useUnread();
  const me = account.listener;
  // (Drawn for an account that's still coming in: what's waiting is the other one's.)
  const ours = !me || me.id === whoNow();
  const waiting = ours ? badge.activity + badge.requests + badge.system.unread + (Number(unread) || 0) : 0;
  const signIn = () => router.push('/account');
  // Something new since you last saw the bar: a bubble over the Inbox says what, for a few seconds, then it's the dot again.
  const kinds = badge.kinds;
  const news = ([['paper-plane', Number(unread) || 0], ['heart', kinds?.likes || 0], ['chatbubble', kinds?.comments || 0], ['person', (kinds?.followers || 0) + badge.requests]] as [any, number][]).filter(([, n]) => ours && n > 0).slice(0, 3);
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
  const say = dark ? colors.over : colors.solid; const sayInk = dark ? colors.overText : colors.solidText;
  return (
    <BottomBar live inset={inset} dark={place === 'feed'} film={place === 'feed'} fade={place !== 'feed'} plus={{ label: t('postWave'), onPress: () => (me ? startWave(router.push) : signIn()) }} items={[
      { key: 'home', icon: 'w-home', iconOn: 'w-home-on', label: t('home'), on: home, onPress: () => feed('foryou') },
      { key: 'friends', icon: 'w-people', iconOn: 'w-people-on', label: t('friends'), on: friends, onPress: () => feed('friends') },
      { key: 'inbox', icon: 'w-inbox', iconOn: 'w-inbox-on', label: waiting ? `${t('inboxWord')}, ${waiting}` : t('inboxWord'), on: place === 'inbox', onPress: () => (me ? goWaves('inbox') : signIn()), dot: waiting > 0 },
      { key: 'profile', icon: 'w-person', iconOn: 'w-person-on', label: t('profile'), on: place === 'profile', onPress: () => (me ? goWaves('profile') : signIn()) },
      ...(partner ? [{ key: 'studio', icon: 'w-grid', iconOn: 'w-grid-on', label: t('studioTab'), on: false, onPress: () => router.push('/panel') } as BarItem] : []),
    ]}>
      {(middle) => (talks ? (
        <Animated.View entering={ZoomIn.duration(200)} exiting={FadeOut.duration(180)} style={{ position: 'absolute', top: -44, left: middle(2) - 70, width: 140, alignItems: 'center' }}>
          <Press onPress={() => goWaves('inbox')} accessibilityLabel={`${t('inboxWord')}, ${total}`} style={{ alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: say }}>
              {news.map(([icon, n]) => <View key={icon} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Icon name={icon} size={16} color={sayInk} /><T weight="bold" size={14} style={{ color: sayInk }}>{n > 99 ? '99+' : n}</T></View>)}
            </View>
            <View style={{ width: 11, height: 11, marginTop: -6, backgroundColor: say, transform: [{ rotate: '45deg' }], borderRadius: 2 }} />
          </Press>
        </Animated.View>
      ) : null)}
    </BottomBar>
  );
}
