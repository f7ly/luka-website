// The first time in: four short pages on what's here, then never again. Only for an account just made on this phone.
import { ClockOver } from '../lib/clock';
import { useEffect, useState } from 'react';
import { Modal, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import AsyncStorage from '../lib/storage';
import { Icon, Press, T } from './ui';

const KEY = 'luka.tour';
export const tourNext = () => AsyncStorage.setItem(KEY, '1').catch(() => {});
const PAGES = [['musical-notes', 'tourSongs', 'tourSongsSaid'], ['play-circle', 'tourWaves', 'tourWavesSaid'], ['chatbubbles', 'tourChats', 'tourChatsSaid'], ['person-circle', 'tourYou', 'tourYouSaid']] as const;
export function Tour() {
  const { t, colors } = useSettings(); const { listener } = useAccount(); const insets = useSafeAreaInsets(); const { width } = useWindowDimensions();
  const [at, setAt] = useState(-1);
  useEffect(() => { if (!listener) return; const id = setTimeout(() => { AsyncStorage.getItem(KEY).then((v) => { if (v === '1') { AsyncStorage.removeItem(KEY).catch(() => {}); setAt(0); } }).catch(() => {}); }, 900); return () => clearTimeout(id); }, [listener?.id]);
  if (at < 0) return null;
  const [icon, title, said] = PAGES[at]; const last = at === PAGES.length - 1;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => setAt(-1)}><ClockOver dark={colors.dark} />
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 22, paddingHorizontal: 28 }}>
        <Press onPress={() => setAt(-1)} hitSlop={10} style={{ alignSelf: 'flex-end', height: 40, justifyContent: 'center' }}><T muted weight="bold" size={15}>{t('skipWord')}</T></Press>
        <Animated.View key={at} entering={at ? SlideInRight.duration(240) : FadeIn} exiting={FadeOut.duration(120)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 }}>
          <View style={{ width: Math.min(150, width * 0.4), aspectRatio: 1, borderRadius: 100, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon as any} size={66} color={colors.solidText} /></View>
          <T weight="bold" size={25} style={{ textAlign: 'center' }}>{t(title)}</T>
          <T muted size={16} style={{ textAlign: 'center', lineHeight: 25, maxWidth: 320 }}>{t(said)}</T>
        </Animated.View>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 7, marginBottom: 20 }}>{PAGES.map((_, i) => <View key={i} style={{ width: i === at ? 20 : 7, height: 7, borderRadius: 4, backgroundColor: i === at ? colors.solid : colors.faint }} />)}</View>
        <Press haptic onPress={() => setAt(last ? -1 : at + 1)} scaleTo={0.97} style={{ height: 52, borderRadius: 26, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={16} style={{ color: colors.solidText }}>{t(last ? 'startWord' : 'next')}</T></Press>
      </View>
    </Modal>
  );
}
