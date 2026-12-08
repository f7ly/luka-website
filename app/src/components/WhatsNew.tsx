// "What's new": shown once after an update that brought new things (the list below changes with them).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { GlassText, Icon, T } from './ui';

const RELEASE = '2026-12-08';
const ITEMS: { icon: string; en: string; ar: string }[] = [
  { icon: 'arrow-down-circle-outline', en: 'Download lists and listen with no internet', ar: 'نزّل القوائم واسمعها بدون نت' },
  { icon: 'text-outline', en: 'Words that move with the song, and sharing a line', ar: 'كلمات تمشي مع الأغنية، وتشارك أي سطر' },
  { icon: 'sunny-outline', en: 'Song of the day and moods on Home', ar: 'أغنية اليوم والمزاج في الرئيسية' },
  { icon: 'time-outline', en: 'Listen later, history, and hiding a song', ar: 'اسمعها بعدين، سجل الاستماع، وإخفاء أغنية' },
  { icon: 'sparkles-outline', en: 'Smart shuffle and your year on LuKa', ar: 'الخلط الذكي وسنتك على LuKa' },
  { icon: 'options-outline', en: 'Equalizer and a plain black player', ar: 'مُعادل الصوت ومشغّل أسود' },
  { icon: 'search-outline', en: 'Better search: song names come first', ar: 'بحث أدق: اسم الأغنية يطلع أول' },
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
          <ScrollView contentContainerStyle={{ gap: 14 }}>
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
