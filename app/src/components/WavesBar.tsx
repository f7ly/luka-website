// The bar under Waves: Home, Friends, the big +, Inbox with what's waiting, and your profile.
// White on black, right under the video.
import { router } from 'expo-router';
import { View } from 'react-native';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { useUnread } from '../lib/social';
import { startWave } from '../lib/waveDraft';
import { useBadge } from '../lib/waves';
import { goWaves, tapWaves, useWavesPlace, useWavesTab } from '../lib/wavesNav';
import { Icon, Press, T } from './ui';

export const WAVES_BAR = 49;

export function WavesBar({ inset }: { inset: number }) {
  const { t, rtl } = useSettings();
  const account = useAccount();
  const tab = useWavesTab();
  const place = useWavesPlace();
  const home = place === 'feed' && tab !== 'friends', friends = place === 'feed' && tab === 'friends';
  // From the Inbox or your profile, Home and Friends only go back to where they were.
  const feed = (to: 'foryou' | 'friends') => { if (place !== 'feed') { goWaves('feed'); if ((to === 'friends') !== (tab === 'friends')) tapWaves(to); } else tapWaves(to); };
  const badge = useBadge();
  const unread = useUnread();
  const waiting = badge.activity + badge.requests + (Number(unread) || 0);
  const me = account.listener;
  const signIn = () => router.push('/account');
  const item = (key: string, icon: any, label: string, on: boolean, press: () => void, count = 0) => (
    <Press key={key} haptic onPress={press} scaleTo={0.88} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} style={{ flex: 1, height: WAVES_BAR, alignItems: 'center', paddingTop: 6, gap: 2 }}>
      <View>
        <Icon name={icon} size={24} color={on ? '#fff' : 'rgba(255,255,255,0.92)'} />
        {count > 0 ? (
          <View style={{ position: 'absolute', top: -5, left: 13, minWidth: 18, height: 17, borderRadius: 9, paddingHorizontal: 5, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" size={11} style={{ color: '#fff', lineHeight: 14 }}>{count > 99 ? '99+' : count}</T>
          </View>
        ) : null}
      </View>
      <T size={10.5} weight={on ? 'bold' : 'medium'} numberOfLines={1} style={{ color: on ? '#fff' : 'rgba(255,255,255,0.92)', textAlign: 'center' }}>{label}</T>
    </Press>
  );
  return (
    <View style={{ height: WAVES_BAR + inset, backgroundColor: '#000', flexDirection: rtl ? 'row-reverse' : 'row' }}>
      {item('home', home ? 'home' : 'home-outline', t('home'), home, () => feed('foryou'))}
      {item('friends', friends ? 'people' : 'people-outline', t('friends'), friends, () => feed('friends'))}
      <View style={{ flex: 1, alignItems: 'center', paddingTop: 10 }}>
        <Press haptic onPress={() => (me ? startWave(router.push) : signIn())} scaleTo={0.9} accessibilityLabel={t('postWave')} style={{ width: 46, height: 29 }}>
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 26, borderRadius: 9, backgroundColor: '#c9ced6' }} />
          <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 26, borderRadius: 9, backgroundColor: '#7d828b' }} />
          <View style={{ position: 'absolute', left: 4, right: 4, top: 0, bottom: 0, borderRadius: 8, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={23} color="#000" /></View>
        </Press>
      </View>
      {item('inbox', place === 'inbox' ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline', t('inboxWord'), place === 'inbox', () => (me ? goWaves('inbox') : signIn()), waiting)}
      {item('profile', place === 'profile' ? 'person' : 'person-outline', t('profile'), place === 'profile', () => (me ? goWaves('profile') : signIn()))}
    </View>
  );
}
