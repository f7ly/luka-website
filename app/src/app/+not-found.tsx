// A link that leads nowhere: say so in the app's own look, with a way back.
import { goHome } from '../lib/goBack';
import { router, Stack } from 'expo-router';
import { View } from 'react-native';
import { Icon, Press, T } from '../components/ui';
import { useSettings } from '../lib/settings';

export default function NotFound() {
  const { t, colors } = useSettings();
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 30 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <Icon name="compass-outline" size={62} color={colors.muted} />
      <T weight="bold" size={20} style={{ textAlign: 'center' }}>{t('pageMissing')}</T>
      <T muted style={{ textAlign: 'center' }}>{t('pageMissingHint')}</T>
      <Press onPress={() => goHome()} style={{ marginTop: 10, paddingHorizontal: 26, height: 46, borderRadius: 23, backgroundColor: colors.accent, justifyContent: 'center' }}><T weight="bold" style={{ color: colors.accentText }}>{t('goHome')}</T></Press>
    </View>
  );
}
