// Behind the bell: what happened on your waves and who follows you now, a part for each; or all of one kind (See all).
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityByTime, ActivityParts, ActivityRows, titleOf } from '../components/ActivityRows';
import { PageHead } from '../components/kit';
import { SECTIONS, type Section } from '../lib/happened';
import { useSettings } from '../lib/settings';

export default function WaveActivity() {
  const { t, colors } = useSettings(); const insets = useSafeAreaInsets(); const params = useLocalSearchParams<{ only?: string; /** From Settings: by time, with filters. */ time?: string }>();
  const only = params.only && params.only in SECTIONS ? params.only as Section : null;
  const [again, setAgain] = useState(0); const [busy, setBusy] = useState(false);
  return (
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <PageHead plain={!params.time} size={params.time ? 18 : 19} title={t(only ? titleOf(only) : 'activity')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} />
        <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl tintColor={colors.text} refreshing={busy} onRefresh={() => { setBusy(true); setAgain((n) => n + 1); setTimeout(() => setBusy(false), 900); }} />} contentContainerStyle={{ paddingTop: params.time ? 12 : 0, paddingHorizontal: params.time ? 0 : 16, paddingBottom: insets.bottom + 60 }}>
          {only ? <ActivityRows only={only} again={again} /> : params.time ? <ActivityByTime again={again} /> : <ActivityParts again={again} />}
        </ScrollView>
      </View>
  );
}
