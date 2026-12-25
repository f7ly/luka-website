// Language and light/dark on the sign-in screens. Until someone picks, both follow the phone.
import { View } from 'react-native';
import { useWear } from '../lib/myTheme';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

export function LookSwitch() {
  const { lang, setLang, colors, phone } = useSettings(); const wear = useWear();
  const pill = { height: 36, borderRadius: 18, backgroundColor: colors.raised, flexDirection: 'row' as const, alignItems: 'center' as const, padding: 3 };
  const seg = (on: boolean) => ({ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center' as const, backgroundColor: on ? colors.accent : 'transparent' });
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={pill}>
        <Press onPress={() => setLang('ar')} scaleTo={0.94} style={seg(lang === 'ar')}>
          <T weight="bold" size={13} style={{ color: lang === 'ar' ? colors.accentText : colors.text }}>عربي</T>
        </Press>
        <Press onPress={() => setLang('en')} scaleTo={0.94} style={seg(lang === 'en')}>
          <T weight="bold" size={13} style={{ color: lang === 'en' ? colors.accentText : colors.text }}>English</T>
        </Press>
      </View>
      <Press onPress={() => { const next = colors.dark ? 'light' : 'dark'; wear(next === phone ? 'system' : next); }} scaleTo={0.9}
        style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={colors.dark ? 'sunny-outline' : 'moon-outline'} size={18} />
      </Press>
    </View>
  );
}
