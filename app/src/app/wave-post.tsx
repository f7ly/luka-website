// Post a wave, like TikTok. The media comes from the camera or the in-app gallery (or the system
// picker on phones without them yet). Edit: Add sound, where it starts, how loud, and text on top
// (drag it around). Then the post screen: a title and description, the cover (automatic, or pick
// one), more photos, #/@, location, who can view, more options, Drafts and Post. The trdd is never
// mixed into the file; it plays from the song itself in step with the wave.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, Switch, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SoundPicker } from '../components/SoundPicker';
import { Cover, GlassIcon, Icon, Press, T } from '../components/ui';
import { OverlayText, OVERLAY_COLORS } from '../components/WaveOverlays';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { cameraReady, removeDraft, saveDraft, takeDraft, takeHandOver, type Media, type Overlay } from '../lib/waveDraft';
import { clock, MAX_WAVE_SECONDS, type Wave } from '../lib/waves';

const PHOTO_SECONDS = 10;
const MAX_PHOTOS = 35;
const slideLength = (n: number) => Math.min(MAX_WAVE_SECONDS, Math.max(PHOTO_SECONDS, n * 3));
const LOCATIONS = 'luka.waveLocations';

async function asJpeg(a: { uri: string; width?: number; height?: number }): Promise<Media> {
  let out = { uri: a.uri, width: a.width || 0, height: a.height || 0 };
  try {
    const IM = require('expo-image-manipulator');
    out = await IM.manipulateAsync(a.uri, out.width > 1440 ? [{ resize: { width: 1440 } }] : [], { compress: 0.86, format: IM.SaveFormat.JPEG });
  } catch { /* sent as it is */ }
  return { uri: out.uri, type: 'photo', width: out.width, height: out.height, duration: 0 };
}

