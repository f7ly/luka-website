// LuKa Studio: one frequency or release — its cover, title, type, whether it shows in the app,
// and its sound file. Also used to add a new one ("+" in the studio).
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { goBack } from '../lib/goBack';
import { Switch } from '../components/Switch';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassIcon, GlassText, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { API_BASE, ApiError, api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { short, studioTracks } from './studio';
import { CanvasView } from '../components/Social';
import { TrackExtras } from '../components/TrackExtras';
import { SongProgress } from '../components/SongProgress';
import { SongNumbers } from '../components/StudioNumbers';
import { WhenPicker, whenLabel } from '../components/WhenPicker';
import { Sheet } from '../components/WaveSheets';
import { extOf, sendSong, sizeOfFile, useSongJobs, wakeSongs } from '../lib/songUpload';

type Picked = { uri: string; type: string; name: string; size: number };
const MOST = 600 * 1024 * 1024;

export default function StudioTrack() {
  const { t, colors, font, rtl, lang } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string; release?: string }>();
  // Made on the first save, so trying again never makes a second empty song.
  const [made, setMade] = useState<number | null>(null);
  const jobs = useSongJobs();
  useEffect(() => { wakeSongs(account.token); }, [account.token]);
  const isNew = params.id === 'new';
  // Whose recording it is: there once the server has it on.
  const [rights, setRights] = useState(false); useEffect(() => { if (!isNew) api(`/api/app/artist/studio/tracks/${params.id}/rights`, { token: account.token, keep: false }).then(() => setRights(true)).catch(() => {}); }, [isNew, params.id, account.token]);
  const track = isNew ? null : studioTracks().find((x) => String(x.id) === String(params.id)) || null;
  const [title, setTitle] = useState(track?.title || '');
  const [release, setRelease] = useState(track ? track.release : params.release === '1');
  const [visible, setVisible] = useState(track ? track.published : true);
  const [cover, setCover] = useState<{ uri: string; ratio: number; gif?: boolean; sent?: boolean } | null>(null);
  const [file, setFile] = useState<Picked | null>(null);
  // On a day of its own: hidden until then, and followers hear about it when it's out.
  const wasDay = track?.publishAt && Date.parse(track.publishAt) > Date.now() ? track.publishAt : '';
  const [day, setDay] = useState<string>(wasDay || '');
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState('');
  // Canvas: a GIF/picture or a short video looping behind the player.
  const [canvas, setCanvas] = useState<{ uri: string; type: string; sent?: boolean } | null>(null);
  const [canvasGone, setCanvasGone] = useState(false);
  const shownCanvas = canvas?.uri || (canvasGone ? '' : track?.canvas || '');
  const pickCanvas = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert(t('photoAccess')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 1, videoMaxDuration: 30, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current });
    if (result.canceled || !result.assets?.[0]) return;
    const a = result.assets[0];
    const type = a.type === 'video' ? (a.mimeType || (/\.mov$/i.test(a.uri) ? 'video/quicktime' : 'video/mp4')) : (a.mimeType || 'image/jpeg');
    setCanvas({ uri: a.uri, type });
    setCanvasGone(false);
  };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const job = jobs[track?.id || made || 0];
  const choose = async (f: Omit<Picked, 'size'>, known?: number) => {
    const size = known || (await sizeOfFile(f.uri));
    if (size > MOST) { Alert.alert(t('songTooBig')); return; }
    setFile({ ...f, size });
    if (!title.trim()) setTitle(f.name.replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 200));
  };
  const card = { borderRadius: 16, backgroundColor: colors.raised };

  const send = async (path: string, uri: string, type: string) => {
    const blob = await (await fetch(uri)).blob();
    const response = await fetch(`${API_BASE}${path}`, { method: 'POST', headers: { 'content-type': type, authorization: `Bearer ${account.token}` }, body: blob });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new ApiError(body?.error || 'Upload failed', response.status);
    return body;
  };

  const pickCover = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert(t('photoAccess')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    // A moving GIF cover stays a GIF.
    if (asset.mimeType === 'image/gif' || /\.gif$/i.test(asset.fileName || asset.uri)) {
      setCover({ uri: asset.uri, ratio: (asset.width || 1) / (asset.height || 1), gif: true });
      return;
    }
    // Kept in its own shape (square stays square, 16:9 stays 16:9), just made lighter.
    const small = await ImageManipulator.manipulateAsync(asset.uri, [{ resize: { width: 1600 } }], { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG });
    setCover({ uri: small.uri, ratio: (asset.width || 1) / (asset.height || 1) });
  };
  // The sound: an audio file from Files, or the sound of a video from Photos.
  const pickFile = () => Alert.alert(t('studioFile'), undefined, [
    { text: t('studioFromFiles'), onPress: async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const DocumentPicker = require('expo-document-picker');
        const result = await DocumentPicker.getDocumentAsync({ type: ['audio/*'], copyToCacheDirectory: true });
        if (result.canceled || !result.assets?.[0]) return;
        const f = result.assets[0];
        await choose({ uri: f.uri, type: f.mimeType || 'audio/mpeg', name: f.name || 'audio' }, f.size);
      } catch { Alert.alert(t('studioNeedsUpdate')); }
    } },
    { text: t('studioFromVideos'), onPress: async () => {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { Alert.alert(t('photoAccess')); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 });
      if (result.canceled || !result.assets?.[0]) return;
      const v = result.assets[0];
      await choose({ uri: v.uri, type: v.mimeType || (/\.mov$/i.test(v.uri) ? 'video/quicktime' : 'video/mp4'), name: v.fileName || 'video' }, v.fileSize);
    } },
    { text: t('cancel'), style: 'cancel' },
  ]);

  const save = async () => {
    if (!title.trim()) { Alert.alert(t('studioNeedTitle')); return; }
    setBusy('save');
    try {
      let id = track?.id || made;
      if (!id) { id = (await api<{ id: number }>('/api/app/artist/studio/tracks', { method: 'POST', body: { title: title.trim(), release }, token: account.token })).id; setMade(id); }
      if (cover && !cover.sent) { setBusy('cover'); await send(`/api/app/artist/studio/tracks/${id}/cover?ratio=${cover.ratio.toFixed(3)}`, cover.uri, cover.gif ? 'image/gif' : 'image/jpeg'); setCover((c) => (c ? { ...c, sent: true } : c)); }
      if (canvas && !canvas.sent) { setBusy('canvas'); await send(`/api/app/artist/studio/tracks/${id}/canvas`, canvas.uri, canvas.type); setCanvas((c) => (c ? { ...c, sent: true } : c)); }
      else if (!canvas && canvasGone && track?.canvas) await api(`/api/app/artist/studio/tracks/${id}/canvas`, { method: 'DELETE', token: account.token });
      setBusy('save');
      if (day !== wasDay) await api(`/api/app/s/edit/${id}`, { method: 'PATCH', body: { publish_at: day || null }, token: account.token });
      // The sound file goes last and by itself: the page shows how far it is, and it can be left.
      const coming = Boolean(file || (job && job.state !== 'failed'));
      const hasSound = Boolean(track?.hasFile || track?.fromYoutube);
      await api(`/api/app/artist/studio/tracks/${id}`, { method: 'PATCH', body: { title: title.trim(), release, published: visible && (hasSound || Boolean(job && job.state !== 'failed')) }, token: account.token });
      if (file) { sendSong(account.token, { id, title: title.trim(), uri: file.uri, name: file.name, ext: extOf(file.name, file.type), type: file.type, size: file.size, publish: visible }); setFile(null); return; }
      if (visible && !hasSound && !coming) Alert.alert(t('studioSavedHidden'));
      goBack();
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    finally { setBusy(''); }
  };
  const remove = () => Alert.alert(track?.title || '', t('studioDeleteAsk'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('studioDelete'), style: 'default', onPress: async () => {
      try { await api(`/api/app/artist/studio/tracks/${track?.id}`, { method: 'DELETE', token: account.token }); goBack(); }
      catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    } },
  ]);

  const shownCover = cover?.uri || track?.artwork || '';
  const ratio = cover?.ratio || track?.ratio || 1;
  const boxW = ratio > 1.2 ? 300 : ratio < 0.9 ? 160 : 220;
  const busyLabel = busy === 'cover' ? t('studioUploadingCover') : busy === 'canvas' ? t('studioUploadingCanvas') : '';

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
        <GlassIcon icon="close" onPress={() => goBack()} label={t('cancel')} />
        <T weight="bold" size={16}>{isNew ? t('studioAdd') : t('studioEdit')}</T>
        <GlassText label={t(job && !file && job.state !== 'failed' ? 'done' : 'save')} onPress={save} busy={Boolean(busy)} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        {busyLabel ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, justifyContent: 'center' }}><ActivityIndicator color={colors.muted} /><T muted size={13}>{busyLabel}</T></View> : null}

        {/* Cover, in its own shape. */}
        <Press onPress={pickCover} scaleTo={0.97} style={{ alignSelf: 'center', alignItems: 'center', gap: 10 }}>
          {shownCover
            ? <Image source={{ uri: shownCover }} style={{ width: boxW, aspectRatio: Math.min(2, Math.max(0.5, ratio)), borderRadius: 12 }} contentFit="cover" />
            : <View style={{ width: 220, height: 220, borderRadius: 12, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="image-outline" size={40} color={colors.muted} /></View>}
          <T weight="bold" size={14}>{t('studioChangeCover')}</T>
        </Press>

        <View style={{ gap: 8 }}>
          <T weight="bold" size={15}>{t('studioTitle')}</T>
          <TextInput value={title} onChangeText={setTitle} maxLength={200}
            style={{ height: 50, borderRadius: 25, paddingHorizontal: 14, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 16, writingDirection: 'auto' as any, textAlign: rtl ? 'right' : 'left' }} />
        </View>

        <View style={{ flexDirection: dir, gap: 6, padding: 3, borderRadius: 20, backgroundColor: colors.raised }}>
          {([[false, t('studioTypeFrequency')], [true, t('studioTypeRelease')]] as const).map(([value, label]) => (
            <Press key={String(value)} onPress={() => setRelease(value)} scaleTo={0.96} style={{ flex: 1, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: release === value ? colors.accent : 'transparent' }}>
              <T weight="bold" size={14} style={{ color: release === value ? colors.accentText : colors.text }}>{label}</T>
            </Press>
          ))}
        </View>

        {/* The sound file: what's there now, or how far the new one is. */}
        {job ? <View style={[card, { padding: 16, gap: 12 }]}><SongProgress job={job} />{job.state === 'up' || job.state === 'processing' ? <T muted size={12} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('songLeave')}</T> : null}</View> : null}
        {job?.state === 'up' || job?.state === 'processing' ? null : <Press onPress={pickFile} scaleTo={0.98} style={[card, { flexDirection: dir, alignItems: 'center', gap: 14, padding: 16 }]}>
          <Icon name="musical-note" size={24} />
          <View style={{ flex: 1, gap: 3 }}>
            <T weight="bold" size={15}>{t('studioFile')}</T>
            <T muted size={13} numberOfLines={1}>{file ? `${file.name} · ${(file.size / 1048576).toFixed(1)} MB` : track?.hasFile || job?.state === 'ready' ? t('studioFileReady') : track?.fromYoutube ? t('studioFileYoutube') : t('studioNoFile')}</T>
          </View>
          <T weight="bold" size={14}>{file || track?.hasFile || job?.state === 'ready' ? t('studioReplace') : t('studioUpload')}</T>
        </Press>}

        {/* Canvas: what plays behind the player while this song is on. */}
        <View style={[card, { padding: 16, gap: 12 }]}>
          <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, gap: 3 }}>
              <T weight="bold" size={15}>Canvas</T>
              <T muted size={13}>{t('canvasHint')}</T>
            </View>
            {shownCanvas ? <Press onPress={() => { setCanvas(null); setCanvasGone(true); }} hitSlop={8}><T muted size={13}>{t('delete')}</T></Press> : null}
          </View>
          <Press onPress={pickCanvas} scaleTo={0.97} style={{ alignSelf: 'center', width: 150, aspectRatio: 9 / 16, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
            {shownCanvas ? <CanvasView uri={shownCanvas} /> : <><Icon name="film-outline" size={30} color={colors.muted} /><T muted size={12} style={{ marginTop: 6 }}>{t('canvasAdd')}</T></>}
          </Press>
        </View>

        <View style={[card, { flexDirection: dir, alignItems: 'center', gap: 14, padding: 16 }]}>
          <View style={{ flex: 1, gap: 3 }}>
            <T weight="bold" size={15}>{t('studioVisible')}</T>
            <T muted size={13}>{t('studioVisibleHint')}</T>
          </View>
          <Switch value={visible} onValueChange={setVisible} />
        </View>

        {visible && (day || !track?.published || wasDay) ? (
          <Press onPress={() => setPicking(true)} scaleTo={0.985} style={[card, { flexDirection: dir, alignItems: 'center', gap: 14, padding: 16 }]}>
            <Icon name="calendar-outline" size={24} />
            <View style={{ flex: 1, gap: 3 }}>
              <T weight="bold" size={15}>{t('outWhen')}</T>
              <T muted size={13}>{day ? whenLabel(day, lang) : t(track?.published ? 'outAlready' : 'outAsReady')}</T>
            </View>
            {day ? <Press onPress={() => setDay('')} hitSlop={10}><T weight="bold" size={14}>{t('outNowShort')}</T></Press> : <Icon name="chevron-forward" size={18} color={colors.muted} flip />}
          </Press>
        ) : null}
        <Sheet open={picking} onClose={() => setPicking(false)} title={t('outWhen')}>
          <T muted size={13} style={{ textAlign: 'center', marginBottom: 12 }}>{t('outWhenHint')}</T>
          <WhenPicker value={day ? new Date(day) : null} onPick={(at) => { setDay(at ? at.toISOString() : ''); if (at) setPicking(false); }} />
        </Sheet>

        {track ? (
          <Press onPress={() => router.push({ pathname: '/edit-track', params: { id: String(track.id) } })} scaleTo={0.985} style={[card, { flexDirection: dir, alignItems: 'center', gap: 14, padding: 16 }]}>
            <Icon name="options-outline" size={24} />
            <View style={{ flex: 1, gap: 3 }}><T weight="bold" size={15}>{t('songDetails')}</T><T muted size={13}>{t('songDetailsHint')}</T></View>
            <Icon name="chevron-forward" size={18} color={colors.muted} flip />
          </Press>
        ) : null}
        {track && rights ? (
          <Press onPress={() => router.push({ pathname: '/song-rights', params: { id: String(track.id) } })} scaleTo={0.985} style={[card, { flexDirection: dir, alignItems: 'center', gap: 14, padding: 16 }]}>
            <Icon name="w-licence" size={24} /><T weight="bold" size={15} style={{ flex: 1 }}>{t('rights')}</T><Icon name="chevron-forward" size={18} color={colors.muted} flip />
          </Press>
        ) : null}
        {track ? <SongNumbers id={track.id} /> : null}
        {track && Object.keys(track.reactions || {}).length ? (
          <View style={[card, { padding: 16, flexDirection: dir, flexWrap: 'wrap', gap: 12 }]}>
            {Object.entries(track.reactions || {}).sort((a, b) => b[1] - a[1]).map(([e, n]) => <T key={e} size={15}>{e} {short(n)}</T>)}
          </View>
        ) : null}

        {track ? <TrackExtras id={track.id} /> : null}

        {track && !track.fromYoutube ? (
          <Press onPress={remove} scaleTo={0.96} style={{ alignSelf: 'center', padding: 10 }}>
            <T weight="bold" size={15} style={{ color: colors.danger }}>{t('studioDelete')}</T>
          </Press>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
