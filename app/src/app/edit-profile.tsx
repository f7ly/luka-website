// Edit profile, like Spotify's: the picture on top with "Change photo", the name under it, Save.
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PhotoCropper, type Picked } from '../components/PhotoCropper';
import { Avatar, GlassIcon, GlassText, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { cleanUsername, USERNAME_RULE } from '../lib/usernameCheck';
import { patchProfile, profileNow } from '../components/ProfileExtras';
import { useSettings } from '../lib/settings';

export default function EditProfile() {
  const { t, colors, font } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const me = account.listener;
  const [name, setName] = useState(me?.name || '');
  const [handle, setHandle] = useState(me?.username || '');
  // Bio and city (like SoundCloud), loaded from the profile.
  const [bio, setBio] = useState<string | null>(me?.id ? profileNow(me.id)?.bio ?? null : null);
  const [city, setCity] = useState<string | null>(me?.id ? profileNow(me.id)?.city ?? null : null);
  useEffect(() => { if (me?.id) api<{ bio: string; city: string }>(`/api/app/s/person/${me.id}`, { token: account.token }).then((d) => { setBio((b) => (b === null ? d.bio : b)); setCity((c) => (c === null ? d.city : c)); }).catch(() => {}); }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // A picture picked on the phone waits here until Save; '' means "remove".
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fitting, setFitting] = useState<Picked | null>(null);
  // The saved @username fills the box as soon as it arrives.
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (!touched && me?.username) setHandle(me.username); }, [me?.username, touched]);
  // Live @username check while typing: '' | checking | free | taken | invalid | mine.
  const [check, setCheck] = useState<'' | 'checking' | 'free' | 'taken' | 'invalid' | 'mine'>('');
  const wantedHandle = cleanUsername(handle.trim());
  useEffect(() => {
    if (!me) return;
    if (!wantedHandle) { setCheck(me.username ? 'invalid' : ''); return; }
    if (wantedHandle.toLowerCase() === (me.username || '').toLowerCase()) { setCheck('mine'); return; }
    if (!USERNAME_RULE.test(wantedHandle)) { setCheck('invalid'); return; }
    setCheck('checking');
    let live = true;
    const timer = setTimeout(() => {
      api(`/api/app/username/check?u=${encodeURIComponent(wantedHandle)}`, { token: account.token })
        .then((r: any) => { if (live) setCheck(r.mine ? 'mine' : r.available ? 'free' : r.reason === 'invalid' ? 'invalid' : 'taken'); })
        .catch(() => { if (live) setCheck(''); });
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [wantedHandle, me?.username]);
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
    // A photo: fitted in the round window first (drag and pinch), like Instagram.
    setFitting({ uri: asset.uri, width: asset.width || 1000, height: asset.height || 1000 });
  };

  const changePhoto = () => {
    const options: any[] = [{ text: t('choosePhoto'), onPress: pick }];
    if (me.avatar || photo) options.push({ text: t('removePhoto'), style: 'destructive', onPress: () => setPhoto('') });
    options.push({ text: t('cancel'), style: 'cancel' });
    Alert.alert(t('changePhoto'), undefined, options);
  };

  // Save shows its spinner while everything is sent together (not one after another), then the page
  // closes; the profile already shows the change.
  const save = async () => {
    if (busy) return;
    const wanted = wantedHandle;
    if (wanted !== (me.username || '')) {
      if (check === 'taken') { Alert.alert(t('usernameTaken')); return; }
      if (check === 'invalid') { Alert.alert(t('usernameRules')); return; }
    }
    setBusy(true);
    if (bio !== null || city !== null) patchProfile(me.id, { ...(bio !== null ? { bio } : {}), ...(city !== null ? { city } : {}) });
    if (photo !== null) account.setPhoto(photo).catch((problem: any) => Alert.alert(problem?.message || t('somethingWrong')));
    try {
      await Promise.all([
        name.trim() && name.trim() !== me.name ? account.rename(name.trim()) : null,
        bio !== null || city !== null ? api('/api/app/s/profile', { method: 'PATCH', body: { bio: bio ?? undefined, city: city ?? undefined }, token: account.token }) : null,
        wanted !== (me.username || '') ? account.setUsername(wanted) : null,
      ]);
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
      <PhotoCropper photo={fitting} onCancel={() => setFitting(null)} onDone={(uri) => { setFitting(null); setPhoto(uri); }} />
      <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingTop: Platform.OS === 'ios' ? 14 : insets.top + 8, paddingHorizontal: 16, paddingBottom: 10 }]}>
        <GlassIcon icon="close" onPress={() => router.back()} label={t('cancel')} />
        <T weight="bold" size={16}>{t('editProfile')}</T>
        <GlassText label={t('save')} onPress={save} busy={busy} color={colors.accent === '#ffffff' || colors.accent === '#fff' ? colors.text : colors.accent} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ paddingBottom: insets.bottom + 260 }}>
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
        {/* @username: how people find you in search. */}
        <T muted size={13} style={{ marginTop: 18 }}>{t('usernameLabel')}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.line }}>
          <T muted size={18}>@</T>
          <TextInput
            value={handle}
            onChangeText={(v) => { setTouched(true); setHandle(cleanUsername(v)); }}
            maxLength={10}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={save}
            style={{ flex: 1, fontFamily: font.medium, fontSize: 18, color: colors.text, paddingVertical: 10, paddingHorizontal: 4, textAlign: 'left' }}
          />
          {check === 'checking' ? <ActivityIndicator size="small" color={colors.muted} /> : null}
        </View>
        {check === 'free' ? <T size={13} weight="bold" style={{ color: '#1ed760' }}>{'✓ ' + t('usernameFree')}</T> : null}
        {check === 'taken' ? <T size={13} weight="bold" style={{ color: '#ff5a5f' }}>{'✕ ' + t('usernameTaken')}</T> : null}
        {check === 'invalid' ? <T size={13} muted>{t('usernameRules')}</T> : null}
        <T muted size={13} style={{ marginTop: 18 }}>{t('cityLabel')}</T>
        <TextInput value={city ?? ''} onChangeText={setCity} placeholder={t('cityPlaceholder')} placeholderTextColor={colors.faint} maxLength={60}
          style={{ fontFamily: font.medium, fontSize: 17, color: colors.text, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line, writingDirection: 'auto' } as any} />
        <T muted size={13} style={{ marginTop: 18 }}>{t('bio')}</T>
        <TextInput value={bio ?? ''} onChangeText={setBio} placeholder={t('bioPlaceholder')} placeholderTextColor={colors.faint} maxLength={300} multiline
          style={{ fontFamily: font.medium, fontSize: 16, color: colors.text, paddingVertical: 10, minHeight: 70, borderBottomWidth: 1, borderBottomColor: colors.line, textAlignVertical: 'top', writingDirection: 'auto' } as any} />
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

