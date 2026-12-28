// Edit profile (the music's): the picture on top with "Change photo", then the name, @username, city and bio, and Save.
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { pickPicture } from '../lib/pictureFile';
import { PhotoCropper, type Picked } from '../components/PhotoCropper';
import { Avatar, GlassIcon, GlassText, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { cleanUsername, USERNAME_RULE } from '../lib/usernameCheck';
import { CompleteProfile, patchProfile, profileNow } from '../components/ProfileExtras';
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
  const [gif, setGif] = useState(false);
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
    try {
      const got = await pickPicture({ gifTooBig: t('gifTooBig'), photosOnly: t('photosOnly') });
      // A GIF goes as it is and keeps moving; a photo is fitted in the round window first.
      if (got?.gif) { setGif(true); setPhoto(got.uri); } else if (got) setFitting(got);
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
  };

  const changePhoto = () => {
    const options: any[] = [{ text: t('choosePhoto'), onPress: pick }];
    if (me.avatar || photo) options.push({ text: t('removePhoto'), style: 'default', onPress: () => setPhoto('') });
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
    if (photo !== null) account.setPhoto(photo, gif).catch((problem: any) => Alert.alert(problem?.message || t('somethingWrong')));
    try {
      await Promise.all([
        name.trim() && name.trim() !== me.name ? account.rename(name.trim()) : null,
        bio !== null || city !== null ? api('/api/app/s/profile', { method: 'PATCH', body: { bio: bio ?? undefined, city: city ?? undefined }, token: account.token }) : null,
        wanted !== (me.username || '') ? account.setUsername(wanted) : null,
      ]);
      goBack();
    } catch (problem: any) {
      Alert.alert(problem?.message || t('somethingWrong'));
    } finally {
      setBusy(false);
    }
  };

  const box = { color: colors.text, ...font.semi, fontSize: 16.5, paddingVertical: 0, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) };
  const field = (label: string, inside: React.ReactNode) => (
    <View style={{ gap: 7, marginTop: 8 }}>
      <T muted size={14} style={{ paddingHorizontal: 18 }}>{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 54, borderRadius: 27, paddingHorizontal: 18, backgroundColor: colors.raised }}>{inside}</View>
    </View>
  );
  const shown = photo === null ? me.avatar : photo;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <PhotoCropper photo={fitting} onCancel={() => setFitting(null)} onDone={(uri) => { setFitting(null); setGif(false); setPhoto(uri); }} />
      <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingTop: Platform.OS === 'ios' ? 14 : insets.top + 8, paddingHorizontal: 16, paddingBottom: 10 }]}>
        <GlassIcon icon="close" onPress={() => goBack()} label={t('cancel')} />
        <T weight="bold" size={16}>{t('editProfile')}</T>
        <GlassText label={t('save')} onPress={save} busy={busy} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ paddingBottom: insets.bottom + 260 }}>
      <View style={{ alignItems: 'center', marginTop: 28, gap: 14 }}>
        <Press onPress={changePhoto} scaleTo={0.95}>
          <Avatar name={name || me.name} uri={shown || undefined} size={150} />
        </Press>
        <Press onPress={changePhoto} hitSlop={8}><T weight="bold" size={14}>{t('changePhoto')}</T></Press>
      </View>

      {bio !== null ? <CompleteProfile done={[Boolean(shown), Boolean(bio.trim()), Boolean(city?.trim()), Boolean(me.username)]} /> : null}
      <View style={{ marginTop: 26, marginHorizontal: 16, gap: 7 }}>
        {field(t('nameLabel'), <TextInput value={name} onChangeText={setName} maxLength={60} autoCorrect={false} returnKeyType="done" onSubmitEditing={save} accessibilityLabel={t('nameLabel')} style={{ ...box, flex: 1, writingDirection: 'auto' } as any} />)}
        {/* @username: how people find you in search. */}
        {field(t('usernameLabel'), <>
          <T muted weight="semi" size={16.5}>@</T>
          <TextInput value={handle} onChangeText={(v) => { setTouched(true); setHandle(cleanUsername(v)); }} maxLength={10} autoCapitalize="none" autoCorrect={false} returnKeyType="done" onSubmitEditing={save} accessibilityLabel={t('usernameLabel')} style={{ ...box, flex: 1, textAlign: 'left' } as any} />
          {check === 'checking' ? <ActivityIndicator size="small" color={colors.muted} /> : check === 'free' ? <Icon name="w-check-b" size={18} /> : null}
        </>)}
        {check === 'free' || check === 'taken' || check === 'invalid' ? <T size={13} weight="semi" muted={check !== 'taken'} style={{ paddingHorizontal: 18, ...(check === 'taken' ? { color: colors.red } : {}) }}>{t(check === 'free' ? 'usernameFree' : check === 'taken' ? 'usernameTaken' : 'usernameRules')}</T> : null}
        {field(t('cityLabel'), <TextInput value={city ?? ''} onChangeText={setCity} placeholder={t('cityPlaceholder')} placeholderTextColor={colors.muted} maxLength={60} accessibilityLabel={t('cityLabel')} style={{ ...box, flex: 1, writingDirection: 'auto' } as any} />)}
        {field(t('bio'), <TextInput value={bio ?? ''} onChangeText={setBio} placeholder={t('bioPlaceholder')} placeholderTextColor={colors.muted} maxLength={300} multiline accessibilityLabel={t('bio')} style={{ ...box, flex: 1, minHeight: 84, lineHeight: 23, paddingVertical: 14, textAlignVertical: 'top', writingDirection: 'auto' } as any} />)}
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

