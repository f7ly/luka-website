// "Who's listening?" (like Spotify): accounts used on this phone, one tap opens it again.
// Shown after signing out. Long-press an account to remove it from this phone.
import { goHome, goMine, goMusic } from '../lib/goBack';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Icon, Press, T, VerifiedBadge, useRow } from '../components/ui';
import { Logo } from '../components/Logo';
import { useAccount } from '../lib/account';
import { addAccount, readyOthers } from '../lib/accountsReady';
import { useSettings } from '../lib/settings';

export default function Who() {
  const { t, colors, lang } = useSettings();
  const account = useAccount();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const insets = useSafeAreaInsets();
  const row = useRow();
  // Names, photos and the blue badge may have changed in LuKa Studio since.
  useEffect(() => { account.refreshSaved().catch(() => {}); readyOthers(account.saved, account.listener?.id || 0, 45000); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async (token: string, email: string, asArtist = false) => {
    // Already in the app: only another account of yours.
    const mine = Boolean(account.listener);
    const ok = await account.switchTo(token, asArtist);
    if (ok) { if (from === 'music') goMusic(); else if (mine) goMine(); else goHome(); }
    else router.push({ pathname: '/account', params: { email } });
  };
  const remove = (id: number, name: string) => Alert.alert(name, t('removeAccountAsk'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('removeAccount'), style: 'default', onPress: () => { account.forget(id); } },
  ]);

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1, backgroundColor: colors.page }} contentContainerStyle={{ paddingTop: insets.top + 70, paddingHorizontal: 22, paddingBottom: 40, gap: 22 }}>
      <View style={{ alignItems: 'center' }}><Logo size={62} /></View>
      <View style={{ gap: 10, marginBottom: 20 }}>
        <T weight="bold" size={30} style={{ textAlign: 'center' }}>{t('whoListening')}</T>
        <T muted size={15} style={{ textAlign: 'center' }}>{t('whoHint')}</T>
      </View>
      {account.saved.map((entry, i) => (
        <Animated.View key={entry.listener.id} entering={FadeInDown.delay(i * 70).duration(420)}>
          {/* An account that runs an artist page is that artist: it shows (and opens) as the artist only. */}
          {entry.listener.artist ? (
            <Press haptic onPress={() => open(entry.token, entry.listener.email, true)} onLongPress={() => remove(entry.listener.id, entry.listener.artist?.name || entry.listener.name)} scaleTo={0.97} style={[row, { gap: 18, alignItems: 'center' }]}>
              <Avatar name={entry.listener.artist.name} uri={entry.listener.artist.avatar || undefined} size={64} />
              <View style={{ flexShrink: 1, gap: 2 }}>
                <View style={[row, { gap: 6, alignItems: 'center' }]}>
                  <T weight="semi" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{entry.listener.artist.name}</T>
                  {entry.listener.artist.verified ? <VerifiedBadge page={entry.listener.artist} tone={entry.listener.artist.verified} size={15} owner={entry.listener.artist.owner} /> : null}
                </View>
                <T muted size={13}>{t('artistAccount')}</T>
              </View>
            </Press>
          ) : (
            <Press haptic onPress={() => open(entry.token, entry.listener.email)} onLongPress={() => remove(entry.listener.id, entry.listener.name)} scaleTo={0.97} style={[row, { gap: 18, alignItems: 'center' }]}>
              <Avatar name={entry.listener.name} uri={entry.listener.avatar} size={64} />
              <View style={[row, { gap: 6, alignItems: 'center', flexShrink: 1 }]}>
                <T weight="semi" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{entry.listener.name}</T>
                {entry.listener.verified ? <VerifiedBadge of={entry.listener} tone={entry.listener.verified} size={15} /> : null}
              </View>
            </Press>
          )}
        </Animated.View>
      ))}
      <Press haptic onPress={() => addAccount(account.saved, lang, () => router.push('/welcome'), true)} scaleTo={0.97} style={[row, { gap: 18, alignItems: 'center' }]}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="w-plus-b" size={24} />
        </View>
        <T weight="semi" size={18}>{t('addAccount')}</T>
      </Press>
    </ScrollView>
  );
}
