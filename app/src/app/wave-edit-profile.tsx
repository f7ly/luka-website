// Edit your Waves profile, like TikTok's: the background picture on top (Change background), your
// picture with a camera on it (Edit photo), then rows for Name, Username and your profile link (copy),
// and Basic info: Bio and Links. Each row opens a small editor.
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Icon, Press, T } from '../components/ui';
import { inWaves, useAccount } from '../lib/account';
import { API_BASE, api } from '../lib/api';
import { useSettings } from '../lib/settings';

type Field = 'name' | 'username' | 'bio' | 'links' | null;

export default function WaveEditProfile() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const me = account.listener;
  const asArtist = Boolean(account.asArtist && me?.artist);
  // An artist's Waves profile is its own; the artist page is changed in LuKa Studio.
  const page = asArtist && me?.artist ? inWaves(me.artist) : null;
  const face = page ? { name: page.name, username: page.username || '', avatar: page.avatar || '' } : { name: me?.name || '', username: me?.username || '', avatar: me?.avatar || '' };
  const [bio, setBio] = useState('');
  const [links, setLinks] = useState<string[]>([]);
  const [background, setBackground] = useState('');
  const [busy, setBusy] = useState('');
  const [field, setField] = useState<Field>(null);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    if (!me) return;
    const kind = asArtist && me.artist ? `artist/${me.artist.id}` : `person/${me.id}`;
    api<{ author: { bio?: string }; links?: string[]; background?: string }>(`/api/app/w/profile/${kind}`, { token: account.token })
      .then((r) => { setBio(r.author.bio || ''); setLinks(r.links || []); setBackground(r.background || ''); }).catch(() => {});
  }, [me?.id, asArtist]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!me) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  const upload = async (uri: string) => {
    const slots = await api<{ poster: { url: string; path: string } }>('/api/app/w/upload', { method: 'POST', body: { ext: 'jpg' }, token: account.token });
    const blob = await (await fetch(uri)).blob();
    const sent = await fetch(slots.poster.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' }, body: blob });
    if (!sent.ok) throw new Error(t('uploadFailed'));
    return slots.poster.path;
  };
  const changeBackground = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 9], quality: 0.85 } as any);
    if (r.canceled || !r.assets?.[0]) return;
    const before = background;
    setBackground(r.assets[0].uri); setBusy('bg');
    try { const p = await upload(r.assets[0].uri); await api('/api/app/w/settings', { method: 'PATCH', body: { background: p }, token: account.token }); }
    catch (problem: any) { setBackground(before); Alert.alert(problem?.message || t('somethingWrong')); }
    finally { setBusy(''); }
  };
  const changePhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9 } as any);
    if (r.canceled || !r.assets?.[0]) return;
    const uri = r.assets[0].uri;
    (asArtist ? upload(uri).then((p) => account.setInWaves({ avatar: p }, uri)) : account.setPhoto(uri)).catch((problem: any) => Alert.alert(problem?.message || t('somethingWrong')));
  };
  const open = (f: Field) => {
    setField(f);
    setDraft(f === 'name' ? face.name : f === 'username' ? face.username : f === 'bio' ? bio : f === 'links' ? links.join('\n') : '');
  };
  const save = async () => {
    const value = draft.trim();
    const f = field;
    setField(null);
    try {
      if (f === 'name' && value && value !== face.name) await (asArtist ? account.setInWaves({ name: value }) : account.rename(value));
      if (f === 'username' && value !== face.username) await (asArtist ? account.setInWaves({ username: value }) : account.setUsername(value));
      // The bio of the page being edited: your artist's Waves profile in artist mode, else your own.
      if (f === 'bio') {
        const before = bio;
        setBio(value);
        try {
          if (asArtist && me.artist) await account.setInWaves({ bio: value });
          else await api('/api/app/s/profile', { method: 'PATCH', body: { bio: value }, token: account.token });
        } catch (problem) { setBio(before); throw problem; }
      }
      if (f === 'links') {
        const list = value.split(/\s+/).map((l) => (l && !/^https?:\/\//i.test(l) ? 'https://' + l : l)).filter(Boolean).slice(0, 5);
        setLinks(list);
        await api('/api/app/w/settings', { method: 'PATCH', body: { links: list }, token: account.token });
      }
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
  };
  const link = asArtist && me.artist ? `${API_BASE.replace(/^https?:\/\//, '')}/a/${me.artist.id}` : `${API_BASE.replace(/^https?:\/\//, '')}/u/${me.id}`;
  const row = (label: string, value: string, onPress: () => void, placeholder = '') => (
    <Press onPress={onPress} style={{ flexDirection: dir, alignItems: 'flex-start', gap: 14, paddingHorizontal: 16, paddingVertical: 15 }}>
      <T size={16} style={{ width: 110 }}>{label}</T>
      <T size={16} weight={value ? 'bold' : 'regular'} muted={!value} numberOfLines={3} style={{ flex: 1, writingDirection: 'auto' as any }}>{value || placeholder}</T>
      <Icon name="chevron-forward" flip size={18} color={colors.muted} />
    </Press>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 60 }}>
        <View style={{ height: insets.top + 180 }}>
          {background ? <Image source={{ uri: background }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" /> : <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.raised }} />}
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.25)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 80 }} />
        </View>
        <View style={{ marginTop: -36, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: colors.bg, alignItems: 'center', paddingTop: 0 }}>
          <Press onPress={changePhoto} style={{ marginTop: -70 }}>
            <Avatar name={face.name} uri={face.avatar || undefined} size={140} />
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 52, height: 44, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}><Icon name="camera" size={26} color="#000" /></View>
            </View>
          </Press>
          <Press onPress={changePhoto} style={{ marginTop: 14 }}><T weight="medium" size={16} style={{ color: '#20b8f0' }}>{t('editPhoto')}</T></Press>
        </View>
        <View style={{ marginHorizontal: 12, marginTop: 22, borderRadius: 14, backgroundColor: colors.raised }}>
          {row(t('name'), face.name, () => open('name'))}
          {row(t('usernameLabel'), face.username, () => open('username'))}
          <Press onPress={() => { Clipboard.setStringAsync('https://' + link).catch(() => {}); Alert.alert(t('copied')); }} style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 15 }}>
            <View style={{ width: 110 }} />
            <T weight="bold" size={15} numberOfLines={1} style={{ flex: 1 }}>{link}</T>
            <Icon name="copy-outline" size={18} color={colors.muted} />
          </Press>
        </View>
        <T muted size={14} style={{ marginHorizontal: 28, marginTop: 22, marginBottom: 8 }}>{t('basicInfo')}</T>
        <View style={{ marginHorizontal: 12, borderRadius: 14, backgroundColor: colors.raised }}>
          {row(t('bioLabel'), bio, () => open('bio'), t('bioPlaceholder'))}
          {row(t('linksLabel'), links.map((l) => l.replace(/^https?:\/\//, '')).join('\n'), () => open('links'))}
        </View>
      </ScrollView>
      <View style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <View style={{ flex: 1 }} />
        <Press onPress={changeBackground} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.55)' }}>
          {busy === 'bg' ? <ActivityIndicator color="#fff" size="small" /> : null}
          <T weight="bold" size={14} style={{ color: '#fff' }}>{t('changeBackground')}</T>
        </Press>
      </View>
      <Modal visible={Boolean(field)} transparent animationType="slide" onRequestClose={() => setField(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: insets.bottom + 16, gap: 12 }}>
            <View style={{ flexDirection: dir, alignItems: 'center' }}>
              <Press onPress={() => setField(null)} hitSlop={8}><T size={15}>{t('cancel')}</T></Press>
              <T weight="bold" size={16} style={{ flex: 1, textAlign: 'center' }}>{field === 'name' ? t('name') : field === 'username' ? t('usernameLabel') : field === 'bio' ? t('bioLabel') : t('linksLabel')}</T>
              <Press onPress={save} hitSlop={8}><T weight="bold" size={15} style={{ color: '#fe2c55' }}>{t('save')}</T></Press>
            </View>
            <TextInput value={draft} onChangeText={setDraft} autoFocus multiline={field === 'bio' || field === 'links'} maxLength={field === 'bio' ? 300 : field === 'links' ? 600 : 40}
              autoCapitalize={field === 'name' || field === 'bio' ? 'sentences' : 'none'} autoCorrect={field === 'bio'}
              placeholder={field === 'links' ? t('linksPlaceholder') : field === 'bio' ? t('bioPlaceholder') : ''} placeholderTextColor={colors.faint}
              style={{ minHeight: field === 'bio' || field === 'links' ? 110 : 46, padding: 12, borderRadius: 10, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 16, textAlignVertical: 'top', writingDirection: 'auto', outlineStyle: 'none' } as any} />
            {field === 'bio' ? <T muted size={12}>{draft.length}/300</T> : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
