// "What's new": shown once after an update that brought new things (the list below changes with them).
import type { WordKey } from '../lib/i18n';
import AsyncStorage from '../lib/storage';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { GlassText, Icon, T } from './ui';

const RELEASE = '2026-12-23';
const ITEMS: { icon: string; word: WordKey }[] = [
  { icon: 'people-circle-outline', word: 'newWavesMadeTogetherOn' },
  { icon: 'paper-plane-outline', word: 'newSendASongOr' },
  { icon: 'albums-outline', word: 'newPlaylistsOfYourWaves' },
  { icon: 'mic-outline', word: 'newYourVoiceOverA' },
  { icon: 'trophy-outline', word: 'newChallengesOnAHashtag' },
  { icon: 'cloud-download-outline', word: 'newWavesWithNoInternet' },
  { icon: 'chatbubbles-outline', word: 'newMessagesRepliesReactionsPhotos' },
  { icon: 'people-outline', word: 'newGroupChats' },
  { icon: 'git-merge-outline', word: 'newAMixMadeFrom' },
  { icon: 'school-outline', word: 'newQuizzesAndAnEmoji' },
  { icon: 'camera-outline', word: 'newAddYoursAStory' },
  { icon: 'hourglass-outline', word: 'newScreenTimeAndThe' },
  { icon: 'trending-up-outline', word: 'newWhatIsClimbingIn' },
  { icon: 'ribbon-outline', word: 'newBadgesForYourListening' },
];

export function WhatsNew() {
  const { t, colors, lang } = useSettings();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem('luka.whatsNew').then((seen) => {
      // A new install sees everything anyway: only phones that had LuKaWaves before (a saved catalog) get the list.
      AsyncStorage.getItem('luka.app-catalog').then((old) => { if (seen !== RELEASE && old) setOpen(true); else if (seen !== RELEASE) AsyncStorage.setItem('luka.whatsNew', RELEASE).catch(() => {}); });
    }).catch(() => {});
  }, []);
  const close = () => { setOpen(false); AsyncStorage.setItem('luka.whatsNew', RELEASE).catch(() => {}); };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 22 }}>
        <View style={{ borderRadius: 22, backgroundColor: colors.raised, padding: 22, gap: 16, maxHeight: '80%' }}>
          <T weight="bold" size={22}>{t('whatsNew')}</T>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
            {ITEMS.map((item) => (
              <View key={item.word} style={{ flexDirection: lang === 'ar' ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
                <Icon name={item.icon as any} size={22} />
                <T size={15} style={{ flex: 1, textAlign: lang === 'ar' ? 'right' : 'left' }}>{t(item.word)}</T>
              </View>
            ))}
          </ScrollView>
          <GlassText label={t('gotIt')} onPress={close} />
        </View>
      </View>
    </Modal>
  );
}