export default function WavePost() {
  const params = useLocalSearchParams<{ sound?: string; caption?: string; pick?: string }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const music = usePlayer();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [first] = useState(() => ({ draft: takeDraft(), media: takeHandOver() }));
  const d = first.draft;
  const [draftId] = useState(() => d?.id || Date.now().toString(36));
  const [media, setMedia] = useState<Media[]>(d?.media || first.media || []);
  const [track, setTrack] = useState<Track | null>(() => {
    const id = d ? d.trackId : params.sound ? Number(params.sound) : null;
    return id ? catalog.byId(id) || null : null;
  });
  const [start, setStart] = useState(d?.soundStart || 0);
  const [soundVol, setSoundVol] = useState(d?.soundVolume ?? 1);
  const [videoVol, setVideoVol] = useState(d?.videoVolume ?? 1);
  const [title, setTitle] = useState(d?.title || '');
  const [caption, setCaption] = useState(d?.caption ?? String(params.caption || ''));
  const [location, setLocation] = useState(d?.location || '');
  const [visibility, setVisibility] = useState<'everyone' | 'followers' | 'me'>(d?.visibility || 'everyone');
  const [comments, setComments] = useState(d?.allowComments ?? true);
  const [downloads, setDownloads] = useState(d?.allowDownload ?? true);
  const [ai, setAi] = useState(d?.ai ?? false);
  const [overlays, setOverlays] = useState<Overlay[]>(d?.overlays || []);
  const [cover, setCover] = useState<string | null>(d?.cover || null);
  const artist = account.listener?.artist;
  const [asArtist, setAsArtist] = useState(Boolean(account.asArtist && artist));
  const [picker, setPicker] = useState(false);
  const [step, setStep] = useState<'edit' | 'details'>('edit');
  const [posting, setPosting] = useState('');
  const [sheet, setSheet] = useState<'' | 'location' | 'visibility' | 'more'>('');
  const [editing, setEditing] = useState<{ index: number; o: Overlay } | null>(null);
  const [recentPlaces, setRecentPlaces] = useState<string[]>([]);
  const thumbRef = useRef<any>(null);
  const [thumb, setThumb] = useState<any>(null);
  const captionRef = useRef<any>(null);
  const [slide, setSlide] = useState(0);

  const video = media[0] && media[0].type === 'video' ? media[0] : null;
  const photos = media.filter((m) => m.type === 'photo');
  const isPhoto = !video && photos.length > 0;
  const length = video ? video.duration : slideLength(photos.length);

  useEffect(() => { AsyncStorage.getItem(LOCATIONS).then((v) => setRecentPlaces(JSON.parse(v || '[]'))).catch(() => {}); }, []);

  const pickCover = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [3, 4], quality: 0.9 } as any);
    if (!r.canceled && r.assets?.[0]) setCover((await asJpeg(r.assets[0])).uri);
  };
  // Phones without the camera part: the system picker (several photos, or one video).
  const pick = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert(t('videoAccess')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos', 'images'], allowsEditing: false, allowsMultipleSelection: true, selectionLimit: MAX_PHOTOS, orderedSelection: true,
      videoMaxDuration: MAX_WAVE_SECONDS, quality: 1,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
      videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    } as any);
    if (result.canceled || !result.assets?.length) { if (!media.length && Platform.OS !== 'web') router.back(); return; }
    const isImage = (a: any) => a.type === 'image' || /^image\//.test(a.mimeType || '');
    const v = result.assets.find((a) => !isImage(a));
    if (v) {
      const seconds = Platform.OS === 'web' ? (v.duration || 0) : (v.duration || 0) / 1000;
      if (seconds > MAX_WAVE_SECONDS + 1) { Alert.alert(t('waveTooLong')); return; }
      setMedia([{ uri: v.uri, type: 'video', width: v.width || 0, height: v.height || 0, duration: seconds }]);
      return;
    }
    setMedia(await Promise.all(result.assets.map(asJpeg)));
  };
  const addPhotos = async () => {
    const left = MAX_PHOTOS - photos.length;
    if (left <= 0) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: left, orderedSelection: true, quality: 1 } as any);
    if (r.canceled || !r.assets?.length) return;
    const more = await Promise.all(r.assets.slice(0, left).map(asJpeg));
    setMedia((m) => [...m.filter((x) => x.type === 'photo'), ...more]);
  };
  useEffect(() => {
    if (music.playing) music.toggle();
    if (media.length) return;
    // With the camera in the app, making a wave starts there; otherwise the library opens.
    if (cameraReady && !params.pick) { router.replace({ pathname: '/wave-create', params: { ...(params.sound ? { sound: params.sound } : {}), ...(params.caption ? { caption: params.caption } : {}) } }); return; }
    if (Platform.OS !== 'web') pick();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const player = useVideoPlayer(video ? video.uri : null, (p) => { p.loop = true; p.audioMixingMode = 'mixWithOthers'; });
  const sound = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  // Preview: the video and the sound together, from the chosen start.
  useEffect(() => {
    if (!media.length) return;
    try { if (track?.audioUrl) { sound.volume = soundVol; sound.seekTo(start); sound.play(); } } catch { /* not ready */ }
    try { if (video) { player.volume = videoVol; player.muted = videoVol <= 0.01; player.currentTime = 0; player.play(); } } catch { /* not ready */ }
    if (video || !track?.audioUrl) return;
    const timer = setInterval(() => { try { sound.seekTo(start); } catch { /* gone */ } }, length * 1000);
    return () => clearInterval(timer);
  }, [media[0]?.uri, track?.id, start, length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { player.volume = videoVol; player.muted = videoVol <= 0.01; } catch { /* gone */ } }, [videoVol]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { sound.volume = soundVol; } catch { /* gone */ } }, [soundVol]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { try { player.pause(); sound.pause(); } catch { /* gone */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const sub = player.addListener('playToEnd', () => { if (track?.audioUrl) { try { sound.seekTo(start); } catch { /* gone */ } } });
    return () => sub.remove();
  }, [player, track?.id, start]); // eslint-disable-line react-hooks/exhaustive-deps
  // Photos turn over on their own in the editor, like they will in the feed.
  useEffect(() => {
    if (photos.length < 2 || step !== 'edit') return;
    const id = setInterval(() => setSlide((s) => (s + 1) % photos.length), (length / photos.length) * 1000);
    return () => clearInterval(id);
  }, [photos.length, step, length]);
  // A still from the video for its cover (grids and while loading).
  useEffect(() => {
    if (!video || Platform.OS === 'web') return;
    (player as any).generateThumbnailsAsync?.([Math.min(0.5, video.duration / 2)]).then((list: any[]) => setThumb(list?.[0] || null)).catch(() => {});
  }, [video?.uri]); // eslint-disable-line react-hooks/exhaustive-deps

  const soundLength = Number((sound as any)?.duration) || 0;
  const starts = (() => {
    const end = Math.max(0, (soundLength || 240) - Math.min(15, length || 15));
    const out: number[] = [];
    for (let s = 0; s <= end && out.length < 24; s += 10) out.push(s);
    return out;
  })();

  const draftNow = () => ({
    id: draftId, media, trackId: track?.id || null, soundStart: start, soundVolume: soundVol, videoVolume: videoVol,
    title, caption, location, visibility, allowComments: comments, allowDownload: downloads, ai, overlays, cover, savedAt: '',
  });
  const keepDraft = async () => {
    try { player.pause(); sound.pause(); } catch { /* gone */ }
    await saveDraft(draftNow());
    router.back();
  };
  const leave = () => {
    if (!media.length) { router.back(); return; }
    Alert.alert(t('leaveWave'), '', [
      { text: t('saveDraft'), onPress: keepDraft },
      { text: t('discard'), style: 'destructive', onPress: () => router.back() },
      { text: t('cancel'), style: 'cancel' },
    ]);
  };

  const makePoster = async (): Promise<Blob | null> => {
    try {
      if (Platform.OS === 'web') {
        const el = document.createElement('video');
        el.src = video!.uri; el.muted = true; el.playsInline = true; el.crossOrigin = 'anonymous';
        await new Promise<void>((done, fail) => { el.onloadeddata = () => done(); el.onerror = () => fail(new Error('x')); });
        el.currentTime = Math.min(0.5, (el.duration || 1) / 2);
        await new Promise<void>((done) => { el.onseeked = () => done(); });
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 720 / Math.max(el.videoWidth, 1));
        canvas.width = Math.round(el.videoWidth * scale); canvas.height = Math.round(el.videoHeight * scale);
        canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height);
        return await new Promise((done) => canvas.toBlob((b) => done(b), 'image/jpeg', 0.8));
      }
      if (!thumb || !thumbRef.current) return null;
      const { captureRef } = require('react-native-view-shot');
      const file = await captureRef(thumbRef, { format: 'jpg', quality: 0.8, result: 'tmpfile' });
      return await (await fetch(file)).blob();
    } catch { return null; }
  };

  const put = async (url: string, uri: string, type: string) => {
    const body = await (await fetch(uri)).blob();
    const r = await fetch(url, { method: 'PUT', headers: { 'content-type': type, 'x-upsert': 'true' }, body });
    if (!r.ok) throw new Error(t('uploadFailed'));
  };
  const post = async () => {
    if (!media.length || posting) return;
    try {
      setPosting(t('postingWave'));
      try { player.pause(); sound.pause(); } catch { /* gone */ }
      const main = media[0];
      const ext = main.type === 'photo' ? 'jpg' : /\.mov$/i.test(main.uri) ? 'mov' : /\.webm$/i.test(main.uri) ? 'webm' : 'mp4';
      const type = main.type === 'photo' ? 'image/jpeg' : ext === 'mov' ? 'video/quicktime' : ext === 'webm' ? 'video/webm' : 'video/mp4';
      const extra = isPhoto ? photos.slice(1) : [];
      type Slot = { url: string; path: string };
      const slots = await api<{ video: Slot; poster: Slot; more?: Slot[] }>('/api/app/w/upload', { method: 'POST', body: { ext, more: extra.length }, token: account.token });
      await put(slots.video.url, main.uri, type);
      for (let i = 0; i < extra.length; i++) {
        setPosting(`${t('postingWave')} ${i + 2}/${photos.length}`);
        await put(slots.more![i].url, extra[i].uri, 'image/jpeg');
      }
      const posterBlob = cover ? await (await fetch(cover)).blob().catch(() => null) : isPhoto ? null : await makePoster();
      let poster = '';
      if (posterBlob) {
        const p = await fetch(slots.poster.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' }, body: posterBlob }).catch(() => null);
        if (p?.ok) poster = slots.poster.path;
      }
      const r = await api<{ wave: Wave }>('/api/app/w/waves', { method: 'POST', token: account.token, body: {
        video: slots.video.path, poster, photos: (slots.more || []).slice(0, extra.length).map((s) => s.path),
        title: title.trim(), caption: caption.trim(), location: location.trim(), trackId: track?.id || null, soundStart: start,
        soundVolume: track ? soundVol : 0, videoVolume: videoVol, duration: length, width: main.width, height: main.height,
        allowComments: comments, allowDownload: downloads, ai, asArtist, visibility, overlays,
      } });
      if (location.trim()) AsyncStorage.setItem(LOCATIONS, JSON.stringify([location.trim(), ...recentPlaces.filter((x) => x !== location.trim())].slice(0, 8))).catch(() => {});
      if (d) removeDraft(d.id).catch(() => {});
      router.replace({ pathname: '/wave', params: { id: String(r.wave.id), list: asArtist && artist ? `artist:${artist.id}` : `person:${account.listener?.id}` } });
    } catch (problem: any) {
      setPosting('');
      Alert.alert(problem?.message || t('somethingWrong'));
    }
  };

  if (!media.length) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        {cameraReady && !params.pick ? null : (
          <Press onPress={pick} style={{ paddingHorizontal: 22, height: 46, borderRadius: 23, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" style={{ color: '#fff' }}>{t('pickVideo')}</T>
          </Press>
        )}
        <View style={{ position: 'absolute', top: insets.top + 6, left: 12 }}><GlassIcon icon="close" onPress={() => router.back()} label={t('cancel')} /></View>
      </View>
    );
  }

  const shape = media[0];
  const tall = shape.height > shape.width * 1.2 || !shape.width;
  const coverUri = cover || (isPhoto ? photos[0].uri : null);
  const visLabel = visibility === 'everyone' ? t('everyoneCanView') : visibility === 'followers' ? t('followersCanView') : t('onlyYouCanView');
  const visIcon = visibility === 'everyone' ? 'earth-outline' : visibility === 'followers' ? 'people-outline' : 'lock-closed-outline';
  const row = (icon: any, label: string, value: string, onPress: () => void) => (
    <Press onPress={onPress} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 14 }}>
      <Icon name={icon} size={21} />
      <T weight="medium" size={15} style={{ flex: 1 }} numberOfLines={1}>{label}</T>
      {value ? <T muted size={13} numberOfLines={1} style={{ maxWidth: 140 }}>{value}</T> : null}
      <Icon name="chevron-forward" size={16} color={colors.faint} flip />
    </Press>
  );
  const insert = (mark: string) => { setCaption((c) => (c && !/\s$/.test(c) ? c + ' ' : c) + mark); setTimeout(() => captionRef.current?.focus(), 50); };

  if (step === 'details') {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <Press onPress={() => setStep('edit')} hitSlop={10} style={{ width: 44 }}><Icon name="chevron-back" size={28} flip /></Press>
          <View style={{ flex: 1 }} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 120 }}>
          <View style={{ flexDirection: dir, gap: 12 }}>
            <View style={{ flex: 1 }}>
              <TextInput value={title} onChangeText={setTitle} placeholder={t('waveTitle')} placeholderTextColor={colors.faint} maxLength={90}
                style={{ color: colors.text, fontFamily: font.bold, fontSize: 18, paddingVertical: 6, writingDirection: 'auto' } as any} />
              <TextInput ref={captionRef} value={caption} onChangeText={setCaption} placeholder={t('waveDescription')} placeholderTextColor={colors.faint} multiline maxLength={2200}
                style={{ minHeight: 96, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlignVertical: 'top', writingDirection: 'auto' } as any} />
            </View>
            <View style={{ width: 96, height: 128, borderRadius: 8, overflow: 'hidden', backgroundColor: '#111' }}>
              <Press onPress={pickCover} style={{ flex: 1 }}>
                {coverUri ? <Image source={{ uri: coverUri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  : thumb ? <Image source={thumb} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  : <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="cover" nativeControls={false} />}
                <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center' }}>
                  <T weight="bold" size={11} style={{ color: '#fff' }}>{t('editCover')}</T>
                </View>
              </Press>
            </View>
          </View>
          {isPhoto ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 10 }}>
              {photos.map((p, i) => (
                <View key={p.uri + i}>
                  <Image source={{ uri: p.uri }} style={{ width: 64, height: 86, borderRadius: 6, backgroundColor: '#111' }} contentFit="cover" />
                  {photos.length > 1 ? (
                    <Pressable hitSlop={6} onPress={() => setMedia((m) => m.filter((_, j) => j !== i))} style={{ position: 'absolute', top: 3, right: 3, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="close" size={13} color="#fff" />
                    </Pressable>
                  ) : null}
                </View>
              ))}
              {photos.length < MAX_PHOTOS ? (
                <Press onPress={addPhotos} style={{ width: 64, height: 86, borderRadius: 6, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="add" size={28} />
                </Press>
              ) : null}
            </ScrollView>
          ) : null}
          <View style={{ flexDirection: dir, gap: 8, marginTop: 6, marginBottom: 6 }}>
            {[['#', t('hashtags')], ['@', t('mention')]].map(([mark, label]) => (
              <Press key={mark} onPress={() => insert(mark)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 32, borderRadius: 6, backgroundColor: colors.surface }}>
                <T weight="bold" size={14}>{mark}</T><T weight="medium" size={13}>{label}</T>
              </Press>
            ))}
          </View>
          <View style={{ height: 0.5, backgroundColor: colors.faint, opacity: 0.5, marginVertical: 6 }} />
          {row('location-outline', t('location'), location, () => setSheet('location'))}
          {!location && recentPlaces.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 6 }}>
              {recentPlaces.map((p) => (
                <Press key={p} onPress={() => setLocation(p)} style={{ paddingHorizontal: 12, height: 30, borderRadius: 6, backgroundColor: colors.surface, justifyContent: 'center' }}>
                  <T size={13}>{p}</T>
                </Press>
              ))}
            </ScrollView>
          ) : null}
          {row(visIcon, visLabel, '', () => setSheet('visibility'))}
          {row('ellipsis-horizontal', t('waveMoreOptions'), '', () => setSheet('more'))}
          {track ? (
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 14 }}>
              <Icon name="musical-notes-outline" size={21} />
              <T size={14} numberOfLines={1} style={{ flex: 1 }}>{track.title} · {catalog.artistOf(track).name}</T>
            </View>
          ) : null}
        </ScrollView>
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 14, flexDirection: dir, gap: 10 }}>
          <Press onPress={keepDraft} disabled={Boolean(posting)} style={{ flex: 1, height: 50, borderRadius: 8, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
            <Icon name="document-outline" size={18} />
            <T weight="bold" size={16}>{t('drafts')}</T>
          </Press>
          <Press onPress={post} disabled={Boolean(posting)} style={{ flex: 1.3, height: 50, borderRadius: 8, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
            {posting ? <ActivityIndicator color="#fff" /> : <Icon name="arrow-up" size={18} color="#fff" />}
            <T weight="bold" size={16} numberOfLines={1} style={{ color: '#fff' }}>{posting || t('post')}</T>
          </Press>
        </View>
        {/* Off screen: the still used for the wave's cover. */}
        {thumb ? <View ref={thumbRef} collapsable={false} style={{ position: 'absolute', left: -2000, width: 360, height: Math.round(360 * (shape.height / Math.max(shape.width, 1))) }}><Image source={thumb} style={{ width: '100%', height: '100%' }} /></View> : null}

        <Sheet open={sheet === 'location'} onClose={() => setSheet('')} title={t('location')}>
          <LocationPicker value={location} recent={recentPlaces} onPick={(v) => { setLocation(v); setSheet(''); }} />
        </Sheet>
        <Sheet open={sheet === 'visibility'} onClose={() => setSheet('')} title={t('whoCanWatch')}>
          {([['everyone', t('everyone'), 'earth-outline'], ['followers', t('followersOnly'), 'people-outline'], ['me', t('onlyMe'), 'lock-closed-outline']] as const).map(([k, label, icon]) => (
            <Press key={k} onPress={() => { setVisibility(k); setSheet(''); }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 14 }}>
              <Icon name={icon} size={21} />
              <T weight="medium" size={15} style={{ flex: 1 }}>{label}</T>
              <Icon name={visibility === k ? 'radio-button-on' : 'radio-button-off'} size={22} color={visibility === k ? '#fe2c55' : colors.faint} />
            </Press>
          ))}
        </Sheet>
        <Sheet open={sheet === 'more'} onClose={() => setSheet('')} title={t('waveMoreOptions')}>
          {[[t('allowComments'), comments, setComments], [t('waveDownloads'), downloads, setDownloads], [t('aiGenerated'), ai, setAi]].map(([label, on, set]: any) => (
            <View key={label} style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 }}>
              <T weight="medium" size={15} style={{ flex: 1 }}>{label}</T>
              <Switch value={on} onValueChange={set} />
            </View>
          ))}
          <T muted size={12} style={{ marginBottom: 8 }}>{t('aiGeneratedHint')}</T>
          {artist ? (
            <View style={{ gap: 8, paddingVertical: 8 }}>
              <T muted weight="bold" size={13}>{t('postAs')}</T>
              <View style={{ flexDirection: dir, gap: 8 }}>
                {[false, true].map((a) => (
                  <Press key={String(a)} onPress={() => setAsArtist(a)} style={{ paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, borderColor: asArtist === a ? colors.text : colors.faint, backgroundColor: asArtist === a ? colors.text : 'transparent', justifyContent: 'center' }}>
                    <T weight="bold" size={13} style={{ color: asArtist === a ? colors.bg : colors.text }}>{a ? artist.name : account.listener?.name}</T>
                  </Press>
                ))}
              </View>
            </View>
          ) : null}
        </Sheet>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {video
        ? <VideoView player={player} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit={tall ? 'cover' : 'contain'} nativeControls={false} />
        : <Image source={{ uri: photos[Math.min(slide, photos.length - 1)].uri }} transition={250} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit={tall ? 'cover' : 'contain'} />}
      {overlays.map((o, i) => (
        <Draggable key={i} o={o} w={screen.width} h={screen.height}
          onMove={(x, y) => setOverlays((l) => l.map((v, j) => (j === i ? { ...v, x, y } : v)))}
          onTap={() => setEditing({ index: i, o })} />
      ))}
      {photos.length > 1 ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 54, alignSelf: 'center', flexDirection: 'row', gap: 4 }}>
          {photos.map((_, i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === slide ? '#fff' : 'rgba(255,255,255,0.4)' }} />)}
        </View>
      ) : null}
      <View style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <GlassIcon icon="close" onPress={leave} label={t('cancel')} />
        <Press onPress={() => setPicker(true)} scaleTo={0.95} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '62%', paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <Icon name="musical-notes" size={15} color="#fff" />
          <T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{track ? track.title : t('addSound')}</T>
          {track ? <Pressable onPress={() => setTrack(null)} hitSlop={8}><Icon name="close-circle" size={16} color="#fff" /></Pressable> : null}
        </Press>
        <View style={{ width: 44 }} />
      </View>
      {/* Tools on the side, like TikTok */}
      <View style={{ position: 'absolute', top: insets.top + 64, right: 6, width: 56, gap: 18, alignItems: 'center' }}>
        <Press onPress={() => setEditing({ index: -1, o: { text: '', x: 0.5, y: 0.4, color: '#ffffff', style: 'plain', size: 26 } })} style={{ alignItems: 'center', gap: 2 }}>
          <T weight="bold" size={24} style={{ color: '#fff' }}>Aa</T>
          <T size={10} style={{ color: '#fff' }}>{t('text')}</T>
        </Press>
        {isPhoto && photos.length < MAX_PHOTOS ? (
          <Press onPress={addPhotos} style={{ alignItems: 'center', gap: 2 }}>
            <Icon name="images-outline" size={25} color="#fff" />
            <T size={10} style={{ color: '#fff' }}>{t('addPhotos')}</T>
          </Press>
        ) : null}
      </View>

      {/* Sound start and loudness */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 84, gap: 12 }}>
        {track ? (
          <View style={{ gap: 6 }}>
            <T weight="bold" size={12} style={{ color: '#fff', paddingHorizontal: 16 }}>{t('soundStarts')} {clock(start)}</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
              {starts.map((s) => (
                <Press key={s} onPress={() => setStart(s)} style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, backgroundColor: start === s ? '#fff' : 'rgba(0,0,0,0.5)', justifyContent: 'center' }}>
                  <T weight="bold" size={12} style={{ color: start === s ? '#000' : '#fff' }}>{clock(s)}</T>
                </Press>
              ))}
            </ScrollView>
          </View>
        ) : null}
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          {track ? <Level label={t('soundVolume')} value={soundVol} onChange={setSoundVol} icon={<Cover uri={track.cover} size={22} radius={4} />} /> : null}
          {video ? <Level label={t('originalVolume')} value={videoVol} onChange={setVideoVol} icon={<Icon name="videocam" size={18} color="#fff" />} /> : null}
        </View>
      </View>

      <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 14, flexDirection: 'row', gap: 10 }}>
        <Press onPress={keepDraft} style={{ flex: 1, height: 50, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={15} style={{ color: '#fff' }}>{t('saveDraft')}</T>
        </Press>
        <Press onPress={() => { setEditing(null); setStep('details'); }} style={{ flex: 1, height: 50, borderRadius: 8, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={15} style={{ color: '#fff' }}>{t('next')}</T>
        </Press>
      </View>
      <SoundPicker open={picker} onClose={() => setPicker(false)} onPick={(x) => { setTrack(x); setStart(0); setPicker(false); }} />
      {editing ? (
        <TextTool start={editing.o} canDelete={editing.index >= 0}
          onDone={(o) => {
            setOverlays((l) => (!o.text.trim() ? l.filter((_, j) => j !== editing.index) : editing.index < 0 ? [...l, o].slice(0, 10) : l.map((v, j) => (j === editing.index ? o : v))));
            setEditing(null);
          }}
          onDelete={() => { setOverlays((l) => l.filter((_, j) => j !== editing.index)); setEditing(null); }} />
      ) : null}
    </View>
  );
}

/** Text on the wave: drag to move, tap to change. */
function Draggable({ o, w, h, onMove, onTap }: { o: Overlay; w: number; h: number; onMove: (x: number, y: number) => void; onTap: () => void }) {
  const at = useRef({ x: o.x, y: o.y });
  at.current = { x: o.x, y: o.y };
  const moved = useRef(false);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { moved.current = false; (pan as any).from = { ...at.current }; },
    onPanResponderMove: (_, g) => {
      if (Math.abs(g.dx) + Math.abs(g.dy) > 4) moved.current = true;
      const from = (pan as any).from;
      onMove(Math.max(0.05, Math.min(0.95, from.x + g.dx / w)), Math.max(0.08, Math.min(0.85, from.y + g.dy / h)));
    },
    onPanResponderRelease: () => { if (!moved.current) onTap(); },
  })).current;
  return (
    <View {...pan.panHandlers} style={{ position: 'absolute', left: o.x * w - w * 0.42, top: o.y * h - 24, width: w * 0.84, alignItems: 'center' }}>
      <OverlayText o={o} />
    </View>
  );
}

