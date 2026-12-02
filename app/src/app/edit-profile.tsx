// Edit profile, like Spotify's: the picture on top with "Change photo", the name under it, Save.
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';

export default function EditProfile() {
  const { t, colors, font } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const me = account.listener;
  const [name, setName] = useState(me?.name || '');
  // A picture picked on the phone waits here until Save; '' means "remove".
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!me) return null;

  const pick = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert(t('photoAccess')); return; }
    // The original file is kept (a GIF stays a GIF and keeps moving).
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: false, quality: 1,
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    const gif = asset.mimeType === 'image/gif' || /\.gif$/i.test(asset.fileName || asset.uri);
    if (gif) {
      if ((asset.fileSize || 0) > 10 * 1024 * 1024) { Alert.alert(t('gifTooBig')); return; }
      setPhoto(asset.uri);
      return;
    }
    // A photo: a sharp square from the middle, small enough to send quickly.
    const side = Math.min(asset.width || 0, asset.height || 0);
    const actions: ImageManipulator.Action[] = side
      ? [{ crop: { originX: Math.round(((asset.width || 0) - side) / 2), originY: Math.round(((asset.height || 0) - side) / 2), width: side, height: side } }, { resize: { width: 640 } }]
      : [{ resize: { width: 640 } }];
    const small = await ImageManipulator.manipulateAsync(asset.uri, actions, { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG });
    setPhoto(small.uri);
  };

  const changePhoto = () => {
    const options: any[] = [{ text: t('choosePhoto'), onPress: pick }];
    if (me.avatar || photo) options.push({ text: t('removePhoto'), style: 'destructive', onPress: () => setPhoto('') });
    options.push({ text: t('cancel'), style: 'cancel' });
    Alert.alert(t('changePhoto'), undefined, options);
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (photo !== null) await account.setPhoto(photo);
      if (name.trim() && name.trim() !== me.name) await account.rename(name.trim());
      router.back();
    } catch (problem: any) {
      Alert.alert(problem?.message || t('somethingWrong'));
    } finally {
      setBusy(false);
    }
  };

  const shown = photo === null ? me.avatar : photo;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingTop: Platform.OS === 'ios' ? 14 : insets.top + 8, paddingHorizontal: 16, paddingBottom: 10 }]}>
        <Press onPress={() => router.back()} hitSlop={10}><T size={16}>{t('cancel')}</T></Press>
        <T weight="bold" size={16}>{t('editProfile')}</T>
        <Press onPress={save} hitSlop={10} disabled={busy}>
          {busy ? <ActivityIndicator color={colors.text} /> : <T weight="bold" size={16}>{t('save')}</T>}
        </Press>
      </View>

      <View style={{ alignItems: 'center', marginTop: 28, gap: 14 }}>
        <Press onPress={changePhoto} scaleTo={0.95}>
          <Avatar name={name || me.name} uri={shown || undefined} size={150} />
        </Press>
        <Press onPress={changePhoto} hitSlop={8}><T weight="bold" size={14}>{t('changePhoto')}</T></Press>
      </View>

      <View style={{ marginTop: 34, marginHorizontal: 20, gap: 8 }}>
        <T muted size={13}>{t('nameLabel')}</T>
        <TextInput
          value={name}
          onChangeText={setName}
          maxLength={60}
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={save}
          style={{ fontFamily: font.bold, fontSize: 22, color: colors.text, borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 10, writingDirection: 'auto' as any }}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

