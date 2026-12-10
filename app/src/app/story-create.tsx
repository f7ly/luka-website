// Adding to your story, like Instagram. First your photos and videos (newest first) with Camera,
// Text and Music at the top; then the editor: words in different styles (drag, pinch, tap to
// change, drop on the bin), stickers (mention, poll, question, link, hashtag, place, emoji), a song,
// a filter (swipe across the picture), the video's own sound on or off, save to your phone, who can
// reply, a caption, then Your story or Close friends. It goes up in the background.
import { useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Linking, PanResponder, Platform, ScrollView, Switch, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DragSheet } from '../components/DragSheet';
import { SoundPicker } from '../components/SoundPicker';
import { CLOSE_GREEN, Flash, Placed, StickerLook, STORY_GRADIENT, StoryBin, storyFrame, StoryWord, type StorySticker } from '../components/StoryLayers';
import { NEW_WORDS, StickerForm, StickerSheet, StoryTextTool, type StickerKind } from '../components/StoryMaker';
import { Avatar, Icon, Press, T } from '../components/ui';
import { FILTERS, FilterTint } from '../components/WaveLook';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import type { Track } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { postStory } from '../lib/stories';
import type { Overlay } from '../lib/waveDraft';
import { clock } from '../lib/waves';

type Picked = { uri: string; kind: 'photo' | 'video' | 'text'; width: number; height: number; duration: number; music?: boolean };
const STORY_SECONDS = 60;
const TEXT_BACKS: string[][] = [[...STORY_GRADIENT], ['#3a7bd5', '#00d2ff'], ['#11998e', '#38ef7d'], ['#ff5f6d', '#ffc371'], ['#8e2de2', '#4a00e0'], ['#232526', '#414345'], ['#0f0f0f', '#0f0f0f']];

export default function StoryCreate() {
  const [picked, setPicked] = useState<Picked | null>(null);
  return picked ? <StoryEditor picked={picked} onBack={() => setPicked(null)} /> : <StoryPicker onPick={setPicked} />;
}