function TextTool({ start, canDelete, onDone, onDelete }: { start: Overlay; canDelete: boolean; onDone: (o: Overlay) => void; onDelete: () => void }) {
  const { t } = useSettings();
  const insets = useSafeAreaInsets();
  const [o, setO] = useState(start);
  const styles: Overlay['style'][] = ['plain', 'box', 'outline'];
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Press onPress={() => setO({ ...o, style: styles[(styles.indexOf(o.style) + 1) % styles.length] })} style={{ width: 40, height: 40, borderRadius: 8, borderWidth: 1.5, borderColor: '#fff', backgroundColor: o.style === 'box' ? '#fff' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={18} style={{ color: o.style === 'box' ? '#000' : '#fff' }}>A</T>
        </Press>
        <View style={{ flexDirection: 'row', gap: 18 }}>
          {canDelete ? <Press onPress={onDelete} hitSlop={8}><Icon name="trash-outline" size={24} color="#fff" /></Press> : null}
          <Press onPress={() => onDone(o)} hitSlop={8}><T weight="bold" size={17} style={{ color: '#fff' }}>{t('done')}</T></Press>
        </View>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
        <OverlayText o={o} input={(style) => (
          <TextInput autoFocus value={o.text} onChangeText={(text) => setO({ ...o, text })} multiline maxLength={120} placeholder={t('typeSomething')} placeholderTextColor="rgba(255,255,255,0.6)"
            style={[style, { minWidth: 60, writingDirection: 'auto' }] as any} />
        )} />
      </View>
      <View style={{ paddingBottom: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20 }}>
          <Icon name="text" size={16} color="#fff" />
          {[18, 26, 36, 48].map((s) => (
            <Press key={s} onPress={() => setO({ ...o, size: s })} style={{ paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: o.size === s ? '#fff' : 'rgba(255,255,255,0.2)', justifyContent: 'center' }}>
              <T weight="bold" size={12} style={{ color: o.size === s ? '#000' : '#fff' }}>{s}</T>
            </Press>
          ))}
        </View>
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 20 }}>
          {OVERLAY_COLORS.map((c) => (
            <Press key={c} onPress={() => setO({ ...o, color: c })} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, borderWidth: o.color === c ? 3 : 1.5, borderColor: '#fff' }}><View /></Press>
          ))}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { colors } = useSettings();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingHorizontal: 18, paddingTop: 10, paddingBottom: insets.bottom + 14 }}>
          <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.faint, marginBottom: 10 }} />
          <T weight="bold" size={16} style={{ textAlign: 'center', marginBottom: 8 }}>{title}</T>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function LocationPicker({ value, recent, onPick }: { value: string; recent: string[]; onPick: (v: string) => void }) {
  const { t, colors, font } = useSettings();
  const [q, setQ] = useState(value);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 42, borderRadius: 8, backgroundColor: colors.surface }}>
        <Icon name="search" size={16} color={colors.faint} />
        <TextInput autoFocus value={q} onChangeText={setQ} placeholder={t('searchLocation')} placeholderTextColor={colors.faint} returnKeyType="done" onSubmitEditing={() => onPick(q.trim())}
          style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15 } as any} />
      </View>
      {q.trim() ? (
        <Press onPress={() => onPick(q.trim())} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <Icon name="location" size={18} color="#fe2c55" /><T weight="bold" size={15}>{q.trim()}</T>
        </Press>
      ) : null}
      {recent.filter((p) => !q || p.toLowerCase().includes(q.toLowerCase())).map((p) => (
        <Press key={p} onPress={() => onPick(p)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <Icon name="time-outline" size={18} /><T size={15}>{p}</T>
        </Press>
      ))}
      {value ? <Press onPress={() => onPick('')} style={{ paddingVertical: 10 }}><T weight="bold" size={14} style={{ color: '#fe2c55' }}>{t('removeLocation')}</T></Press> : null}
    </View>
  );
}

/** A loudness bar: tap or drag along it to set 0–100%. */
function Level({ label, value, onChange, icon }: { label: string; value: number; onChange: (v: number) => void; icon: React.ReactNode }) {
  const width = useRef(1);
  const set = (x: number) => onChange(Math.max(0, Math.min(1, x / width.current)));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 22, alignItems: 'center' }}>{icon}</View>
      <T weight="bold" size={12} style={{ color: '#fff', width: 64 }} numberOfLines={1}>{label}</T>
      <View onLayout={(e) => { width.current = e.nativeEvent.layout.width; }} style={{ flex: 1, height: 28, justifyContent: 'center' }}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => set(e.nativeEvent.locationX)} onResponderMove={(e) => set(e.nativeEvent.locationX)}>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)' }}>
          <View style={{ width: `${Math.round(value * 100)}%`, height: 4, borderRadius: 2, backgroundColor: '#fff' }} />
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', left: `${Math.round(value * 100)}%`, marginLeft: -8, width: 16, height: 16, borderRadius: 8, backgroundColor: '#fff' }} />
      </View>
      <T weight="bold" size={12} style={{ color: '#fff', width: 36, textAlign: 'right' }}>{Math.round(value * 100)}%</T>
    </View>
  );
}
