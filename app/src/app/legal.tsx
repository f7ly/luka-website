// Privacy Policy and Terms of Service, shown in the app (Settings and privacy → Support & About).
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PageHead } from '../components/kit';
import { T } from '../components/ui';
import { DOCS } from '../lib/legalText';
import { useSettings } from '../lib/settings';

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const { colors, lang, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const d = DOCS[doc === 'terms' ? 'terms' : 'privacy'][lang === 'ar' ? 'ar' : 'en'];
  const align = rtl ? 'right' as const : 'left' as const;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={d.title} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: insets.bottom + 40 }}>
        <T muted size={13} style={{ textAlign: align }}>{d.updated}</T>
        {d.parts.map(([h, p]) => (
          <View key={h} style={{ gap: 6 }}>
            <T weight="bold" size={17} style={{ textAlign: align }}>{h}</T>
            <T size={15} style={{ textAlign: align, lineHeight: 23 }}>{p}</T>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
