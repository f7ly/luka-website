// LuKa for Artists: the artist's own page — their numbers, a 4-week listeners chart,
// picture and cover, the about text, and whether LuKa keeps their sound for background play.
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, GlassText, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { API_BASE, ApiError, api } from '../lib/api';
import { useSettings } from '../lib/settings';

type Studio = {
  artist: { id: number; name: string; username: string; bio: string; avatar: string; cover: string; verified: boolean; owner: boolean; audioOk: boolean };
  stats: { followers: number; monthly: number; subscribers: number; frequencies: number; today: number };
  daily: { day: string; listeners: number }[];
};

let lastStudio: Studio | null = null;
type StudioTrack = { id: number; title: string; release: boolean; published: boolean; artwork: string; ratio: number; released: string };
let lastTracks: StudioTrack[] | null = null;
const short = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n.toLocaleString('en-US'));

export default function StudioPage() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<Studio | null>(lastStudio);
  const [bio, setBio] = useState(lastStudio?.artist.bio || '');
  const [bioDirty, setBioDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<'' | 'avatar' | 'cover'>('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'overview' | 'frequencies' | 'releases' | 'profile'>('overview');
  const [tracks, setTracks] = useState<StudioTrack[] | null>(lastTracks);
  const [handle, setHandle] = useState(lastStudio?.artist.username || '');
  const [handleDirty, setHandleDirty] = useState(false);

  const load = useCallback(() => {
    api<Studio>('/api/app/artist/studio', { token: account.token }).then((d) => {
      lastStudio = d; setData(d); setError('');
      setBio((old) => (bioDirty ? old : d.artist.bio));
      setHandle((old) => (handleDirty ? old : d.artist.username));
    }).catch((e: any) => setError(e?.message || t('tryAgain')));
    api<{ tracks: StudioTrack[] }>('/api/app/artist/studio/tracks', { token: account.token }).then((r) => { lastTracks = r.tracks; setTracks(r.tracks); }).catch(() => {});
  }, [account.token, bioDirty, handleDirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { load(); const timer = setInterval(load, 30000); return () => clearInterval(timer); }, [load]));

  const saveBio = async () => {
    setSaving(true);
    try { await api('/api/app/artist/studio', { method: 'PATCH', body: { bio }, token: account.token }); setBioDirty(false); load(); }
    catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    finally { setSaving(false); }
  };
  const artistMode = account.asArtist && Boolean(account.listener?.artist);
  const switchAccount = () => Alert.alert(account.listener?.artist?.name || '', undefined, [
    { text: t('switchToListener', { name: account.listener?.name || '' }), onPress: () => { account.setAsArtist(false); router.replace('/'); } },
    { text: t('studioViewPage'), onPress: () => data && router.push({ pathname: '/artist', params: { id: String(data.artist.id) } }) },
    { text: t('cancel'), style: 'cancel' },
  ]);
  const saveHandle = async () => {
    setSaving(true);
    try { await api('/api/app/artist/studio', { method: 'PATCH', body: { username: handle }, token: account.token }); setHandleDirty(false); load(); account.reload().catch(() => {}); }
    catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    finally { setSaving(false); }
  };
  const changeTrack = async (id: number, patch: { title?: string; published?: boolean }) => {
    setTracks((list) => (list || []).map((x) => (x.id === id ? { ...x, ...patch } : x)));
    try { await api(`/api/app/artist/studio/tracks/${id}`, { method: 'PATCH', body: patch, token: account.token }); }
    catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); load(); }
  };
  const trackMenu = (x: StudioTrack) => Alert.alert(x.title, undefined, [
    { text: t('studioRename'), onPress: () => Alert.prompt(t('studioRename'), undefined, (v) => { if (v && v.trim()) changeTrack(x.id, { title: v.trim() }); }, 'plain-text', x.title) },
    { text: x.published ? t('studioHide') : t('studioShow'), style: x.published ? 'destructive' : 'default', onPress: () => changeTrack(x.id, { published: !x.published }) },
    { text: t('cancel'), style: 'cancel' },
  ]);
  const setAudio = async (on: boolean) => {
    if (data) setData({ ...data, artist: { ...data.artist, audioOk: on } });
    try { await api('/api/app/artist/studio', { method: 'PATCH', body: { audioOk: on }, token: account.token }); }
    catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); load(); }
  };
  const upload = async (kind: 'avatar' | 'cover') => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert(t('photoAccess')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploading(kind);
    try {
      // Pictures go up as a sharp square, covers as a wide picture.
      const side = Math.min(asset.width || 0, asset.height || 0);
      const actions: ImageManipulator.Action[] = kind === 'avatar' && side
        ? [{ crop: { originX: Math.round(((asset.width || 0) - side) / 2), originY: Math.round(((asset.height || 0) - side) / 2), width: side, height: side } }, { resize: { width: 1000 } }]
        : [{ resize: { width: 1600 } }];
      const small = await ImageManipulator.manipulateAsync(asset.uri, actions, { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG });
      const blob = await (await fetch(small.uri)).blob();
      const response = await fetch(`${API_BASE}/api/app/artist/studio/${kind}`, { method: 'POST', headers: { 'content-type': 'image/jpeg', authorization: `Bearer ${account.token}` }, body: blob });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new ApiError(body?.error || 'Upload failed', response.status);
      load();
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    finally { setUploading(''); }
  };

  const a = data?.artist;
  const max = Math.max(1, ...(data?.daily || []).map((d) => d.listeners));
  const card = { flex: 1, minWidth: '45%' as any, padding: 14, borderRadius: 16, backgroundColor: colors.raised, gap: 4 };
  const stat = (label: string, value: number) => (
    <View style={card}>
      <T weight="bold" size={26} style={{ textAlign: rtl ? 'right' : 'left' }}>{short(value)}</T>
      <T muted size={13}>{label}</T>
    </View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        {/* The cover across the top (tap to change), the picture and name over it. */}
        <View style={{ height: 230 + insets.top }}>
          {a?.cover ? <Image source={{ uri: a.cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" /> : null}
          <LinearGradient colors={['rgba(0,0,0,0.25)', colors.bg]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
          <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between' }}>
            {artistMode ? (
              // As the artist the studio is the home screen: the account picture switches back to listening.
              <Press onPress={switchAccount} scaleTo={0.9} hitSlop={8}>
                <Avatar name={account.listener?.name || ''} uri={account.listener?.avatar} size={40} />
              </Press>
            ) : (
              <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t('back')} />
            )}
            <GlassText label={uploading === 'cover' ? '…' : t('studioCover')} onPress={() => upload('cover')} busy={uploading === 'cover'} />
          </View>
          {a ? (
            <View style={{ position: 'absolute', left: 16, right: 16, bottom: 6, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'flex-end', gap: 14 }}>
              <Press onPress={() => upload('avatar')} scaleTo={0.95}>
                <Avatar name={a.name} uri={a.avatar || undefined} size={96} />
                {uploading === 'avatar' ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 48, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View> : null}
              </Press>
              <View style={{ flex: 1, gap: 2, paddingBottom: 6 }}>
                <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
                  <T weight="bold" size={26} numberOfLines={1} style={{ flexShrink: 1 }}>{a.name}</T>
                  {a.verified || a.owner ? <VerifiedBadge size={20} owner={a.owner} /> : null}
                </View>
                {a.username ? <T muted size={14}>@{a.username}</T> : null}
                <Press onPress={() => upload('avatar')} hitSlop={6}><T weight="bold" size={13}>{t('studioPicture')}</T></Press>
              </View>
            </View>
          ) : null}
        </View>

        {!data ? (
          <View style={{ padding: 40, alignItems: 'center', gap: 12 }}>
            {error ? <T muted size={14} style={{ textAlign: 'center' }}>{error}</T> : <ActivityIndicator color={colors.muted} />}
          </View>
        ) : (
          <View style={{ paddingHorizontal: 16, gap: 22, marginTop: 18 }}>
            {/* Like a profile with tabs: numbers, own frequencies and releases, and the page itself. */}
            <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 6, padding: 3, borderRadius: 20, backgroundColor: colors.raised }}>
              {([['overview', t('studioOverview')], ['frequencies', t('frequencies')], ['releases', t('studioReleases')], ['profile', t('studioProfile')]] as const).map(([key, label]) => (
                <Press key={key} onPress={() => setTab(key)} scaleTo={0.95}
                  style={{ flex: 1, height: 34, paddingHorizontal: 4, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === key ? colors.accent : 'transparent' }}>
                  <T weight="bold" size={13} numberOfLines={1} adjustsFontSizeToFit style={{ color: tab === key ? colors.accentText : colors.text }}>{label}</T>
                </Press>
              ))}
            </View>

            {tab === 'overview' ? (<>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {stat(t('studioListenersMonth'), data.stats.monthly)}
              {stat(t('studioFollowers'), data.stats.followers)}
              {stat(t('studioSubscribers'), data.stats.subscribers)}
              {stat(t('studioFrequencies'), data.stats.frequencies)}
            </View>

            {/* Listeners per day, the last 4 weeks. */}
            <View style={{ padding: 16, borderRadius: 16, backgroundColor: colors.raised, gap: 12 }}>
              <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between' }}>
                <T weight="bold" size={15}>{t('studioLast28')}</T>
                <T muted size={13}>{t('studioToday', { n: data.stats.today })}</T>
              </View>
              <View style={{ height: 110, flexDirection: 'row', alignItems: 'flex-end', gap: 3, direction: 'ltr' } as any}>
                {data.daily.map((d, i) => (
                  <View key={d.day} style={{ flex: 1, height: Math.max(3, (d.listeners / max) * 110), borderRadius: 3, backgroundColor: i === data.daily.length - 1 ? colors.text : colors.muted, opacity: d.listeners ? 1 : 0.35 }} />
                ))}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', direction: 'ltr' } as any}>
                <T muted size={11}>{data.daily[0]?.day.slice(5)}</T>
                <T muted size={11}>{data.daily[data.daily.length - 1]?.day.slice(5)}</T>
              </View>
            </View>

            </>) : null}

            {tab === 'frequencies' || tab === 'releases' ? (() => {
              const list = (tracks || []).filter((x) => (tab === 'releases' ? x.release : !x.release));
              if (!tracks) return <ActivityIndicator color={colors.muted} />;
              if (!list.length) return <T muted size={14} style={{ textAlign: 'center', marginTop: 20 }}>{t('studioNoItems')}</T>;
              return (
                <View style={{ gap: 4 }}>
                  {list.map((x) => (
                    <Press key={x.id} onPress={() => trackMenu(x)} scaleTo={0.98} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 8, opacity: x.published ? 1 : 0.5 }}>
                      <Image source={{ uri: x.artwork }} style={{ width: x.ratio > 1.2 ? 80 : 52, height: 52, borderRadius: 6, backgroundColor: colors.raised }} contentFit="cover" />
                      <View style={{ flex: 1, gap: 2 }}>
                        <T weight="medium" size={15} numberOfLines={2}>{x.title}</T>
                        {!x.published ? <T muted size={12}>{t('studioHidden')}</T> : x.released ? <T muted size={12}>{x.released.slice(0, 10)}</T> : null}
                      </View>
                      <Icon name="ellipsis-horizontal" size={20} color={colors.muted} />
                    </Press>
                  ))}
                </View>
              );
            })() : null}

            {tab === 'profile' ? (<>
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <T weight="bold" size={17}>{t('usernameLabel')}</T>
                  {handleDirty ? <GlassText label={t('save')} onPress={saveHandle} busy={saving} /> : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, height: 50, borderRadius: 14, backgroundColor: colors.raised, direction: 'ltr' } as any}>
                  <T muted size={16}>@</T>
                  <TextInput value={handle} onChangeText={(v) => { setHandle(v.toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 24)); setHandleDirty(true); }}
                    autoCapitalize="none" autoCorrect={false} maxLength={24}
                    style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 16, paddingHorizontal: 4, textAlign: 'left' }} />
                </View>
              </View>
            {/* About: what listeners read on the artist page. */}
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <T weight="bold" size={17}>{t('studioAbout')}</T>
                {bioDirty ? <GlassText label={t('save')} onPress={saveBio} busy={saving} /> : null}
              </View>
              <TextInput value={bio} onChangeText={(v) => { setBio(v); setBioDirty(true); }} multiline maxLength={1500}
                style={{ minHeight: 120, padding: 14, borderRadius: 14, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlignVertical: 'top', writingDirection: 'auto' as any }} />
            </View>

            {/* The artist decides whether LuKa keeps their sound for background and CarPlay play. */}
            <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, backgroundColor: colors.raised }}>
              <View style={{ flex: 1, gap: 4 }}>
                <T weight="bold" size={15}>{t('studioAudio')}</T>
                <T muted size={13}>{t('studioAudioHint')}</T>
              </View>
              <Switch value={Boolean(a?.audioOk)} onValueChange={setAudio} />
            </View>

            <Press onPress={() => router.push({ pathname: '/artist', params: { id: String(data.artist.id) } })} scaleTo={0.96}
              style={{ alignSelf: 'center', height: 48, paddingHorizontal: 30, borderRadius: 24, borderWidth: 1, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={15}>{t('studioViewPage')}</T>
            </Press>
            </>) : null}
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
