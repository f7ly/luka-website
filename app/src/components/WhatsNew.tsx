// "What's new": shown once after an update that brought new things (the list below changes with them).
import AsyncStorage from '../lib/storage';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { GlassText, Icon, T } from './ui';

const RELEASE = '2026-12-23';
const ITEMS: { icon: string; en: string; ar: string }[] = [
  { icon: 'people-circle-outline', en: 'Waves made together, on everyone’s profile', ar: 'موجة مشتركة تطلع في صفحة الكل' },
  { icon: 'paper-plane-outline', en: 'Send a song or a wave to a chat or group in one tap', ar: 'أرسل أغنية أو موجة لمحادثة أو مجموعة بضغطة' },
  { icon: 'albums-outline', en: 'Playlists of your waves, polls, and tagging people', ar: 'قوائم لموجاتك، وتصويت، وتاغ للأشخاص' },
  { icon: 'mic-outline', en: 'Your voice over a wave, and words that move', ar: 'صوتك فوق الموجة، ونصوص تتحرك' },
  { icon: 'trophy-outline', en: 'Challenges on a hashtag, and the top waves', ar: 'تحديات على الهاشتاق، والأكثر رواجًا' },
  { icon: 'cloud-download-outline', en: 'Waves with no internet', ar: 'موجات بدون نت' },
  { icon: 'chatbubbles-outline', en: 'Messages: replies, reactions, photos and voice notes', ar: 'الرسائل: ردود وتفاعل وصور وبصمات صوت' },
  { icon: 'people-outline', en: 'Group chats', ar: 'محادثات جماعية' },
  { icon: 'git-merge-outline', en: 'A mix made from what you and a friend play', ar: 'مزيج من اللي تسمعه أنت وصديقك' },
  { icon: 'school-outline', en: 'Quizzes and an emoji slider in stories', ar: 'اختبارات وشريط إيموجي في القصص' },
  { icon: 'camera-outline', en: 'Add yours: a story chain anyone can join', ar: 'أضف حقك: سلسلة قصص يشارك فيها الكل' },
  { icon: 'hourglass-outline', en: 'Screen time, and the best hours to post', ar: 'وقت الشاشة، وأفضل وقت تنزّل فيه' },
  { icon: 'trending-up-outline', en: 'What is climbing in the Top 50, on Search', ar: 'اللي تصعد في التوب 50، من صفحة البحث' },
  { icon: 'ribbon-outline', en: 'Badges for your listening', ar: 'أوسمة لاستماعك' },
];

export function WhatsNew() {
  const { t, colors, lang } = useSettings();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem('luka.whatsNew').then((seen) => {
      // A new install sees everything anyway: only phones that had LuKaMusic before (a saved catalog) get the list.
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
              <View key={item.en} style={{ flexDirection: lang === 'ar' ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
                <Icon name={item.icon as any} size={22} />
                <T size={15} style={{ flex: 1, textAlign: lang === 'ar' ? 'right' : 'left' }}>{lang === 'ar' ? item.ar : item.en}</T>
              </View>
            ))}
          </ScrollView>
          <GlassText label={t('gotIt')} onPress={close} />
        </View>
      </View>
    </Modal>
  );
}
