// "Give your playlist a name", like Spotify: a full screen with the name already selected and a Create button.
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { ground } from '../lib/themes';

export default function NewPlaylist() {
  const { t, colors, font } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(t('myPlaylistN', { n: account.playlists.length + 1 }));
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      const list = await account.createPlaylist(name.trim());
      router.replace({ pathname: '/playlist/[id]', params: { id: String(list.id) } });
    } catch {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <LinearGradient colors={[ground(colors, '#5a5d66', '#d9dbe0'), colors.bg]} locations={[0, 0.9]} style={{ flex: 1, paddingTop: insets.top + 8 }}>
        <View style={{ alignSelf: 'flex-end', marginEnd: 18 }}><GlassIcon icon="close" onPress={() => goBack()} /></View>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28, gap: 26, paddingBottom: 80 }}>
          <Animated.View entering={FadeIn.duration(500)}>
            <T weight="bold" size={16}>{t('nameYourPlaylist')}</T>
          </Animated.View>
          <Animated.View entering={FadeInDown.duration(600)} style={{ alignSelf: 'stretch' }}>
            <TextInput
              value={name}
              onChangeText={setName}
              autoFocus
              selectTextOnFocus
              maxLength={60}
              returnKeyType="done"
              onSubmitEditing={create}
              style={{ ...font.bold, fontSize: 30, color: colors.text, textAlign: 'center', borderBottomWidth: 1, borderBottomColor: colors.muted, paddingVertical: 8 }}
            />
          </Animated.View>
          <Press onPress={create} disabled={busy} scaleTo={0.95} style={{ paddingHorizontal: 30, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', minWidth: 120 }}>
            {busy ? <ActivityIndicator color={colors.accentText} /> : <T weight="bold" size={15} style={{ color: colors.accentText }}>{t('createButton')}</T>}
          </Press>
        </View>
      </LinearGradient>
    </KeyboardAvoidingView>
  );
}
