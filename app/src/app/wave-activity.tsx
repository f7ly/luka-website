// Behind the bell: what happened on your waves and who follows you now, a part for each; or all of one kind (See all).
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityParts, ActivityRows, titleOf } from '../components/ActivityRows';
import { PageHead } from '../components/kit';
import { AllRound } from '../lib/affiliates';
import { SECTIONS, type Section } from '../lib/happened';
import { useSettings } from '../lib/settings';

export default function WaveActivity() {
  const { t, colors } = useSettings(); const insets = useSafeAreaInsets(); const params = useLocalSearchParams<{ only?: string }>();
  const only = params.only && params.only in SECTIONS ? params.only as Section : null;
  const [again, setAgain] = useState(0); const [busy, setBusy] = useState(false);
  return (
    <AllRound.Provider value>
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <PageHead plain size={19} title={t(only ? titleOf(only) : 'activity')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} />
        <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl tintColor={colors.text} refreshing={busy} onRefresh={() => { setBusy(true); setAgain((n) => n + 1); setTimeout(() => setBusy(false), 900); }} />} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 60 }}>
          {only ? <ActivityRows only={only} again={again} /> : <ActivityParts again={again} />}
        </ScrollView>
      </View>
    </AllRound.Provider>
  );
}
