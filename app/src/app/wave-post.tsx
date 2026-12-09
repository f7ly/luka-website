// Post a wave, like TikTok: pick a video (up to a minute, trimmed on the phone), add a sound from
// LuKa's trdds (Add sound at the top), choose where the sound starts and how loud each part is,
// write a caption, then Post. The video and its cover go straight to storage; the trdd is never
// mixed into the file, so it plays from the song itself in step with the video.
import * as ImagePicker from 'expo-image-picker';
import { useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SoundPicker } from '../components/SoundPicker';
import { Cover, GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { clock, MAX_WAVE_SECONDS, type Wave } from '../lib/waves';

type Picked = { uri: string; duration: number; width: number; height: number; ext: string; type: string; photo?: boolean };
const PHOTO_SECONDS = 10;

export default function WavePost() {
  const { sound: soundParam, caption: captionParam } = useLocalSearchParams<{ sound?: string; caption?: string }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const music = usePlayer();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [video, setVideo] = useState<Picked | null>(null);
  const [track, setTrack] = useState<Track | null>(soundParam ? catalog.byId(Number(soundParam)) || null : null);
  const [start, setStart] = useState(0);
  const [soundVol, setSoundVol] = useState(1);
  const [videoVol, setVideoVol] = useState(1);
  const [caption, setCaption] = useState(String(captionParam || ''));
  const [visibility, setVisibility] = useState<'everyone' | 'followers' | 'me'>('everyone');
  const [comments, setComments] = useState(true);
  const artist = account.listener?.artist;
  const [asArtist, setAsArtist] = useState(Boolean(account.asArtist && artist));
  const [picker, setPicker] = useState(false);
  const [step, setStep] = useState<'edit' | 'details'>('edit');
  const [posting, setPosting] = useState('');
  const thumbRef = useRef<any>(null);
  const [thumb, setThumb] = useState<any>(null);
  const [cover, setCover] = useState<string | null>(null);
  const pickCover = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [3, 4], quality: 0.9 } as any);
    if (!r.canceled && r.assets?.[0]) setCover(r.assets[0].uri);
  };

  const pick = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert(t('videoAccess')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos', 'images'], allowsEditing: false, videoMaxDuration: MAX_WAVE_SECONDS, quality: 1,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
      videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    } as any);
    if (result.canceled || !result.assets?.[0]) { if (!video && Platform.OS !== 'web') router.back(); return; }
    const a = result.assets[0];
    if (a.type === 'image' || /^image\//.test(a.mimeType || '')) {
      // Photos go up as JPEG (HEIC doesn't show everywhere), no wider than 1440.
      let uri = a.uri; let width = a.width || 0; let height = a.height || 0;
      try {
        const IM = require('expo-image-manipulator');
        const out = await IM.manipulateAsync(a.uri, width > 1440 ? [{ resize: { width: 1440 } }] : [], { compress: 0.86, format: IM.SaveFormat.JPEG });
        uri = out.uri; width = out.width; height = out.height;
      } catch { /* sent as it is */ }
      setVideo({ uri, duration: PHOTO_SECONDS, width, height, ext: 'jpg', type: 'image/jpeg', photo: true });
      return;
    }
    const seconds = Platform.OS === 'web' ? (a.duration || 0) : (a.duration || 0) / 1000;
    if (seconds > MAX_WAVE_SECONDS + 1) { Alert.alert(t('waveTooLong')); return; }
    const type = a.mimeType || (/\.mov$/i.test(a.uri) ? 'video/quicktime' : 'video/mp4');
    const ext = type.includes('quicktime') ? 'mov' : type.includes('webm') ? 'webm' : 'mp4';
    setVideo({ uri: a.uri, duration: seconds, width: a.width || 0, height: a.height || 0, ext, type });
  };
  // On the phone the library opens at once; a browser only opens it from a tap.
  useEffect(() => { if (Platform.OS !== 'web') pick(); if (music.playing) music.toggle(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const player = useVideoPlayer(video && !video.photo ? video.uri : null, (p) => { p.loop = true; p.audioMixingMode = 'mixWithOthers'; });
  const sound = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  // Preview: the video and the sound together, from the chosen start.
  useEffect(() => {
    if (!video) return;
    try { if (track?.audioUrl) { sound.volume = soundVol; sound.seekTo(start); sound.play(); } } catch { /* not ready */ }
    try { if (!video.photo) { player.volume = videoVol; player.muted = videoVol <= 0.01; player.currentTime = 0; player.play(); } } catch { /* not ready */ }
    // A photo repeats its sound every few seconds, like it will in the feed.
    if (!video.photo || !track?.audioUrl) return;
    const timer = setInterval(() => { try { sound.seekTo(start); } catch { /* gone */ } }, PHOTO_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [video?.uri, track?.id, start]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { player.volume = videoVol; player.muted = videoVol <= 0.01; } catch { /* gone */ } }, [videoVol]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { sound.volume = soundVol; } catch { /* gone */ } }, [soundVol]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { try { player.pause(); sound.pause(); } catch { /* gone */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const sub = player.addListener('playToEnd', () => { if (track?.audioUrl) { try { sound.seekTo(start); } catch { /* gone */ } } });
    return () => sub.remove();
  }, [player, track?.id, start]); // eslint-disable-line react-hooks/exhaustive-deps
  // A still from the video for its cover (grids and while loading).
  useEffect(() => {
    if (!video || video.photo || Platform.OS === 'web') return;
    (player as any).generateThumbnailsAsync?.([Math.min(0.5, video.duration / 2)]).then((list: any[]) => setThumb(list?.[0] || null)).catch(() => {});
  }, [video?.uri]); // eslint-disable-line react-hooks/exhaustive-deps

  const soundLength = Number((sound as any)?.duration) || 0;
  const starts = (() => {
    const end = Math.max(0, (soundLength || 240) - Math.min(15, video?.duration || 15));
    const out: number[] = [];
    for (let s = 0; s <= end && out.length < 24; s += 10) out.push(s);
    return out;
  })();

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

  const post = async () => {
    if (!video || posting) return;
    try {
      setPosting(t('postingWave'));
      try { player.pause(); sound.pause(); } catch { /* gone */ }
      const slots = await api<{ video: { url: string; path: string }; poster: { url: string; path: string } }>('/api/app/w/upload', { method: 'POST', body: { ext: video.ext }, token: account.token });
      const file = await (await fetch(video.uri)).blob();
      const sent = await fetch(slots.video.url, { method: 'PUT', headers: { 'content-type': video.type, 'x-upsert': 'true' }, body: file });
      if (!sent.ok) throw new Error(t('uploadFailed'));
      const posterBlob = cover ? await (await fetch(cover)).blob().catch(() => null) : video.photo ? null : await makePoster();
      let poster = '';
      if (posterBlob) {
        const p = await fetch(slots.poster.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' }, body: posterBlob }).catch(() => null);
        if (p?.ok) poster = slots.poster.path;
      }
      const r = await api<{ wave: Wave }>('/api/app/w/waves', { method: 'POST', token: account.token, body: {
        video: slots.video.path, poster, caption: caption.trim(), trackId: track?.id || null, soundStart: start,
        soundVolume: track ? soundVol : 0, videoVolume: videoVol, duration: video.duration, width: video.width, height: video.height,
        allowComments: comments, asArtist, visibility,
      } });
      router.replace({ pathname: '/wave', params: { id: String(r.wave.id), list: asArtist && artist ? `artist:${artist.id}` : `person:${account.listener?.id}` } });
    } catch (problem: any) {
      setPosting('');
      Alert.alert(problem?.message || t('somethingWrong'));
    }
  };

  if (!video) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <Press onPress={pick} style={{ paddingHorizontal: 22, height: 46, borderRadius: 23, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" style={{ color: '#fff' }}>{t('pickVideo')}</T>
        </Press>
        <View style={{ position: 'absolute', top: insets.top + 6, left: 12 }}><GlassIcon icon="close" onPress={() => router.back()} label={t('cancel')} /></View>
      </View>
    );
  }

  const tall = video.height > video.width * 1.2 || !video.width;
  if (step === 'details') {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <GlassIcon icon="chevron-back" flip onPress={() => setStep('edit')} label={t('back')} />
          <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('postWave')}</T>
          <View style={{ width: 44 }} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: insets.bottom + 120 }}>
          <View style={{ flexDirection: dir, gap: 12 }}>
            <TextInput value={caption} onChangeText={setCaption} placeholder={t('waveCaption')} placeholderTextColor={colors.faint} multiline maxLength={300}
              style={{ flex: 1, minHeight: 120, color: colors.text, fontFamily: font.medium, fontSize: 16, textAlignVertical: 'top', writingDirection: 'auto' } as any} />
            <View style={{ width: 96, height: 128, borderRadius: 8, overflow: 'hidden', backgroundColor: '#111' }}>
              <Press onPress={pickCover} style={{ flex: 1 }}>
                {cover ? <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  : video.photo ? <Image source={{ uri: video.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  : <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="cover" nativeControls={false} />}
                <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center' }}>
                  <T weight="bold" size={11} style={{ color: '#fff' }}>{t('editCover')}</T>
                </View>
              </Press>
            </View>
          </View>
          {track ? (
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
              <Icon name="musical-notes" size={18} />
              <T size={14} numberOfLines={1} style={{ flex: 1 }}>{track.title} · {catalog.artistOf(track).name}</T>
            </View>
          ) : null}
          {artist ? (
            <View style={{ gap: 8 }}>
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
          <View style={{ gap: 8 }}>
            <T muted weight="bold" size={13}>{t('whoCanWatch')}</T>
            <View style={{ flexDirection: dir, gap: 8, flexWrap: 'wrap' }}>
              {([['everyone', t('everyone')], ['followers', t('followersOnly')], ['me', t('onlyMe')]] as const).map(([k, label]) => (
                <Press key={k} onPress={() => setVisibility(k)} style={{ paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, borderColor: visibility === k ? colors.text : colors.faint, backgroundColor: visibility === k ? colors.text : 'transparent', justifyContent: 'center' }}>
                  <T weight="bold" size={13} style={{ color: visibility === k ? colors.bg : colors.text }}>{label}</T>
                </Press>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
            <T weight="medium" size={15}>{t('allowComments')}</T>
            <Switch value={comments} onValueChange={setComments} />
          </View>
        </ScrollView>
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 14 }}>
          <Press onPress={post} disabled={Boolean(posting)} style={{ height: 50, borderRadius: 8, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
            {posting ? <ActivityIndicator color="#fff" /> : <Icon name="arrow-up" size={18} color="#fff" />}
            <T weight="bold" size={16} style={{ color: '#fff' }}>{posting || t('postWave')}</T>
          </Press>
        </View>
        {/* Off screen: the still used for the wave's cover. */}
        {thumb ? <View ref={thumbRef} collapsable={false} style={{ position: 'absolute', left: -2000, width: 360, height: Math.round(360 * (video.height / Math.max(video.width, 1))) }}><Image source={thumb} style={{ width: '100%', height: '100%' }} /></View> : null}
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {video.photo
        ? <Image source={{ uri: video.uri }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit={tall ? 'cover' : 'contain'} />
        : <VideoView player={player} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit={tall ? 'cover' : 'contain'} nativeControls={false} />}
      <View style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <GlassIcon icon="close" onPress={() => router.back()} label={t('cancel')} />
        <Press onPress={() => setPicker(true)} scaleTo={0.95} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '62%', paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <Icon name="musical-notes" size={15} color="#fff" />
          <T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{track ? track.title : t('addSound')}</T>
          {track ? <Pressable onPress={() => setTrack(null)} hitSlop={8}><Icon name="close-circle" size={16} color="#fff" /></Pressable> : null}
        </Press>
        <View style={{ width: 44 }} />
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
          {video.photo ? null : <Level label={t('originalVolume')} value={videoVol} onChange={setVideoVol} icon={<Icon name="videocam" size={18} color="#fff" />} />}
        </View>
      </View>

      <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 14, flexDirection: 'row', gap: 10 }}>
        <Press onPress={pick} style={{ flex: 1, height: 50, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={15} style={{ color: '#fff' }}>{t('changeVideo')}</T>
        </Press>
        <Press onPress={() => setStep('details')} style={{ flex: 1, height: 50, borderRadius: 8, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={15} style={{ color: '#fff' }}>{t('next')}</T>
        </Press>
      </View>
      <SoundPicker open={picker} onClose={() => setPicker(false)} onPick={(x) => { setTrack(x); setStart(0); setPicker(false); }} />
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
