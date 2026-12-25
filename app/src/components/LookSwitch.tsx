// Language and light/dark before anyone is signed in: the other language's name, and the sun or the moon. Until someone picks,
// both follow the phone.
import { View } from 'react-native';
import { useWear } from '../lib/myTheme';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

export function LookSwitch({ over, dark }: { /** On pictures. */ over?: boolean; /** What the app wears, where the page itself is always black. */ dark?: boolean }) {
  const { t, lang, setLang, colors, phone } = useSettings(); const wear = useWear(); const night = dark ?? colors.dark;
  return (
    <View style={{ height: 42, borderRadius: 21, flexDirection: 'row', alignItems: 'center', backgroundColor: over ? 'rgba(16,17,20,0.75)' : colors.raised }}>
      <Press onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')} scaleTo={0.94} accessibilityLabel={t('language')} style={{ height: 42, justifyContent: 'center', paddingLeft: 16, paddingRight: 14 }}><T weight="bold" size={15.5} maxFontSizeMultiplier={1.15}>{lang === 'ar' ? 'English' : 'عربي'}</T></Press>
      <View style={{ width: 1, height: 18, backgroundColor: over ? 'rgba(255,255,255,0.25)' : colors.faint }} />
      <Press onPress={() => { const next = night ? 'light' : 'dark'; wear(next === phone ? 'system' : next); }} scaleTo={0.9} accessibilityLabel={t(night ? 'lightMode' : 'darkMode')} style={{ height: 42, justifyContent: 'center', paddingLeft: 14, paddingRight: 16 }}><Icon name={night ? 'w-sun' : 'w-moon'} size={20} /></Press>
    </View>
  );
}
