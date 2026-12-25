// luka://jam/<code> (a Jam invite link): joins the Jam, then shows it.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Alert, View } from 'react-native';
import { useAccount } from '../../lib/account';
import { useJam } from '../../lib/jam';
import { useSettings } from '../../lib/settings';

export default function JoinJam() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { t, colors } = useSettings();
  const account = useAccount();
  const { join } = useJam();
  useEffect(() => {
    if (!account.ready) return;
    if (!account.listener) { router.replace('/account'); return; }
    join(String(code)).then(() => router.replace('/jam')).catch(() => { router.replace('/'); Alert.alert(t('jam'), t('jamEnded')); });
  }, [account.ready, account.listener?.id, code]); // eslint-disable-line react-hooks/exhaustive-deps
  return <View style={{ flex: 1, backgroundColor: colors.page }} />;
}
