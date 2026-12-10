// Adding to your story, like Instagram: a photo or a video (up to 60 seconds) from the camera or
// your photos, a song from LuKa if you like, a few words on it, then "Your story". It goes up in the
// background while you're back on Home (your circle shows it on its way).
import { useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SoundPicker } from '../components/SoundPicker';
import { Avatar, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import type { Track } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { postStory } from '../lib/stories';

type Picked = { uri: string; kind: 'photo' | 'video'; width: number; height: number; duration: number };

export default function StoryCreate() {
  const account = useAccount();
  const { t, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [track, setTrack] = useState<Track | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [caption, setCaption] = useState('');
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const video = useVideoPlayer(picked?.kind === 'video' ? picked.uri : null, (p) => { p.loop = true; p.muted = false; p.play(); });
  const sound = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  const [thumb, setThumb] = useState<any>(null);
  const thumbRef = useRef<any>(null);

  const choose = async (from: 'camera' | 'library') => {
    try {
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images', 'videos'], quality: 1, videoMaxDuration: 60, allowsEditing: false };
      if (from === 'camera') {
        const ok = await ImagePicker.requestCameraPermissionsAsync();
        if (!ok.granted) { Alert.alert(t('photoAccess')); return; }
      }
      const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      const a = result.assets?.[0];
      if (result.canceled || !a) return;
      const kind = a.type === 'video' ? 'video' : 'photo';
      const seconds = (a.duration || 0) / 1000;
      if (kind === 'video' && seconds > 60.5) { Alert.alert(t('storyTooLong')); return; }
      setPicked({ uri: a.uri, kind, width: a.width || 1080, height: a.height || 1920, duration: seconds });
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
  };

  // A still from the video, for the story's cover (shown while it loads, and checked before it's public).
  useEffect(() => {
    setThumb(null);
    if (picked?.kind !== 'video' || Platform.OS === 'web') return;
    (video as any).generateThumbnailsAsync?.([Math.min(0.5, picked.duration / 2)]).then((list: any[]) => setThumb(list?.[0] || null)).catch(() => {});
  }, [picked?.uri]); // eslint-disable-line react-hooks/exhaustive-deps
  // The song plays over it (the video goes quiet while a song is on).
  useEffect(() => {
    try {
      video.muted = Boolean(track);
      if (track?.audioUrl) { sound.loop = true; sound.seekTo(0); sound.play(); } else sound.pause();
    } catch { /* not ready */ }
  }, [track?.id, picked?.uri]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { try { sound.pause(); video.pause(); } catch { /* gone */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const share = async () => {
    if (!picked || busy) return;
    setBusy(true);
    try {
      let main = { uri: picked.uri, type: picked.kind === 'photo' ? 'image/jpeg' : 'video/mp4' };
      let ext = picked.kind === 'photo' ? 'jpg' : /\.mov$/i.test(picked.uri) ? 'mov' : 'mp4';
      if (picked.kind === 'video' && ext === 'mov') main = { ...main, type: 'video/quicktime' };
      if (picked.kind === 'photo' && Platform.OS !== 'web') {
        // Phone photos are huge: sized for a phone screen, which is all a story needs.
        const wide = picked.width > 1440 ? [{ resize: { width: 1440 } }] : [];
        const out = await ImageManipulator.manipulateAsync(picked.uri, wide as any, { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG });
        main = { uri: out.uri, type: 'image/jpeg' }; ext = 'jpg';
      }
      let poster: { uri: string; type: string } | null = null;
      if (picked.kind === 'video' && thumb && thumbRef.current) {
        try {
          const { captureRef } = require('react-native-view-shot');
          const file = await captureRef(thumbRef, { format: 'jpg', quality: 0.8, result: 'tmpfile' });
          poster = { uri: /^file:/.test(file) ? file : 'file://' + file, type: 'image/jpeg' };
        } catch { poster = null; }
      }
      try { sound.pause(); video.pause(); } catch { /* gone */ }
      postStory({
        main, ext, poster, kind: picked.kind, duration: picked.duration, trackId: track?.id || null, soundStart: 0,
        caption: caption.trim(), asArtist: Boolean(account.asArtist && account.listener?.artist),
      }, account.token).catch((problem: any) => Alert.alert(problem?.message || t('storyFailed')));
      router.back();
    } catch (problem: any) {
      Alert.alert(problem?.message || t('somethingWrong'));
      setBusy(false);
    }
  };

  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const me = account.asArtist && account.listener?.artist ? { name: account.listener.artist.name, avatar: account.listener.artist.avatar } : { name: account.listener?.name || '', avatar: account.listener?.avatar };

  if (!picked) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top + 8 }}>
        <View style={{ flexDirection: dir, paddingHorizontal: 14 }}>
          <Press onPress={() => router.back()} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close" size={30} color="#fff" /></Press>
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingHorizontal: 30 }}>
          <T weight="bold" size={22} style={{ color: '#fff' }}>{t('addStory')}</T>
          {([['camera', 'camera-outline', t('storyFromCamera')], ['library', 'images-outline', t('storyFromLibrary')]] as const).map(([from, icon, label]) => (
            <Press key={from} onPress={() => choose(from)} scaleTo={0.96} style={{ alignSelf: 'stretch', height: 58, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.12)', flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <Icon name={icon} size={24} color="#fff" />
              <T weight="bold" size={16} style={{ color: '#fff' }}>{label}</T>
            </Press>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {picked.kind === 'video'
        ? <VideoView player={video} style={{ flex: 1 }} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} />
        : <Image source={{ uri: picked.uri }} style={{ flex: 1 }} contentFit="cover" />}
      {thumb ? <View ref={thumbRef} collapsable={false} style={{ position: 'absolute', left: -3000, width: 360, height: Math.round(360 * (picked.height / Math.max(picked.width, 1))) }}><Image source={thumb} style={{ width: '100%', height: '100%' }} /></View> : null}

      {/* The words, in the middle like a story. */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 24 }}>
        {writing || caption ? (
          <TextInput value={caption} onChangeText={setCaption} autoFocus={writing} onBlur={() => setWriting(false)} placeholder={t('storyCaption')} placeholderTextColor="rgba(255,255,255,0.7)"
            multiline maxLength={300} style={{ color: '#fff', fontSize: 24, fontWeight: '700', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 }} />
        ) : null}
      </KeyboardAvoidingView>

      <View style={{ position: 'absolute', top: insets.top + 8, left: 14, right: 14, flexDirection: dir, alignItems: 'center', gap: 18 }}>
        <Press onPress={() => { setPicked(null); setTrack(null); setCaption(''); }} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close" size={30} color="#fff" /></Press>
        <View style={{ flex: 1 }} />
        <Press onPress={() => setWriting(true)} hitSlop={10} accessibilityLabel={t('storyCaption')}><T weight="bold" size={22} style={{ color: '#fff' }}>Aa</T></Press>
        <Press onPress={() => setChoosing(true)} hitSlop={10} accessibilityLabel={t('addSongWord')}><Icon name="musical-notes" size={26} color="#fff" /></Press>
      </View>
      {track ? (
        <View style={{ position: 'absolute', top: insets.top + 56, alignSelf: 'center', flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <Icon name="musical-notes" size={13} color="#fff" />
          <T size={13} numberOfLines={1} style={{ color: '#fff', maxWidth: 220 }}>{track.title}</T>
          <Press onPress={() => setTrack(null)} hitSlop={8} accessibilityLabel={t('closeWord')}><Icon name="close" size={15} color="#fff" /></Press>
        </View>
      ) : null}

      <View style={{ position: 'absolute', left: 14, right: 14, bottom: insets.bottom + 14, flexDirection: dir, justifyContent: 'flex-end' }}>
        <Press onPress={share} disabled={busy} scaleTo={0.96} style={{ flexDirection: dir, alignItems: 'center', gap: 8, paddingLeft: 6, paddingRight: 16, height: 46, borderRadius: 23, backgroundColor: '#fff', opacity: busy ? 0.6 : 1 }}>
          <Avatar name={me.name} uri={me.avatar || undefined} size={34} />
          <T weight="bold" size={15} style={{ color: '#000' }}>{t('shareToStory')}</T>
        </Press>
      </View>

      <SoundPicker open={choosing} onClose={() => setChoosing(false)} onPick={(x) => { setTrack(x); setChoosing(false); }} selected={track?.id || null} />
    </View>
  );
}
