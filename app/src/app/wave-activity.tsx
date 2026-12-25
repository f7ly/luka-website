// What happened on your waves, and who follows you now, as a page (the Inbox has the same under Activity).
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityRows, type Filter } from '../components/ActivityRows';
import { PageHead } from '../components/kit';
import { useSettings } from '../lib/settings';

export default function WaveActivity() {
  const { t, colors } = useSettings(); const insets = useSafeAreaInsets(); const { only } = useLocalSearchParams<{ only?: Filter }>();
  const [again, setAgain] = useState(0); const [busy, setBusy] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={t('activity')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} />
      <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl tintColor={colors.text} refreshing={busy} onRefresh={() => { setBusy(true); setAgain((n) => n + 1); setTimeout(() => setBusy(false), 900); }} />} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 60 }}>
        <ActivityRows start={only || 'all'} again={again} />
      </ScrollView>
    </View>
  );
}
