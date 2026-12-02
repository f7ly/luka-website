// "Who's listening?": the accounts used on this phone, plus adding another.
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';

export default function Who() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingTop: insets.top + 90, paddingHorizontal: 28, paddingBottom: 40, gap: 26 }}>
      <View style={{ gap: 10, marginBottom: 20 }}>
        <T weight="bold" size={32} style={{ textAlign: 'center' }}>{t('whoListening')}</T>
        <T muted size={15} style={{ textAlign: 'center' }}>{t('whoHint')}</T>
      </View>
      {account.saved.map((entry, i) => (
        <Animated.View key={entry.listener.id} entering={FadeInDown.delay(i * 70)}>
          <Press onPress={async () => { await account.switchTo(entry.token); router.replace('/'); }} scaleTo={0.97} style={[row, { gap: 18 }]}>
            <Avatar name={entry.listener.name} uri={entry.listener.avatar} size={64} />
            <T weight="medium" size={18}>{entry.listener.name}</T>
          </Press>
        </Animated.View>
      ))}
      <Press onPress={() => router.push('/welcome')} scaleTo={0.97} style={[row, { gap: 18 }]}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="add" size={30} color={colors.muted} />
        </View>
        <T weight="medium" size={18} muted>{t('addAccount')}</T>
      </Press>
    </ScrollView>
  );
}