// ---------- Your photos, newest first ----------
function StoryPicker({ onPick }: { onPick: (p: Picked) => void }) {
  const { t, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const ML = useMemo(() => (Platform.OS === 'web' ? null : require('expo-media-library/legacy')), []);
  const usePerm = ML ? ML.usePermissions : () => [null, async () => null];
  const [perm, askPerm] = usePerm({ granularPermissions: ['photo', 'video'] });
  const [assets, setAssets] = useState<any[]>([]);
  const [after, setAfter] = useState<string | undefined>();
  const [more, setMore] = useState(true);
  const [opening, setOpening] = useState<string | null>(null);

  const load = useCallback(async (fresh: boolean) => {
    if (!ML || !perm?.granted) return;
    try {
      const page = await ML.getAssetsAsync({ first: 60, after: fresh ? undefined : after, mediaType: ['photo', 'video'], sortBy: [[ML.SortBy.creationTime, false]] });
      setAssets((list) => (fresh ? page.assets : [...list, ...page.assets]));
      setAfter(page.endCursor); setMore(page.hasNextPage);
    } catch { setMore(false); }
  }, [perm?.granted, after]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAssets([]); setAfter(undefined); setMore(true); load(true); }, [perm?.granted]); // eslint-disable-line react-hooks/exhaustive-deps

  // Over a minute, or too big to send: the phone's own trimmer keeps a minute and makes it smaller.
  const throughTrimmer = (why: 'long' | 'big') => {
    Alert.alert(why === 'long' ? t('longVideoTrim') : t('bigVideoShrink'), '', [
      { text: t('cancel'), style: 'cancel' },
      { text: t('trimIt'), onPress: async () => {
        try {
          const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsEditing: true, videoMaxDuration: STORY_SECONDS, videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720, quality: 1 });
          const v = r.canceled ? null : r.assets?.[0];
          if (v) onPick({ uri: v.uri, kind: 'video', width: v.width || 720, height: v.height || 1280, duration: Math.min(STORY_SECONDS, (Number(v.duration) || 0) / 1000 || STORY_SECONDS) });
        } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
      } },
    ]);
  };
  const take = async (a: any) => {
    if (opening) return;
    if (a.mediaType === 'video' && a.duration > STORY_SECONDS + 0.5) { throughTrimmer('long'); return; }
    setOpening(a.id);
    try {
      const info = await ML.getAssetInfoAsync(a, { shouldDownloadFromNetwork: true });
      // The Photos path has an extra part after "#" and can't be read by the upload (it runs
      // outside the app so it carries on in the background): a copy in the app's own folder is.
      const from = String(info.localUri || a.uri).split('#')[0];
      const FS = require('expo-file-system/legacy');
      const ext = ((a.filename || from).match(/\.([a-z0-9]+)$/i)?.[1] || (a.mediaType === 'video' ? 'mov' : 'jpg')).toLowerCase();
      if (a.mediaType === 'video') {
        const file = await FS.getInfoAsync(from, { size: true }).catch(() => null);
        if (Number(file?.size) > 48 * 1024 * 1024) { setOpening(null); throughTrimmer('big'); return; }
      }
      const dir = FS.cacheDirectory + 'story-send/';
      await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
      const uri = dir + Date.now() + '.' + ext;
      await FS.copyAsync({ from, to: uri });
      if (a.mediaType === 'video') onPick({ uri, kind: 'video', width: a.width, height: a.height, duration: a.duration || 0 });
      else onPick({ uri, kind: 'photo', width: a.width, height: a.height, duration: 0 });
    } catch (problem: any) {
      require('../lib/errors').reportError(problem, { place: 'story pick' });
      Alert.alert(t('storyPickFailed'));
    }
    setOpening(null);
  };
  const fromPicker = async (from: 'camera' | 'library') => {
    try {
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images', 'videos'], quality: 1, videoMaxDuration: STORY_SECONDS, allowsEditing: false };
      if (from === 'camera') {
        const ok = await ImagePicker.requestCameraPermissionsAsync();
        if (!ok.granted) { Alert.alert(t('cameraAccess')); return; }
      }
      const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      const a = result.assets?.[0];
      if (result.canceled || !a) return;
      const seconds = (a.duration || 0) / 1000;
      if (a.type === 'video' && seconds > STORY_SECONDS + 0.5) { Alert.alert(t('storyTooLong')); return; }
      onPick({ uri: a.uri, kind: a.type === 'video' ? 'video' : 'photo', width: a.width || 1080, height: a.height || 1920, duration: seconds });
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
  };

  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const cell = (width - 4) / 3;
  const tiles: { key: string; label: string; node: React.ReactNode; on: () => void; back: string[] }[] = [
    { key: 'camera', label: t('storyFromCamera'), node: <Icon name="camera" size={30} color="#fff" />, on: () => fromPicker('camera'), back: ['#2b2b2b', '#1a1a1a'] },
    { key: 'text', label: t('textWord'), node: <T weight="bold" size={26} style={{ color: '#fff' }}>Aa</T>, on: () => onPick({ uri: '', kind: 'text', width: 1080, height: 1920, duration: 0 }), back: [...STORY_GRADIENT] },
    { key: 'music', label: t('musicWord'), node: <Icon name="musical-notes" size={30} color="#fff" />, on: () => onPick({ uri: '', kind: 'text', width: 1080, height: 1920, duration: 0, music: true }), back: ['#3a7bd5', '#00d2ff'] },
  ];
  const head = (
    <View style={{ gap: 14, paddingBottom: 12 }}>
      <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 10 }}>
        {tiles.map((x) => (
          <Press key={x.key} onPress={x.on} scaleTo={0.95} accessibilityLabel={x.label} style={{ flex: 1 }}>
            <LinearGradient colors={x.back as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 96, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              {x.node}
              <T weight="bold" size={13} style={{ color: '#fff' }}>{x.label}</T>
            </LinearGradient>
          </Press>
        ))}
      </View>
      {perm?.granted ? <T weight="bold" size={16} style={{ color: '#fff', paddingHorizontal: 14, textAlign: rtl ? 'right' : 'left' }}>{t('recentsWord')}</T> : null}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 14, height: 44 }}>
        <Press onPress={() => router.back()} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close" size={30} color="#fff" /></Press>
        <T weight="bold" size={17} style={{ color: '#fff', flex: 1, textAlign: 'center' }}>{t('addStory')}</T>
        <View style={{ width: 30 }} />
      </View>
      {perm?.granted ? (
        <FlatList data={assets} keyExtractor={(a) => a.id} numColumns={3} ListHeaderComponent={head} columnWrapperStyle={{ gap: 2, flexDirection: dir }}
          contentContainerStyle={{ gap: 2, paddingBottom: insets.bottom + 20 }} onEndReached={() => { if (more) load(false); }} onEndReachedThreshold={0.6}
          renderItem={({ item }) => (
            <Press onPress={() => take(item)} scaleTo={0.97} accessibilityLabel={item.mediaType === 'video' ? t('videoWord') : t('photoWord')} style={{ width: cell, height: cell * 1.6, backgroundColor: '#1a1a1a' }}>
              <Image source={{ uri: item.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" recyclingKey={item.id} />
              {item.mediaType === 'video' ? <T weight="bold" size={12} style={{ position: 'absolute', right: 6, bottom: 5, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{clock(Math.round(item.duration || 0))}</T> : null}
              {opening === item.id ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}><ActivityIndicator color="#fff" /></View> : null}
            </Press>
          )} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingTop: 8 }}>
          {head}
          <View style={{ alignItems: 'center', paddingHorizontal: 30, paddingTop: 30, gap: 14 }}>
            <Icon name="images-outline" size={44} color="#fff" />
            <T weight="bold" size={17} style={{ color: '#fff', textAlign: 'center' }}>{t('storyPhotosTitle')}</T>
            <T size={14} style={{ color: 'rgba(255,255,255,0.7)', textAlign: 'center' }}>{t('storyPhotosHint')}</T>
            {ML ? (
              <Press onPress={() => (perm && perm.canAskAgain === false ? Linking.openSettings() : askPerm())} scaleTo={0.96} style={{ height: 46, paddingHorizontal: 26, borderRadius: 23, backgroundColor: '#fff', justifyContent: 'center' }}>
                <T weight="bold" size={15} style={{ color: '#000' }}>{perm && perm.canAskAgain === false ? t('openSettings') : t('allowAccess')}</T>
              </Press>
            ) : null}
            <Press onPress={() => fromPicker('library')} hitSlop={8}><T weight="bold" size={14} style={{ color: '#fff', textDecorationLine: 'underline' }}>{t('storyFromLibrary')}</T></Press>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

// ---------- The editor ----------
function StoryEditor({ picked, onBack }: { picked: Picked; onBack: () => void }) {
  const account = useAccount();
  const { t, rtl, lang } = useSettings();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const frame = storyFrame(win.width, win.height, insets);

  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [stickers, setStickers] = useState<StorySticker[]>([]);
  const [writing, setWriting] = useState<number | 'new' | null>(picked.kind === 'text' && !picked.music ? 'new' : null);
  const [tray, setTray] = useState(false);
  const [form, setForm] = useState<{ kind: StickerKind; index: number | null } | null>(null);
  const [filter, setFilter] = useState('');
  const [flash, setFlash] = useState('');
  const [strip, setStrip] = useState(false);
  const [track, setTrack] = useState<Track | null>(null);
  const [choosing, setChoosing] = useState(Boolean(picked.music));
  const [muted, setMuted] = useState(false);
  const [replies, setReplies] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [labels, setLabels] = useState(false);
  const [caption, setCaption] = useState('');
  const [captionOn, setCaptionOn] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [over, setOver] = useState(false);
  const [back, setBack] = useState(0);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const frameRef = useRef<any>(null);
  const backRef = useRef<any>(null);
  const thumbRef = useRef<any>(null);
  const [thumb, setThumb] = useState<any>(null);

  const video = useVideoPlayer(picked.kind === 'video' ? picked.uri : null, (p) => { p.loop = true; p.play(); });
  const song = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  // A song plays over it (the video goes quiet then); else the video's own sound, unless turned off.
  useEffect(() => { try { video.muted = muted || Boolean(track); } catch { /* not ready */ } }, [muted, track?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try { if (track?.audioUrl) { song.loop = true; song.seekTo(0); song.play(); } else song.pause(); } catch { /* not ready */ }
  }, [track?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { try { song.pause(); video.pause(); } catch { /* gone */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A still from the video for its cover (shown while it loads, and checked before it's public).
  useEffect(() => {
    if (picked.kind !== 'video' || Platform.OS === 'web') return;
    (video as any).generateThumbnailsAsync?.([Math.min(0.5, picked.duration / 2)]).then((list: any[]) => setThumb(list?.[0] || null)).catch(() => {});
  }, [picked.uri]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 1600); return () => clearTimeout(id); }, [toast]);

  const filterName = (key: string) => { const f = FILTERS.find((x) => x.key === key); return f ? (lang === 'ar' ? f.ar : f.en) : ''; };
  // On the picture itself: a tap writes, a swipe across changes the filter (like Instagram).
  const live = useRef({ filter, busy: false, rtl });
  live.current = { filter, busy: Boolean(writing !== null || form || tray || strip || captionOn), rtl };
  const surface = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderRelease: (_, g) => {
      const now = live.current;
      if (Math.abs(g.dx) > 50 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4) {
        const forward = now.rtl ? g.dx > 0 : g.dx < 0;
        const i = FILTERS.findIndex((x) => x.key === now.filter);
        const next = FILTERS[(i + (forward ? 1 : -1) + FILTERS.length) % FILTERS.length];
        setFilter(next.key); setFlash(filterName(next.key));
        return;
      }
      if (Math.abs(g.dx) < 8 && Math.abs(g.dy) < 8) {
        if (now.busy) { setStrip(false); setCaptionOn(false); return; }
        setWriting('new');
      }
    },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const edited = overlays.length || stickers.length || caption.trim() || track || filter;
  const leave = () => {
    if (!edited) { onBack(); return; }
    Alert.alert(t('discardStory'), t('discardStoryHint'), [
      { text: t('keepEditing'), style: 'cancel' },
      { text: t('discardWord'), style: 'destructive', onPress: onBack },
    ]);
  };
  const me = account.asArtist && account.listener?.artist ? { name: account.listener.artist.name, avatar: account.listener.artist.avatar } : { name: account.listener?.name || '', avatar: account.listener?.avatar };

  const save = async () => {
    try {
      const ML = require('expo-media-library/legacy');
      const p = await ML.requestPermissionsAsync(true);
      if (!p.granted) { Alert.alert(t('photoAccess')); return; }
      if (picked.kind === 'video') await ML.saveToLibraryAsync(picked.uri);
      else {
        const { captureRef } = require('react-native-view-shot');
        const file = await captureRef(frameRef, { format: 'jpg', quality: 0.92, result: 'tmpfile' });
        await ML.saveToLibraryAsync(/^file:/.test(file) ? file : 'file://' + file);
      }
      setToast(t('savedWord'));
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
  };

  const share = async (audience: 'everyone' | 'friends') => {
    if (busy) return;
    if (audience === 'friends') {
      const list = await api<{ friends: unknown[] }>('/api/app/w/close-friends', { token: account.token }).catch(() => null);
      if (list && !list.friends?.length) {
        Alert.alert(t('noCloseFriends'), t('noCloseFriendsHint'), [
          { text: t('cancel'), style: 'cancel' },
          { text: t('addPeopleWord'), onPress: () => router.push({ pathname: '/wave-settings', params: { page: 'close' } }) },
        ]);
        return;
      }
    }
    setBusy(true);
    try {
      const { captureRef } = Platform.OS === 'web' ? { captureRef: null as any } : require('react-native-view-shot');
      const asFile = (file: string) => (/^(file|https?|data):/.test(file) ? file : 'file://' + file);
      let main = { uri: picked.uri, type: picked.kind === 'video' ? 'video/mp4' : 'image/jpeg' };
      let ext = picked.kind === 'video' ? (/\.mov$/i.test(picked.uri) ? 'mov' : 'mp4') : 'jpg';
      if (ext === 'mov') main = { ...main, type: 'video/quicktime' };
      if (picked.kind === 'text') {
        // Text on a colour: the colour goes up as the picture, the words stay words on top.
        const file = await captureRef(backRef, { format: 'jpg', quality: 0.9, result: 'tmpfile', width: 1080, height: Math.round((1080 * frame.h) / frame.w) });
        main = { uri: asFile(file), type: 'image/jpeg' }; ext = 'jpg';
      } else if (picked.kind === 'photo' && Platform.OS !== 'web') {
        // Phone photos are huge: sized for a phone screen, which is all a story needs.
        const wide = picked.width > 1440 ? [{ resize: { width: 1440 } }] : [];
        const out = await ImageManipulator.manipulateAsync(picked.uri, wide as any, { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG });
        main = { uri: out.uri, type: 'image/jpeg' }; ext = 'jpg';
      }
      let poster: { uri: string; type: string } | null = null;
      if (picked.kind === 'video' && thumb && thumbRef.current && captureRef) {
        try { poster = { uri: asFile(await captureRef(thumbRef, { format: 'jpg', quality: 0.8, result: 'tmpfile' })), type: 'image/jpeg' }; } catch { poster = null; }
      }
      try { song.pause(); video.pause(); } catch { /* gone */ }
      postStory({
        main, ext, poster, kind: picked.kind === 'video' ? 'video' : 'photo', duration: picked.duration, trackId: track?.id || null, soundStart: 0,
        caption: caption.trim(), asArtist: Boolean(account.asArtist && account.listener?.artist),
        overlays: overlays.filter((o) => o.text.trim()), stickers, audience, videoMuted: muted, allowReplies: replies, filter,
      }, account.token).catch((problem: any) => Alert.alert(t('storyFailed'), problem?.message && problem.message !== 'story' ? problem.message : t('storyFailedHint')));
      router.back();
    } catch (problem: any) {
      Alert.alert(problem?.message || t('somethingWrong'));
      setBusy(false);
    }
  };

  const putWords = (o: Overlay) => {
    const at = writing;
    setWriting(null);
    const filled = o.text.trim().length > 0;
    if (at === 'new' || at === null) { if (filled) setOverlays((list) => [...list, o]); return; }
    setOverlays((list) => (filled ? list.map((x, i) => (i === at ? o : x)) : list.filter((_, i) => i !== at)));
  };
  const putSticker = (s: StorySticker) => {
    const at = form?.index ?? null;
    setForm(null);
    setStickers((list) => (at === null ? [...list, s].slice(-6) : list.map((x, i) => (i === at ? s : x))));
  };
  // A song comes with its sticker (like Instagram's), which can be moved, pinched or thrown away.
  const pickSong = (x: Track) => {
    setTrack(x); setChoosing(false);
    setStickers((list) => {
      const had = list.findIndex((s) => s.type === 'music');
      if (had >= 0) return list.map((s, i) => (i === had ? { ...s, trackId: x.id } as StorySticker : s));
      return [...list, { type: 'music', trackId: x.id, x: 0.5, y: picked.kind === 'text' ? 0.5 : 0.72, scale: 1 } as StorySticker].slice(-6);
    });
  };
  const dropEmoji = (e: string) => { setTray(false); setOverlays((list) => [...list, { ...NEW_WORDS, text: e, style: 'emoji', size: 72, y: 0.4 + Math.random() * 0.15, x: 0.35 + Math.random() * 0.3 }]); };
  const moving = { top: frame.top, onDrag: setDragging, onOver: (on: boolean) => { setOver(on); if (on && Platform.OS === 'ios') require('expo-haptics').selectionAsync().catch(() => {}); } };

  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const tools: ({ key: string; label: string; icon?: any; node?: React.ReactNode; on: () => void } | null)[] = [
    { key: 'text', label: t('textWord'), node: <T weight="bold" size={17} style={{ color: '#fff' }}>Aa</T>, on: () => setWriting('new') },
    { key: 'stickers', label: t('stickersWord'), icon: 'happy-outline', on: () => setTray(true) },
    { key: 'music', label: t('musicWord'), icon: 'musical-notes-outline', on: () => setChoosing(true) },
    { key: 'effects', label: t('effectsWord'), icon: 'color-filter-outline', on: () => setStrip(!strip) },
    picked.kind === 'text' ? { key: 'back', label: t('backgroundWord'), icon: 'color-palette-outline', on: () => setBack((back + 1) % TEXT_BACKS.length) } : null,
    { key: 'mention', label: t('mentionWord'), icon: 'at', on: () => setForm({ kind: 'mention', index: null }) },
    picked.kind === 'video' ? { key: 'sound', label: muted ? t('soundOffWord') : t('soundOnWord'), icon: muted ? 'volume-mute-outline' : 'volume-high-outline', on: () => setMuted(!muted) } : null,
    { key: 'save', label: t('saveWord'), icon: 'download-outline', on: save },
    { key: 'more', label: t('more'), icon: 'ellipsis-horizontal', on: () => setMoreOpen(true) },
  ];
  const chrome = !dragging && writing === null && !form;

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {/* The story itself: what's in here is what goes up (and what Save keeps). */}
      <View ref={frameRef} collapsable={false} style={{ position: 'absolute', top: frame.top, left: 0, width: frame.w, height: frame.h, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111' }}>
        <View {...surface.panHandlers} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          {picked.kind === 'text' ? (
            <View ref={backRef} collapsable={false} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
              <LinearGradient colors={TEXT_BACKS[back] as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
            </View>
          ) : picked.kind === 'video'
            ? <VideoView player={video} style={{ flex: 1 }} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} />
            : <Image source={{ uri: picked.uri }} style={{ flex: 1 }} contentFit="cover" />}
          <FilterTint filter={filter} />
          {picked.kind === 'text' && !overlays.length && writing === null && !track ? (
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '44%', alignItems: 'center' }}>
              <T weight="bold" size={28} style={{ color: 'rgba(255,255,255,0.8)' }}>{t('tapToType')}</T>
            </View>
          ) : null}
        </View>
        {overlays.map((o, i) => (writing === i ? null : (
          <Placed key={'o' + i} x={o.x} y={o.y} w={frame.w} h={frame.h} scale={o.size / 30}
            move={{ ...moving, min: (o.style === 'emoji' ? 20 : 12) / 30, max: (o.style === 'emoji' ? 220 : 110) / 30,
              onMove: (at) => setOverlays((list) => list.map((x, j) => (j === i ? { ...x, x: at.x, y: at.y, size: Math.round(at.scale * 30) } : x))),
              onTap: () => { if (o.style !== 'emoji') setWriting(i); },
              onDrop: () => setOverlays((list) => list.filter((_, j) => j !== i)) }}>
            <StoryWord o={o} k={frame.k} />
          </Placed>
        )))}
        {stickers.map((s, i) => (
          <Placed key={'s' + i} x={s.x} y={s.y} w={frame.w} h={frame.h} scale={s.scale || 1}
            move={{ ...moving, min: 0.5, max: 2.2,
              onMove: (at) => setStickers((list) => list.map((x, j) => (j === i ? { ...x, x: at.x, y: at.y, scale: at.scale } : x))),
              onTap: () => { if (s.type === 'music') setChoosing(true); else setForm({ kind: s.type, index: i }); },
              // Throwing the song's sticker away takes the song off too.
              onDrop: () => { if (s.type === 'music') setTrack(null); setStickers((list) => list.filter((_, j) => j !== i)); } }}>
            <View pointerEvents="none"><StickerLook s={s} k={frame.k * (s.scale || 1)} face={me} editing /></View>
          </Placed>
        ))}
      </View>
      {thumb ? <View ref={thumbRef} collapsable={false} style={{ position: 'absolute', left: -3000, width: 360, height: Math.round(360 * (picked.height / Math.max(picked.width, 1))) }}><Image source={thumb} style={{ width: '100%', height: '100%' }} /></View> : null}

      {/* Over the story, not part of it. */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: frame.top, left: 0, width: frame.w, height: frame.h }}>
        {dragging ? <StoryBin over={over} w={frame.w} h={frame.h} /> : null}
        <Flash text={flash} />
        {chrome ? (
          <>
            <View style={{ position: 'absolute', top: 10, [rtl ? 'right' : 'left']: 10 }}>
              <Press onPress={leave} hitSlop={10} accessibilityLabel={t('closeWord')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="close" size={26} color="#fff" />
              </Press>
            </View>
            {/* The tools down the side; the arrow shows their names. */}
            <View style={{ position: 'absolute', top: 10, [rtl ? 'left' : 'right']: 10, gap: 10, alignItems: rtl ? 'flex-start' : 'flex-end' }}>
              {tools.filter(Boolean).map((x) => x && (
                <Press key={x.key} onPress={x.on} hitSlop={4} scaleTo={0.9} accessibilityLabel={x.label} style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
                  {labels ? <T weight="bold" size={14} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 }}>{x.label}</T> : null}
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: x.key === 'effects' && strip ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>
                    {x.node || <Icon name={x.icon} size={22} color={x.key === 'effects' && strip ? '#000' : '#fff'} />}
                  </View>
                </Press>
              ))}
              <Press onPress={() => setLabels(!labels)} hitSlop={6} accessibilityLabel={t('more')} style={{ width: 40, alignItems: 'center' }}>
                <Icon name={labels ? 'chevron-up' : 'chevron-down'} size={22} color="#fff" />
              </Press>
            </View>
          </>
        ) : null}
        {/* Filters, along the bottom of the picture. */}
        {strip && chrome ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ position: 'absolute', left: 0, right: 0, bottom: 64 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 14 }}>
            {FILTERS.map((x) => (
              <Press key={x.key || 'normal'} onPress={() => { setFilter(x.key); setFlash(filterName(x.key)); }} scaleTo={0.94} style={{ alignItems: 'center', gap: 4 }} accessibilityLabel={lang === 'ar' ? x.ar : x.en}>
                <View style={{ width: 58, height: 78, borderRadius: 10, overflow: 'hidden', borderWidth: filter === x.key ? 2.5 : 1, borderColor: filter === x.key ? '#fff' : 'rgba(255,255,255,0.4)', backgroundColor: '#333' }}>
                  {picked.kind === 'photo' ? <Image source={{ uri: picked.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    : picked.kind === 'video' && thumb ? <Image source={thumb} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                      : <LinearGradient colors={TEXT_BACKS[back] as any} style={{ flex: 1 }} />}
                  <FilterTint filter={x.key} />
                </View>
                <T weight="bold" size={11} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{lang === 'ar' ? x.ar : x.en}</T>
              </Press>
            ))}
          </ScrollView>
        ) : null}
        {toast ? (
          <View pointerEvents="none" style={{ position: 'absolute', bottom: 80, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.75)' }}>
            <T weight="bold" size={14} style={{ color: '#fff' }}>{toast}</T>
          </View>
        ) : null}
      </View>

      {/* A caption under the picture's words, like Instagram's. */}
      {chrome && !strip ? (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' }}>
          <View style={{ marginBottom: captionOn ? 10 : win.height - (frame.top + frame.h) + 12, paddingHorizontal: 16, alignItems: 'center' }}>
            <TextInput value={caption} onChangeText={setCaption} onFocus={() => setCaptionOn(true)} onBlur={() => setCaptionOn(false)} placeholder={t('addCaption')} placeholderTextColor="rgba(255,255,255,0.85)"
              maxLength={300} returnKeyType="done" blurOnSubmit
              style={{ minWidth: 160, maxWidth: frame.w - 32, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.4)', color: '#fff', fontSize: 15, textAlign: 'center' }} />
          </View>
        </KeyboardAvoidingView>
      ) : null}

      {/* Who sees it. */}
      {chrome ? (
        <View style={{ position: 'absolute', left: 10, right: 10, top: frame.top + frame.h + 8, height: 48, flexDirection: dir, gap: 8 }}>
          <Press onPress={() => share('everyone')} disabled={busy} scaleTo={0.96} accessibilityLabel={t('shareToStory')} style={{ flex: 1, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 24, backgroundColor: '#262626', opacity: busy ? 0.6 : 1 }}>
            <Avatar name={me.name} uri={me.avatar || undefined} size={28} />
            <T weight="bold" size={14} style={{ color: '#fff' }}>{t('shareToStory')}</T>
          </Press>
          <Press onPress={() => share('friends')} disabled={busy} scaleTo={0.96} accessibilityLabel={t('closeFriends')} style={{ flex: 1, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 24, backgroundColor: '#262626', opacity: busy ? 0.6 : 1 }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: CLOSE_GREEN, alignItems: 'center', justifyContent: 'center' }}><Icon name="star" size={15} color="#fff" /></View>
            <T weight="bold" size={14} style={{ color: '#fff' }}>{t('closeFriends')}</T>
          </Press>
          {busy ? <ActivityIndicator color="#fff" /> : null}
        </View>
      ) : null}

      {writing !== null ? <StoryTextTool start={writing === 'new' ? NEW_WORDS : overlays[writing]} k={frame.k} onDone={putWords} /> : null}
      {form ? <StickerForm kind={form.kind} start={form.index !== null ? stickers[form.index] : null} k={frame.k} face={me} onDone={putSticker} onCancel={() => setForm(null)} /> : null}

      <StickerSheet visible={tray} onClose={() => setTray(false)} onPick={(kind) => { setTray(false); setTimeout(() => setForm({ kind, index: null }), 250); }} onEmoji={dropEmoji} />
      <DragSheet visible={moreOpen} onClose={() => setMoreOpen(false)}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 24, gap: 6 }}>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <Icon name="chatbubble-ellipses-outline" size={22} />
            <View style={{ flex: 1 }}>
              <T weight="bold" size={15}>{t('allowReplies')}</T>
              <T muted size={13}>{t('allowRepliesHint')}</T>
            </View>
            <Switch value={replies} onValueChange={setReplies} />
          </View>
          <Press onPress={() => { setMoreOpen(false); router.push({ pathname: '/wave-settings', params: { page: 'story' } }); }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 12 }}>
            <Icon name="settings-outline" size={22} />
            <T weight="bold" size={15} style={{ flex: 1 }}>{t('storySettings')}</T>
            <Icon name={rtl ? 'chevron-back' : 'chevron-forward'} size={18} />
          </Press>
        </View>
      </DragSheet>
      <SoundPicker open={choosing} onClose={() => setChoosing(false)} onPick={pickSong} selected={track?.id || null} />
    </View>
  );
}
