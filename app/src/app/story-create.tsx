// Adding to your story, like Instagram. First your photos and videos (newest first; pick an album,
// or Select several) with Camera, Text and Music at the top. Then the editor: the picture itself can
// be moved, pinched and turned (it snaps to the middle), with a background behind it (a blurred copy,
// a colour or a gradient); words in different styles (drag, pinch, tap to change, drop on the bin);
// stickers (mention, poll, question, link, hashtag, place, emoji, song); a suggested song; filters;
// the video's own sound on or off; save to your phone; who can reply; a caption; then Your story,
// Close friends, or the arrow. Several picked at once are each edited on their own and go up in order.
import { goBack } from '../lib/goBack';
import { savesStories, storyToPhotos } from '../lib/storySave';
import { peek } from '../lib/api';
import type { Sounds } from '../lib/waves';
import { useQuietAway } from '../lib/awake';
import { RowScroll } from '../components/WaveSheets';
import { useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeInUp, FadeOut, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { ActivityIndicator, Alert, AppState, FlatList, Linking, Modal, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { Switch } from '../components/Switch';
import { KeyboardSpace } from '../components/KeyboardSpace';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DragSheet } from '../components/DragSheet';
import { PhotoCutter } from '../components/PhotoCut';
import { PhotoSheet, type OnePhoto } from '../components/PhotoSheet';
import { SoundPicker } from '../components/SoundPicker';
import { SendToPeople } from '../components/SendToPeople';
import { SharpImage } from '../components/SharpImage';
import { CLOSE_GREEN, firstLayout, Flash, Placed, placedBox, StickerLook, STORY_GRADIENT, StoryBackdrop, StoryBin, storyFrame, StoryWord, type StoryLayout, type StorySticker } from '../components/StoryLayers';
import { Drawing, DrawTool, type Stroke } from '../components/StoryDraw';
import { StoryTrim } from '../components/StoryTrim';
import { ChatCamera } from '../components/ChatCamera';
import { EditIcon } from '../components/EditorSheets';
import { LooksRow } from '../components/LooksRow';
import { MenuSheet, toast as say } from '../components/WaveSheets';
import { sendMoments, type ChatTo, type Moment, type Stay } from '../lib/chatMoment';
import { shotOf } from '../lib/shot';
import { NEW_WORDS, StickerForm, StickerSheet, StoryTextTool, type StickerKind } from '../components/StoryMaker';
import { Avatar, Icon, Press, T } from '../components/ui';
import { FILTERS, FilterTint } from '../components/WaveLook';
import { inWaves, useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { readAlbums, readPhotos } from '../lib/phonePhotos';
import { useSettings } from '../lib/settings';
import { shapeBox } from '../lib/photoShape';
import { postStories } from '../lib/stories';
import { stillOf } from '../lib/videoStill';
import { openTrim, pageTurns, stillAt } from '../lib/waveEdit';
import { deleteStoryDraft, saveStoryDraft, storyDrafts, type StoryDraftFile } from '../lib/localData';
import { cameraReady, type Overlay } from '../lib/waveDraft';
import { clock } from '../lib/waves';
import { HEAVY_LABEL, heavyBuzz, photoFor, shrinkVideo, sizeOf, UPLOAD_LIMIT } from '../lib/videoShrink';

type Picked = { uri: string; kind: 'photo' | 'video' | 'text'; width: number; height: number; duration: number; music?: boolean; /** The look it was taken with. */ filter?: string; /** Just taken: nothing to trim. */ fresh?: boolean };
type Album = { id: string; title: string; assetCount: number };
const STORY_SECONDS = 60;
const MAX_PICKED = 10;
const TEXT_BACKS: string[][] = [[...STORY_GRADIENT], ['#3a7bd5', '#00d2ff'], ['#11998e', '#38ef7d'], ['#ff5f6d', '#ffc371'], ['#8e2de2', '#4a00e0'], ['#232526', '#414345'], ['#0f0f0f', '#0f0f0f']];
// Backgrounds behind a photo or video: black, white, then the gradients.
const BACK_COLORS: string[][] = [['#000000'], ['#ffffff'], ...TEXT_BACKS.slice(0, 6)];

type Preset = { song?: number; wave?: { id: number; cover: string; by: string; /** A story you're mentioned in, not a wave. */ story?: boolean } };

export default function StoryCreate() {
  // "Add to story" from a song or a wave: straight to the editor with it on a colour.
  const params = useLocalSearchParams<{ /** The camera of a chat: what's made goes there. */ chat?: string; group?: string; name?: string; face?: string; /** Adding to an "Add yours". */ chain?: string; prompt?: string; song?: string; wave?: string; cover?: string; by?: string; story?: string }>();
  const preset: Preset | null = params.song ? { song: Number(params.song) } : params.story ? { wave: { id: Number(params.story), cover: String(params.cover || ''), by: String(params.by || ''), story: true } } : params.wave ? { wave: { id: Number(params.wave), cover: String(params.cover || ''), by: String(params.by || '') } } : null;
  const [items, setItems] = useState<Picked[] | null>(() => (preset ? [{ uri: '', kind: 'text', width: 1080, height: 1920, duration: 0, music: true }] : null));
  // A draft reopened: its photos and videos with the edits they had.
  const [fromDraft, setFromDraft] = useState<{ id: number; drafts: any[] } | null>(null);
  const chat: ChatTo | null = params.chat ? { id: Number(params.chat), group: params.group === '1', name: String(params.name || ''), face: String(params.face || '') } : null;
  const [gallery, setGallery] = useState(!cameraReady);
  const back = () => { setFromDraft(null); if (preset) goBack(); else setItems(null); };
  if (chat && !items?.length) return gallery ? <StoryPicker chat onClose={() => (cameraReady ? setGallery(false) : goBack())} onPick={setItems} onDraft={() => {}} /> : <ChatCamera name={chat.name} onShot={(s) => setItems([s])} onGallery={() => setGallery(true)} />;
  return items?.length
    ? <StoryEditor chat={chat} key={fromDraft?.id || 'new'} items={items} preset={preset} saved={fromDraft} onBack={back} chain={params.chain ? { id: Number(params.chain), prompt: String(params.prompt || '') } : null} />
    : <StoryPicker onPick={(list) => { setFromDraft(null); setItems(list); }} onDraft={(d) => { setFromDraft({ id: d.id, drafts: d.data.drafts || [] }); setItems(d.data.items || []); }} />;
}

// ---------- Your photos, newest first ----------
function StoryPicker({ onPick, onDraft, chat, onClose }: { /** For a chat: only the photos. */ chat?: boolean; onClose?: () => void; onPick: (p: Picked[]) => void; onDraft: (d: StoryDraftFile) => void }) {
  const [drafts, setDrafts] = useState<StoryDraftFile[]>(() => (chat ? [] : storyDrafts()));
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
  const [albums, setAlbums] = useState<Album[]>([]);
  const [album, setAlbum] = useState<Album | null>(null);
  const [albumsOpen, setAlbumsOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState<any[]>([]);

  const turns = useRef(pageTurns()).current; const from = useRef('');
  const load = useCallback(async (fresh: boolean) => {
    if (!ML || !perm?.granted) return;
    const mine = turns.begin(fresh); if (!mine) return;
    try {
      const page = await readPhotos(ML, { first: 60, after: fresh ? undefined : after, album: album?.id, from: fresh ? undefined : from.current });
      if (!turns.now(mine)) return; from.current = page.from;
      setAssets((list) => (fresh ? page.assets : [...list, ...page.assets]));
      setAfter(page.endCursor); setMore(page.hasNextPage);
    } catch { if (turns.now(mine)) setMore(false); } finally { turns.end(mine); }
  }, [perm?.granted, after, album?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAssets([]); setAfter(undefined); setMore(true); load(true); }, [perm?.granted, album?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ML || !perm?.granted) return;
    readAlbums(ML).then(setAlbums).catch(() => {});
  }, [perm?.granted]); // eslint-disable-line react-hooks/exhaustive-deps

  // Any quality goes in (4K, 120 fps, long ones): the phone makes it 1080p as it's picked once more.
  // Over 48MB: the tile goes dim with its size on it; no message.
  const [heavy, setHeavy] = useState<Record<string, true>>({});
  const markHeavy = (ids: string[]) => { heavyBuzz(); setHeavy((h) => { const n = { ...h }; ids.forEach((id) => { n[id] = true; }); return n; }); };
  // A picked photo or video, copied into the app's own folder (the Photos path can't be uploaded from).
  const ready = async (a: any): Promise<Picked | 'shrink' | 'long'> => {
    const info = await ML.getAssetInfoAsync(a, { shouldDownloadFromNetwork: true });
    const from = String(info.localUri || a.uri).split('#')[0];
    const FS = require('expo-file-system/legacy');
    const ext = ((a.filename || from).match(/\.([a-z0-9]+)$/i)?.[1] || (a.mediaType === 'video' ? 'mov' : 'jpg')).toLowerCase();
    // Long is fine (you choose the part to show); only a file too heavy to send is made smaller.
    const dir = FS.cacheDirectory + 'story-send/';
    await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const uri = dir + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '.' + ext;
    await FS.copyAsync({ from, to: uri });
    return { uri, kind: a.mediaType === 'video' ? 'video' : 'photo', width: a.width, height: a.height, duration: a.mediaType === 'video' ? a.duration || 0 : 0 };
  };
  const take = async (a: any) => {
    if (opening) return;
    if (heavy[a.id]) { heavyBuzz(); return; }
    if (selecting) {
      const has = chosen.some((x) => x.id === a.id);
      setChosen(has ? chosen.filter((x) => x.id !== a.id) : chosen.length >= MAX_PICKED ? chosen : [...chosen, a]);
      return;
    }
    setOpening(a.id);
    try {
      const got = await ready(a);
      // For a chat it goes up as one file: a heavy one is made smaller by the phone first.
      if (chat && typeof got !== 'string' && got.kind === 'video' && await sizeOf(got.uri) > UPLOAD_LIMIT) shrinkVideo(t, 'big', STORY_SECONDS, (v) => onPick([{ ...v, kind: 'video' }]));
      else if (typeof got === 'string') markHeavy([a.id]);
      else onPick([got]);
    } catch (problem: any) {
      require('../lib/errors').reportError(problem, { place: 'story pick' });
      Alert.alert(t('storyPickFailed'));
    }
    setOpening(null);
  };
  // Several at once: each one is ready to edit on its own; one that couldn't be opened is left out (and said).
  const takeAll = async () => {
    if (!chosen.length || opening) return;
    setOpening('all');
    const list: Picked[] = [];
    const left: string[] = [];
    for (const a of chosen) {
      try { const got = await ready(a); if (typeof got === 'string') left.push(a.id); else list.push(got); } catch { left.push(a.id); }
    }
    setOpening(null);
    if (left.length) { setChosen(chosen.filter((x) => !left.includes(x.id))); Alert.alert(t('storyPickFailed')); }
    if (list.length) onPick(list);
  };
  const fromPicker = async (from: 'camera' | 'library') => {
    try {
      // From Photos the phone makes videos 1080p as they're picked; the camera records at its best.
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images', 'videos'], quality: 1, videoMaxDuration: STORY_SECONDS, allowsEditing: false,
        ...(from === 'library' ? { videoExportPreset: ImagePicker.VideoExportPreset.HEVC_1920x1080 } : { videoQuality: ImagePicker.UIImagePickerControllerQualityType.High }) };
      if (from === 'camera') {
        const ok = await ImagePicker.requestCameraPermissionsAsync();
        if (!ok.granted) { Alert.alert(t('cameraAccess')); return; }
      }
      const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      const a = result.assets?.[0];
      if (result.canceled || !a) return;
      const seconds = (a.duration || 0) / 1000;
      onPick([{ uri: a.uri, kind: a.type === 'video' ? 'video' : 'photo', width: a.width || 1080, height: a.height || 1920, duration: seconds }]);
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
  };

  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const cell = (width - 4) / 3;
  const tiles: { key: string; label: string; node: React.ReactNode; on: () => void }[] = [
    { key: 'camera', label: t('storyFromCamera'), node: <Icon name="w-camera" size={30} color="#fff" />, on: () => fromPicker('camera') },
    { key: 'text', label: t('textWord'), node: <T weight="bold" size={26} style={{ color: '#fff' }}>Aa</T>, on: () => onPick([{ uri: '', kind: 'text', width: 1080, height: 1920, duration: 0 }]) },
    { key: 'music', label: t('musicWord'), node: <Icon name="w-song" size={30} color="#fff" />, on: () => onPick([{ uri: '', kind: 'text', width: 1080, height: 1920, duration: 0, music: true }]) },
  ];
  const head = (
    <View style={{ gap: 14, paddingBottom: 12 }}>
      {chat ? null : <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 10 }}>
        {tiles.map((x) => (
          <Press key={x.key} onPress={x.on} scaleTo={0.95} accessibilityLabel={x.label} style={{ flex: 1 }}>
            <View style={{ height: 96, borderRadius: 24, backgroundColor: '#1D1F24', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              {x.node}
              <T weight="bold" size={13} style={{ color: '#fff' }}>{x.label}</T>
            </View>
          </Press>
        ))}
      </View>}
      {drafts.length ? (
        // Your drafts (kept on the phone), like Instagram's: tap to carry on, hold to throw one away.
        <View style={{ gap: 8 }}>
          <T weight="bold" size={15} style={{ color: '#fff', paddingHorizontal: 14, textAlign: rtl ? 'right' : 'left' }}>{t('drafts')}</T>
          <RowScroll contentContainerStyle={{ gap: 8, paddingHorizontal: 10, flexDirection: dir }}>
            {drafts.map((d) => (
              <Press key={d.id} onPress={() => onDraft(d)} onLongPress={() => Alert.alert(t('deleteDraftQ'), undefined, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'default', onPress: () => { deleteStoryDraft(d.id); setDrafts(storyDrafts()); } }])}
                scaleTo={0.95} style={{ width: 74, height: 118, borderRadius: 10, overflow: 'hidden', backgroundColor: '#222' }}>
                {d.cover ? <Image source={{ uri: d.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  : <LinearGradient colors={[...STORY_GRADIENT]} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name={(d.data.items || []).some((x: any) => x.kind === 'video') ? 'videocam' : 'text'} size={22} color="#fff" /></LinearGradient>}
                {(d.data.items || []).length > 1 ? <T weight="bold" size={11} style={{ position: 'absolute', top: 5, right: 6, color: '#fff' }}>{(d.data.items || []).length}</T> : null}
              </Press>
            ))}
          </RowScroll>
        </View>
      ) : null}
      {perm?.granted ? (
        <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 14 }}>
          {/* The album (Recents by default), like Instagram's "Recents ▾". */}
          <Press onPress={() => setAlbumsOpen(true)} hitSlop={8} style={{ flexDirection: dir, alignItems: 'center', gap: 4, flex: 1 }} accessibilityLabel={t('albumsWord')}>
            <T weight="bold" size={16} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{album ? album.title : t('recentsWord')}</T>
            <Icon name="chevron-down" size={16} color="#fff" />
          </Press>
          <Press onPress={() => { setSelecting(!selecting); setChosen([]); }} scaleTo={0.94} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: selecting ? '#fff' : 'rgba(255,255,255,0.14)' }}>
            <Icon name="copy-outline" size={15} color={selecting ? '#000' : '#fff'} />
            <T weight="bold" size={13} style={{ color: selecting ? '#000' : '#fff' }}>{t('selectWord')}</T>
          </Press>
        </View>
      ) : null}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 14, height: 44 }}>
        <Press onPress={() => (onClose ? onClose() : goBack())} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close" size={30} color="#fff" /></Press>
        <T weight="bold" size={17} style={{ color: '#fff', flex: 1, textAlign: 'center' }}>{chat ? '' : t('addStory')}</T>
        <View style={{ width: 30 }} />
      </View>
      {perm?.granted ? (
        <FlatList showsVerticalScrollIndicator={false} data={assets} keyExtractor={(a) => a.id} numColumns={3} ListHeaderComponent={head} columnWrapperStyle={{ gap: 2, flexDirection: dir }}
          contentContainerStyle={{ gap: 2, paddingBottom: insets.bottom + (selecting ? 90 : 20) }} onEndReached={() => { if (more) load(false); }} onEndReachedThreshold={0.6}
          extraData={[chosen, selecting, opening, heavy]}
          renderItem={({ item }) => {
            const at = chosen.findIndex((x) => x.id === item.id);
            return (
              <Press onPress={() => take(item)} scaleTo={0.97} accessibilityLabel={item.mediaType === 'video' ? t('videoWord') : t('photoWord')} style={{ width: cell, height: cell * 1.6, backgroundColor: '#1a1a1a' }}>
                <Image source={{ uri: item.uri }} style={{ width: '100%', height: '100%', opacity: heavy[item.id] || (selecting && at < 0 && chosen.length >= MAX_PICKED) ? 0.4 : 1 }} contentFit="cover" recyclingKey={item.id} />
                {heavy[item.id] ? <T weight="bold" size={11} style={{ position: 'absolute', left: 6, bottom: 5, color: '#fff' }}>{HEAVY_LABEL}</T> : null}
                {item.mediaType === 'video' ? <T weight="bold" size={12} style={{ position: 'absolute', right: 6, bottom: 5, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{clock(Math.round(item.duration || 0))}</T> : null}
                {selecting ? (
                  <View style={{ position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: '#fff', backgroundColor: at >= 0 ? '#fff' : 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' }}>
                    {at >= 0 ? <T weight="bold" size={12} style={{ color: '#000' }}>{at + 1}</T> : null}
                  </View>
                ) : null}
                {opening === item.id ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}><ActivityIndicator color="#fff" /></View> : null}
              </Press>
            );
          }} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8 }}>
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
      {selecting && chosen.length ? (
        <View style={{ position: 'absolute', left: 14, right: 14, bottom: insets.bottom + 12 }}>
          <Press onPress={takeAll} scaleTo={0.97} style={{ height: 50, borderRadius: 25, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', flexDirection: dir, gap: 8 }}>
            {opening === 'all' ? <ActivityIndicator color="#000" /> : null}
            <T weight="bold" size={15} style={{ color: '#000' }}>{t('nextWithCount', { n: chosen.length })}</T>
          </Press>
        </View>
      ) : null}
      <Modal visible={albumsOpen} animationType="slide" transparent onRequestClose={() => setAlbumsOpen(false)}>
        <Pressable onPress={() => setAlbumsOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }} />
        <View style={{ maxHeight: '70%', backgroundColor: '#17181C', borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingBottom: insets.bottom + 10 }}>
          <T weight="bold" size={16} style={{ color: '#fff', textAlign: 'center', paddingVertical: 14 }}>{t('albumsWord')}</T>
          <ScrollView showsVerticalScrollIndicator={false}>
            {[null, ...albums].map((a) => (
              <Pressable key={a?.id || 'recents'} onPress={() => { setAlbum(a); setAlbumsOpen(false); }} style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14, gap: 10 }}>
                <T weight="bold" size={15} numberOfLines={1} style={{ color: '#fff', flex: 1, textAlign: rtl ? 'right' : 'left' }}>{a ? a.title : t('recentsWord')}</T>
                {a ? <T size={13} style={{ color: 'rgba(255,255,255,0.6)' }}>{a.assetCount}</T> : null}
                {(album?.id || null) === (a?.id || null) ? <Icon name="checkmark" size={18} color="#fff" /> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

// ---------- The editor ----------
const STAYS: Record<Stay, 'stayOnce' | 'stayReplay' | 'stayKeep'> = { once: 'stayOnce', replay: 'stayReplay', keep: 'stayKeep' };
type Draft = { overlays: Overlay[]; stickers: StorySticker[]; filter: string; track: Track | null; muted: boolean; caption: string; layout: StoryLayout | null; back: number; thumb: any; strokes: Stroke[] };
type Setter<V> = (v: V | ((old: V) => V)) => void;

function StoryEditor({ items, onBack, preset, saved, chain, chat }: { chat?: ChatTo | null; chain?: { id: number; prompt: string } | null; items: Picked[]; onBack: () => void; preset?: Preset | null; saved?: { id: number; drafts: any[] } | null }) {
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const { t, rtl, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const frame = storyFrame(win.width, win.height, insets);

  // Each picked photo or video has its own edits.
  const [drafts, setDrafts] = useState<Draft[]>(() => items.map((p, i) => (saved?.drafts?.[i] ? { ...saved.drafts[i], thumb: null, track: saved.drafts[i].track ? catalog.byId(saved.drafts[i].track) || null : null } : {
    overlays: [], filter: p.filter || '', muted: false, caption: '', thumb: null, strokes: [],
    track: preset?.song ? catalog.byId(preset.song) || null : null,
    back: preset?.wave ? 5 : 0,
    stickers: preset?.song ? [{ type: 'music', trackId: preset.song, x: 0.5, y: 0.5, scale: 1.5 } as StorySticker]
      : preset?.wave?.story ? [{ type: 'story', storyId: preset.wave.id, cover: preset.wave.cover, by: preset.wave.by, x: 0.5, y: 0.47, scale: 1.25 } as StorySticker]
      : preset?.wave ? [{ type: 'wave', waveId: preset.wave.id, cover: preset.wave.cover, by: preset.wave.by, x: 0.5, y: 0.47, scale: 1.25 } as StorySticker]
      : chain && !i ? [{ type: 'add', chain: chain.id, prompt: chain.prompt, x: 0.5, y: 0.24, scale: 1 } as StorySticker] : [],
    layout: p.kind === 'text' ? null : { ...firstLayout(p.width / Math.max(1, p.height), frame.w, frame.h), ...(p.fresh ? { fit: 'cover' as const } : {}), ...(p.kind === 'video' && p.duration > STORY_SECONDS + 0.5 ? { trim: { from: 0, to: STORY_SECONDS } } : {}) },
  })));
  const [at, setAt] = useState(0);
  const picked = items[at];
  const draft = drafts[at];
  const field = <K extends keyof Draft>(k: K): Setter<Draft[K]> => (v) => setDrafts((all) => all.map((d, i) => (i === at ? { ...d, [k]: typeof v === 'function' ? (v as (old: Draft[K]) => Draft[K])(d[k]) : v } : d)));
  const { overlays, stickers, filter, track, muted, caption, layout, back, thumb, strokes } = draft;
  const setOverlays = field('overlays'); const setStickers = field('stickers'); const setFilter = field('filter');
  const setStrokes = field('strokes'); const setTrack = field('track'); const setMuted = field('muted'); const setCaption = field('caption'); const setLayout = field('layout'); const setBack = field('back');

  const [writing, setWriting] = useState<number | 'new' | null>(picked.kind === 'text' && !picked.music && !saved ? 'new' : null);
  // A long video: choose its part first (like Instagram), and again from the scissors.
  // Like Instagram: a video opens on its trimmer first (photos don't); each video once, as you get to it.
  const [trimming, setTrimming] = useState(picked.kind === 'video' && picked.duration > 0 && !saved && !picked.fresh);
  const trimmed = useRef(new Set<number>(saved || picked.fresh ? items.map((_, i) => i) : []));
  useEffect(() => { if (items[at]?.kind === 'video' && items[at].duration > 0 && !trimmed.current.has(at)) setTrimming(true); }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [drawing, setDrawing] = useState(false);
  const drawRef = useRef<any>(null);
  // In a chat: how long it stays, choosing its look (the one before it), and everything over the picture.
  const [stay, setStay] = useState<Stay>(chat?.group ? 'keep' : 'replay'); const [looks, setLooks] = useState<string | null>(null); const overRef = useRef<any>(null); const [menu, setMenu] = useState(false);
  const [tray, setTray] = useState(false);
  const [form, setForm] = useState<{ kind: StickerKind; index: number | null } | null>(null);
  // A photo put on it: choosing one, the one whose shape is being changed, and the word over one just put on.
  const [photos, setPhotos] = useState(false); const [cutting, setCutting] = useState<number | null>(null); const [hint, setHint] = useState<number | null>(null);
  useEffect(() => { if (hint === null) return; const id = setTimeout(() => setHint(null), 2600); return () => clearTimeout(id); }, [hint]);
  const [flash, setFlash] = useState('');
  const [strip, setStrip] = useState(false);
  const [choosing, setChoosing] = useState(Boolean(picked.music) && !preset && !saved);
  const [replies, setReplies] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Like Instagram's share sheet: your story (or close friends), and people to send it to privately.
  const [audience, setAudience] = useState<'everyone' | 'friends' | null>('everyone');
  const [sendTo, setSendTo] = useState<number[]>([]);
  const [sharePage, setSharePage] = useState<'main' | 'message'>('main');
  // Each Send waits a moment as "Undo" (like Instagram), then it's "Sent"; Done sends it to them all.
  const [sentTo, setSentTo] = useState<Record<number, 'undo' | 'sent'>>({});
  const undoTimers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const tapSend = (id: number) => {
    const st = sentTo[id];
    if (st === 'sent') return;
    if (st === 'undo') {
      const timer = undoTimers.current.get(id); if (timer) clearTimeout(timer);
      undoTimers.current.delete(id);
      setSentTo((x) => { const n = { ...x }; delete n[id]; return n; });
      return;
    }
    if (Platform.OS === 'ios') require('../lib/haptics').selectionAsync().catch(() => {});
    setSentTo((x) => ({ ...x, [id]: 'undo' }));
    undoTimers.current.set(id, setTimeout(() => { undoTimers.current.delete(id); setSentTo((x) => (x[id] ? { ...x, [id]: 'sent' } : x)); }, 3000));
  };
  const finishMessage = () => {
    const to = Object.keys(sentTo).map(Number);
    if (!to.length) return;
    undoTimers.current.forEach((timer) => clearTimeout(timer)); undoTimers.current.clear();
    share(null, to);
  };
  const [labels, setLabels] = useState(false);
  const [captionOn, setCaptionOn] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [backMode, setBackMode] = useState<StoryLayout | null>(null); // the layout before, while choosing the background
  const [moving, setMovingMedia] = useState(false);
  const [guides, setGuides] = useState({ v: false, h: false });
  const [noSuggestion, setNoSuggestion] = useState(false);
  const frameRef = useRef<any>(null);
  const backRef = useRef<any>(null);
  const thumbRefs = useRef<any[]>([]);

  const video = useVideoPlayer(picked.kind === 'video' ? picked.uri : null, (p) => { p.loop = true; p.play(); });
  const song = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  // A song plays over it (the video goes quiet then); else the video's own sound, unless turned off.
  useEffect(() => { try { video.muted = muted || Boolean(track); } catch { /* not ready */ } }, [muted, track?.id, at]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try { if (track?.audioUrl) { song.loop = true; song.seekTo(0); song.play(); } else song.pause(); } catch { /* not ready */ }
  }, [track?.id, at]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { try { song.pause(); video.pause(); } catch { /* gone */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useQuietAway(song);
  // Back from another app: the video (and its song) carry on where they were, not stopped.
  const playingRef = useRef({ kind: picked.kind, track: Boolean(track?.audioUrl) });
  playingRef.current = { kind: picked.kind, track: Boolean(track?.audioUrl) };
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setTimeout(() => {
        try { if (playingRef.current.kind === 'video') video.play(); if (playingRef.current.track) song.play(); } catch { /* gone */ }
      }, 150);
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stills = useRef<Record<number, number>>({});
  // A still from each video for its cover (shown while it loads, and checked before it's public).
  useEffect(() => {
    // Switching between several: the player takes the new video (and plays it), or rests on a photo.
    try { if (picked.kind === 'video') video.play(); else video.pause(); } catch { /* not ready */ }
    if (picked.kind !== 'video' || Platform.OS === 'web') return;
    // (From the part that plays: taken again when that changes.)
    const which = at; const when = stillAt(layout?.trim?.from || 0, layout?.trim?.to || picked.duration);
    if (thumb && stills.current[which] === when) return;
    const id = setTimeout(() => {
      (video as any).generateThumbnailsAsync?.([when])
        .then((list: any[]) => { if (list?.[0]) { stills.current[which] = when; setDrafts((all) => all.map((d, i) => (i === which ? { ...d, thumb: list[0] } : d))); } }).catch(() => {});
    }, items.length > 1 ? 700 : 0);
    return () => clearTimeout(id);
  }, [picked.uri, layout?.trim?.from]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 1600); return () => clearTimeout(id); }, [toast]);

  // A song to try, like Instagram's "Suggested audio": one that's used a lot in Waves lately, else something
  // from LuKa. Never what you've been playing in the app: that's yours, and no one asked for it here.
  const suggestion = useMemo(() => {
    const mine = new Set([player.current?.id, ...player.history, ...player.recents.filter((r) => r.type === 'track').map((r) => r.id)]);
    const fits = (x?: Track): x is Track => Boolean(x && x.audioUrl && x.kind !== 'video' && !mine.has(x.id));
    const hot = (peek<Sounds>('/api/app/w/sounds', account.token)?.hot || []).map((id) => catalog.byId(id)).filter(fits);
    const pool = hot.length ? hot.slice(0, 12) : catalog.tracks.filter(fits).slice(0, 60);
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filterName = (key: string) => { const f = FILTERS.find((x) => x.key === key); return f ? t(f.word) : ''; };
  // On the picture: one finger moves it, two pinch and turn it (it snaps to the middle and to
  // straight); a tap writes on it.
  const live = useRef({ layout, busy: false, w: frame.w, h: frame.h, kind: picked.kind, setLayout });
  live.current = { layout, busy: Boolean(writing !== null || cutting !== null || form || tray || strip || captionOn || backMode), w: frame.w, h: frame.h, kind: picked.kind, setLayout };
  // The picture follows the fingers on the UI thread (no lag); the new spot is kept when they let go.
  const mx = useSharedValue(0), my = useSharedValue(0), ms = useSharedValue(1), mr = useSharedValue(0);
  const held = useSharedValue(0), hand = useSharedValue(0), drags = useSharedValue(0), pinches = useSharedValue(0), turns = useSharedValue(0), snapV = useSharedValue(0), snapH = useSharedValue(0), snapR = useSharedValue(0);
  useLayoutEffect(() => { mx.value = 0; my.value = 0; ms.value = 1; mr.value = 0; }, [layout]); // eslint-disable-line react-hooks/exhaustive-deps
  const tick = () => { if (Platform.OS === 'ios') require('../lib/haptics').selectionAsync().catch(() => {}); };
  const mediaStart = () => setMovingMedia(true);
  const mediaEnd = (dx: number, dy: number, k: number, r: number) => {
    const now = live.current;
    setGuides({ v: false, h: false }); setMovingMedia(false);
    if (!now.layout) return;
    const l = now.layout;
    now.setLayout({ ...l, x: Math.max(-1, Math.min(1, l.x + dx / now.w)), y: Math.max(-1, Math.min(1, l.y + dy / now.h)), scale: Math.max(0.25, Math.min(5, l.scale * k)), rotate: l.rotate + r });
  };
  const surfaceTap = () => {
    if (live.current.busy) { setStrip(false); setCaptionOn(false); return; }
    setWriting('new');
  };
  // While a sheet or a tool is open, nothing on the story moves (a drag on the sheet stays the sheet's).
  const sheetOpen = tray || shareOpen || moreOpen || choosing || Boolean(form) || writing !== null || drawing || trimming || looks !== null || menu || photos || cutting !== null;
  const canMove = picked.kind !== 'text' && Boolean(layout) && !sheetOpen;
  const L = { x: layout?.x || 0, y: layout?.y || 0, rotate: layout?.rotate || 0, w: frame.w, h: frame.h };
  // One thing in hand at a time: with words or a sticker held, the picture stays where it is, and the other way round.
  const grab = () => { 'worklet'; if (!held.value && hand.value) return false; held.value += 1; hand.value = 1; if (held.value === 1) runOnJS(mediaStart)(); return true; };
  const letGo = () => { 'worklet'; if (!held.value) return; held.value -= 1; if (held.value) return; hand.value = 0; snapV.value = 0; snapH.value = 0; runOnJS(mediaEnd)(mx.value, my.value, ms.value, mr.value); };
  const mPan = Gesture.Pan().enabled(canMove).averageTouches(true).minDistance(4)
    .onStart(() => { drags.value = grab() ? 1 : 0; })
    .onUpdate((e) => {
      if (!drags.value) return;
      let dx = e.translationX, dy = e.translationY;
      const v = Math.abs(L.x + dx / L.w) < 0.015, hz = Math.abs(L.y + dy / L.h) < 0.012;
      if (v) dx = -L.x * L.w; if (hz) dy = -L.y * L.h;
      if ((v ? 1 : 0) !== snapV.value || (hz ? 1 : 0) !== snapH.value) {
        if ((v && !snapV.value) || (hz && !snapH.value)) runOnJS(tick)();
        snapV.value = v ? 1 : 0; snapH.value = hz ? 1 : 0; runOnJS(setGuides)({ v, h: hz });
      }
      mx.value = dx; my.value = dy;
    })
    .onEnd(() => { if (drags.value) { drags.value = 0; letGo(); } });
  const mPinch = Gesture.Pinch().enabled(canMove).onStart(() => { pinches.value = grab() ? 1 : 0; }).onUpdate((e) => { if (pinches.value) ms.value = e.scale; }).onEnd(() => { if (pinches.value) { pinches.value = 0; letGo(); } });
  const mTurn = Gesture.Rotation().enabled(canMove).onStart(() => { turns.value = grab() ? 1 : 0; })
    .onUpdate((e) => {
      if (!turns.value) return;
      let r = (e.rotation * 180) / Math.PI;
      const total = L.rotate + r, near = Math.round(total / 90) * 90, snap = Math.abs(total - near) < 4;
      if (snap) r = near - L.rotate;
      if ((snap ? 1 : 0) !== snapR.value) { snapR.value = snap ? 1 : 0; if (snap) runOnJS(tick)(); }
      mr.value = r;
    })
    .onEnd(() => { if (turns.value) { turns.value = 0; letGo(); } });
  const mTap = Gesture.Tap().enabled(!sheetOpen).maxDuration(350).onEnd((_e, ok) => { if (ok) runOnJS(surfaceTap)(); });
  const surface = Gesture.Race(Gesture.Simultaneous(mPan, mPinch, mTurn), mTap);
  const box = placedBox(layout, frame.w, frame.h);
  const mediaLook = useAnimatedStyle(() => ({
    transform: [{ translateX: L.x * L.w + mx.value }, { translateY: L.y * L.h + my.value }, { rotate: L.rotate + mr.value + 'deg' }, { scale: (layout?.scale || 1) * ms.value }] as any,
  }));

  const edited = drafts.some((d) => d.overlays.length || d.stickers.length || d.caption.trim() || d.track || d.filter || d.strokes.length);
  // Leaving with edits: keep it as a draft on the phone (like Instagram), or throw it away.
  const keepDraft = async () => {
    try {
      await saveStoryDraft(items.map((p) => ({ ...p })), { drafts: drafts.map((d) => ({ ...d, thumb: null, track: d.track?.id || null })) }, saved?.id);
    } catch (problem) { require('../lib/errors').reportError(problem, { place: 'story draft' }); Alert.alert(t('somethingWrong')); return; }
    try { song.pause(); video.pause(); } catch { /* gone */ }
    onBack();
  };
  const leave = () => {
    if (!edited && !saved) { onBack(); return; }
    if (chat) { Alert.alert(t('discardClip'), undefined, [{ text: t('discardWord'), style: 'default', onPress: onBack }, { text: t('keepEditing'), style: 'cancel' }]); return; }
    Alert.alert(t('discardStory'), t('discardStoryHint'), [
      { text: t('saveDraft'), onPress: keepDraft },
      { text: t('discardWord'), style: 'default', onPress: () => { if (saved) deleteStoryDraft(saved.id); onBack(); } },
      { text: t('keepEditing'), style: 'cancel' },
    ]);
  };
  const me = account.asArtist && account.listener?.artist ? { name: inWaves(account.listener.artist).name, avatar: inWaves(account.listener.artist).avatar } : { name: account.listener?.name || '', avatar: account.listener?.avatar };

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
    } catch (problem: any) { setToast(problem?.message || t('somethingWrong')); }
  };

  // One at a time: a second tap while it's being got ready doesn't post it twice.
  const sharing = useRef(false);
  const share = async (picked: 'everyone' | 'friends' | null, people: number[] = []) => {
    if (sharing.current || (!picked && !people.length)) return;
    sharing.current = true;
    try { await shareNow(picked, people); } finally { sharing.current = false; }
  };
  const shareNow = async (picked: 'everyone' | 'friends' | null, people: number[]) => {
    if (busy) return;
    // Only to people: it goes to them in Messages and isn't on your story.
    const who: 'everyone' | 'friends' | 'direct' = picked || 'direct';
    setShareOpen(false);
    if (who === 'friends') {
      const list = await api<{ friends: unknown[] }>('/api/app/w/close-friends', { token: account.token }).catch(() => peek<{ friends: unknown[] }>('/api/app/w/close-friends', account.token) || null);
      // Nobody would see it (or it isn't known who would): not put up.
      if (!list) { Alert.alert(t('somethingWrong')); return; }
      if (!list?.friends?.length) {
        Alert.alert(t('noCloseFriends'), t('noCloseFriendsHint'), [
          { text: t('cancel'), style: 'cancel' },
          { text: t('addPeopleWord'), onPress: () => router.push({ pathname: '/story-settings', params: { page: 'close' } }) },
        ]);
        return;
      }
    }
    setBusy(true);
    try {
      const { captureRef } = Platform.OS === 'web' ? { captureRef: null as any } : require('react-native-view-shot');
      const asFile = (file: string) => (/^(file|https?|data):/.test(file) ? file : 'file://' + file);
      // Drawings become see-through pictures (each one shown in turn to be captured).
      const drawings: Record<number, { uri: string; type: string } | null> = {};
      for (let i = 0; i < items.length; i += 1) {
        if (!drafts[i].strokes.length || !captureRef) continue;
        if (i !== at) { setAt(i); await new Promise((r) => setTimeout(r, 180)); }
        try { drawings[i] = { uri: asFile(await captureRef(drawRef.current, { format: 'png', result: 'tmpfile' })), type: 'image/png' }; } catch { drawings[i] = null; }
      }
      // Each one made ready here (pictures sized, covers taken), then they go up in order.
      const ready = [];
      for (let i = 0; i < items.length; i += 1) {
        const p = items[i]; const d = drafts[i];
        let main = { uri: p.uri, type: p.kind === 'video' ? 'video/mp4' : 'image/jpeg' };
        let ext = p.kind === 'video' ? (/\.mov$/i.test(p.uri) ? 'mov' : 'mp4') : 'jpg';
        if (ext === 'mov') main = { ...main, type: 'video/quicktime' };
        if (p.kind === 'text') {
          // Text on a colour: the colour goes up as the picture, the words stay words on top.
          const file = await captureRef(backRef, { format: 'jpg', quality: 0.9, result: 'tmpfile', width: 1080, height: Math.round((1080 * frame.h) / frame.w) });
          main = { uri: asFile(file), type: 'image/jpeg' }; ext = 'jpg';
        } else if (p.kind === 'photo' && Platform.OS !== 'web') {
          const out = await photoFor(p.uri, p.width, p.height);
          main = { uri: out.uri, type: 'image/jpeg' }; ext = 'jpg';
        }
        let poster: { uri: string; type: string } | null = null;
        if (p.kind === 'video' && d.thumb && thumbRefs.current[i] && captureRef) {
          try { poster = { uri: asFile(await captureRef(thumbRefs.current[i], { format: 'jpg', quality: 0.92, result: 'tmpfile' })), type: 'image/jpeg' }; } catch { poster = null; }
        }
        // (One you never got to, of several: its cover is made now.)
        if (p.kind === 'video' && !poster) { const uri = await stillOf(p.uri, stillAt(d.layout?.trim?.from || 0, d.layout?.trim?.to || p.duration)); if (uri) poster = { uri, type: 'image/jpeg' }; }
        // Into Photos too, if you turned that on: a photo with all that's on it, like the Save button.
        if (captureRef && savesStories()) {
          if (p.kind === 'video') storyToPhotos(p.uri);
          else { if (i !== at) setAt(i); await new Promise((r) => setTimeout(r, i === at ? 0 : 420)); try { storyToPhotos(await captureRef(frameRef, { format: 'jpg', quality: 0.92, result: 'tmpfile' })); } catch { /* it's still posted */ } }
        }
        ready.push({
          main, ext, poster, kind: (p.kind === 'video' ? 'video' : 'photo') as 'video' | 'photo', duration: d.layout?.trim ? d.layout.trim.to - d.layout.trim.from : p.duration, drawing: drawings[i] || null, trackId: d.track?.id || null, soundStart: 0,
          caption: d.caption.trim(), asArtist: Boolean(account.asArtist && account.listener?.artist),
          overlays: d.overlays.filter((o) => o.text.trim()), stickers: d.stickers, audience: who, to: people, videoMuted: d.muted, allowReplies: replies, filter: d.filter, layout: d.layout,
        });
      }
      try { song.pause(); video.pause(); } catch { /* gone */ }
      const asArtist = Boolean(account.asArtist && account.listener?.artist);
      const l = account.listener;
      postStories(ready, account.token, l ? (asArtist && l.artist
        ? { id: l.id, artistId: Number(l.artist.id), name: inWaves(l.artist).name, username: inWaves(l.artist).username || l.username || '', avatar: inWaves(l.artist).avatar || '', verified: true }
        : { id: l.id, name: l.name, username: l.username || '', avatar: l.avatar || '', verified: (l as any).verified || false }) : undefined);
      // A draft that's now posted leaves the drafts (its files go once they're up).
      if (saved) deleteStoryDraft(saved.id, false);
      goBack();
    } catch (problem: any) {
      Alert.alert(problem?.message || t('somethingWrong'));
      setBusy(false);
    }
  };

  // Sent to the chat it was opened from: a photo goes as one picture with all that's on it; over a video what's on it goes as a see-through one.
  const sendChat = async () => {
    if (!chat || busy) return; setBusy(true); setStrip(false);
    try {
      const list: Moment[] = []; const { captureRef } = Platform.OS === 'web' ? { captureRef: null as any } : require('react-native-view-shot');
      for (let i = 0; i < items.length; i += 1) {
        const p = items[i]; const d = drafts[i]; if (i !== at) setAt(i); await new Promise((ok) => setTimeout(ok, i === at ? 120 : 420));
        const l = d.layout; const over = Boolean(d.overlays.length || d.stickers.length || d.strokes.length); const moved = Boolean(l && (l.x || l.y || l.rotate || l.scale !== 1 || l.back.type !== 'blur'));
        if (p.kind !== 'video') {
          let out = { uri: p.uri, width: p.width, height: p.height };
          if (captureRef && (p.kind === 'text' || p.fresh || over || moved || d.filter)) { const h = Math.round((1080 * frame.h) / frame.w); out = { uri: await shotOf(frameRef.current, 1080, h), width: 1080, height: h }; }
          else if (p.uri) out = await photoFor(p.uri, p.width, p.height);
          list.push({ kind: 'photo', uri: out.uri, w: out.width, h: out.height, seconds: 0, track: d.track?.id || null }); continue;
        }
        if (await sizeOf(p.uri) > UPLOAD_LIMIT) throw new Error(t('videoTooHeavy'));
        const trim = l?.trim; const file = over && captureRef ? await captureRef(overRef.current, { format: 'png', result: 'tmpfile' }) : ''; const poster = await stillOf(p.uri, stillAt(trim?.from || 0, trim?.to || p.duration));
        list.push({ kind: 'video', uri: p.uri, poster: poster || undefined, over: file ? (/^(file|data|blob):/.test(file) ? file : 'file://' + file) : undefined, w: p.width, h: p.height, seconds: Math.round(trim ? trim.to - trim.from : p.duration), filter: d.filter, layout: l, track: d.track?.id || null, muted: d.muted });
      }
      try { song.pause(); video.pause(); } catch { /* gone */ }
      sendMoments(chat, list, stay, account.token, (words) => say(words || t('somethingWrong'))); goBack();
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); setBusy(false); }
  };

  const putWords = (o: Overlay) => {
    const w = writing;
    setWriting(null);
    const filled = o.text.trim().length > 0;
    if (w === 'new' || w === null) { if (filled) setOverlays((list) => [...list, o]); return; }
    setOverlays((list) => (filled ? list.map((x, i) => (i === w ? o : x)) : list.filter((_, i) => i !== w)));
  };
  const putSticker = (s: StorySticker) => {
    const i0 = form?.index ?? null;
    setForm(null);
    setStickers((list) => (i0 === null ? [...list, s].slice(-6) : list.map((x, i) => (i === i0 ? s : x))));
  };
  const putPhoto = (p: OnePhoto) => {
    setPhotos(false); setHint(Math.min(stickers.length, 5));
    setStickers((list) => [...list, { type: 'photo', photo: p.uri, ratio: p.width / Math.max(1, p.height), shape: 'full', x: 0.5, y: 0.5, scale: 1 } as StorySticker].slice(-6));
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
  const movingWords = { top: frame.top, hand, guide: 'both' as const, onDrag: setDragging, onOver: (on: boolean) => { setOver(on); if (on && Platform.OS === 'ios') require('../lib/haptics').selectionAsync().catch(() => {}); } };
  const still = picked.kind === 'photo' ? picked.uri : null;

  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const media = picked.kind !== 'text';
  const tools: ({ key: string; label: string; icon?: any; node?: React.ReactNode; on: () => void } | null)[] = [
    { key: 'text', label: t('textWord'), node: <T weight="bold" size={17} style={{ color: '#fff' }}>Aa</T>, on: () => setWriting('new') },
    { key: 'stickers', label: t('stickersWord'), icon: 'happy-outline', on: () => setTray(true) },
    { key: 'music', label: t('musicWord'), icon: 'musical-notes-outline', on: () => setChoosing(true) },
    { key: 'effects', label: t('effectsWord'), icon: 'sparkles-outline', on: () => setStrip(!strip) },
    picked.kind === 'video' ? { key: 'sound', label: muted ? t('soundOffWord') : t('soundOnWord'), icon: muted ? 'volume-mute-outline' : 'volume-high-outline', on: () => setMuted(!muted) } : null,
    // What's behind a picture is a photo's choice (a video fills its frame); a written story has its own colours.
    ...(picked.kind === 'video' ? [] : [media ? { key: 'background', label: t('backgroundWord'), icon: 'image-outline', on: () => { setStrip(false); setBackMode(layout); } } : { key: 'back', label: t('backgroundWord'), icon: 'color-palette-outline', on: () => setBack((back + 1) % TEXT_BACKS.length) }]),
    { key: 'draw', label: t('drawWord'), icon: 'brush-outline', on: () => setDrawing(true) },
    { key: 'mention', label: t('mentionWord'), icon: 'at', on: () => setForm({ kind: 'mention', index: null }) },
    { key: 'save', label: t('saveWord'), icon: 'download-outline', on: save },
    { key: 'more', label: t('more'), icon: 'ellipsis-horizontal', on: () => setMoreOpen(true) },
  ];
  const chrome = !dragging && !moving && writing === null && !form && !backMode && !trimming && !drawing && !choosing && !shareOpen && looks === null && cutting === null;
  // Choosing a song, like Instagram: the story shrinks to a small preview at the top, the list below it.
  const small = Math.min(0.36, (win.height * 0.3) / frame.h);
  const smallTop = insets.top + 12;
  const sheetTop = smallTop + frame.h * small + 14;
  const lift = smallTop - (win.height / 2 + (frame.top - win.height / 2) * small);
  // One motion: the story shrinks exactly as far as the sheet has risen (and grows back as it's pulled down).
  const musicTop = useSharedValue(win.height);
  // The share sheet shrinks it to the top too, like Instagram's.
  const shareP = useSharedValue(0);
  useEffect(() => { shareP.value = withTiming(shareOpen ? 1 : 0, { duration: 280, easing: Easing.out(Easing.cubic) }); }, [shareOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const shrinkLook = useAnimatedStyle(() => {
    const p = Math.max(shareP.value, Math.min(1, (win.height - musicTop.value) / Math.max(1, win.height - sheetTop)), 0);
    return { transform: [{ translateY: lift * p }, { scale: 1 - (1 - small) * p }] as any };
  });
  const said = hint === null || sheetOpen ? null : stickers[hint]; const hinted = said?.type === 'photo' ? said : null;
  const cut = cutting === null ? null : stickers[cutting];
  const round = (label: string, on: () => void, look: React.ReactNode) => <Press onPress={on} hitSlop={3} scaleTo={0.88} accessibilityLabel={label} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(30,30,32,0.62)', alignItems: 'center', justifyContent: 'center' }}>{look}</Press>;
  const dark = { textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4 };
  const showSuggestion = !chat && chrome && !track && !noSuggestion && suggestion && !strip;

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Animated.View pointerEvents={choosing ? 'none' : 'auto'} style={[{ flex: 1 }, shrinkLook]}>
      {/* The story itself: what's in here is what goes up (and what Save keeps). */}
      <View ref={frameRef} collapsable={false} style={{ position: 'absolute', top: frame.top, left: 0, width: frame.w, height: frame.h, borderRadius: chat ? (busy ? 0 : 26) : 14, overflow: 'hidden', backgroundColor: '#111' }}>
        <GestureDetector gesture={surface}>
        <View collapsable={false} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
          {picked.kind === 'text' ? (
            <View ref={backRef} collapsable={false} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
              <LinearGradient colors={TEXT_BACKS[back] as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
            </View>
          ) : (
            <>
              <StoryBackdrop layout={layout} still={still || null} />
              <Animated.View pointerEvents="none" style={[{ position: box.position, left: box.left, top: box.top, width: box.width, height: box.height }, mediaLook]}>
                {picked.kind === 'video'
                  ? <VideoView allowsVideoFrameAnalysis={false} player={video} style={{ flex: 1 }} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} />
                  : <SharpImage zoom={Math.max(1, layout?.scale || 1)} source={{ uri: picked.uri }} style={{ flex: 1 }} contentFit="cover" />}
              </Animated.View>
            </>
          )}
          <FilterTint filter={filter} />
          {picked.kind === 'text' && !overlays.length && writing === null && !track ? (
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '44%', alignItems: 'center' }}>
              <T weight="bold" size={28} style={{ color: 'rgba(255,255,255,0.8)' }}>{t('tapToType')}</T>
            </View>
          ) : null}
        </View>
        </GestureDetector>
        <View ref={overRef} collapsable={false} pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, width: frame.w, height: frame.h }}>
        {overlays.map((o, i) => (writing === i ? null : (
          <Placed key={at + 'o' + i} x={o.x} y={o.y} w={frame.w} h={frame.h} scale={o.size / 30} rotate={o.rotate}
            move={{ ...movingWords, off: sheetOpen, min: (o.style === 'emoji' ? 20 : 12) / 30, max: (o.style === 'emoji' ? 220 : 110) / 30,
              onMove: (p) => setOverlays((list) => list.map((x, j) => (j === i ? { ...x, x: p.x, y: p.y, size: Math.round(p.scale * 30), rotate: p.rotate } : x))),
              onTap: () => { if (o.style !== 'emoji') setWriting(i); },
              onDrop: () => setOverlays((list) => list.filter((_, j) => j !== i)) }}>
            <StoryWord o={o} k={frame.k} />
          </Placed>
        )))}
        {/* The drawing, under the stickers (kept as a see-through picture when it goes up). */}
        <View ref={drawRef} collapsable={false} pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: frame.w, height: frame.h }}>
          {strokes.length && !drawing ? <Drawing strokes={strokes} /> : null}
        </View>
        {stickers.map((s, i) => (cutting === i ? null : (
          <Placed key={at + 's' + i} x={s.x} y={s.y} w={frame.w} h={frame.h} scale={s.scale || 1} rotate={s.rotate}
            move={{ ...movingWords, off: sheetOpen, min: 0.5, max: 2.2, onDrag: (on) => { if (on) setHint(null); setDragging(on); },
              onMove: (p) => setStickers((list) => list.map((x, j) => (j === i ? { ...x, x: p.x, y: p.y, scale: p.scale, rotate: p.rotate } : x))),
              onTap: () => { if (s.type === 'music') setChoosing(true); else if (s.type === 'photo') { setHint(null); setCutting(i); } else if (s.type !== 'wave' && s.type !== 'story') setForm({ kind: s.type, index: i }); },
              // Throwing the song's sticker away takes the song off too.
              onDrop: () => { if (s.type === 'music') setTrack(null); setStickers((list) => list.filter((_, j) => j !== i)); } }}>
            <View pointerEvents="none"><StickerLook s={s} k={frame.k * (s.scale || 1)} face={me} editing /></View>
          </Placed>
        )))}
        </View>
      </View>
      {/* Each video's cover, kept off screen so it can be turned into a picture when posting. */}
      {items.map((p, i) => (p.kind === 'video' && drafts[i].thumb ? (
        <View key={'thumb' + i} ref={(r) => { thumbRefs.current[i] = r; }} collapsable={false} style={{ position: 'absolute', left: -3000, width: 360, height: Math.round(360 * (p.height / Math.max(p.width, 1))) }}>
          <Image source={drafts[i].thumb} style={{ width: '100%', height: '100%' }} />
        </View>
      ) : null))}

      {/* Over the story, not part of it. */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: frame.top, left: 0, width: frame.w, height: frame.h }}>
        {dragging ? <StoryBin over={over} w={frame.w} h={frame.h} words={t('dragToDelete')} /> : null}
        {/* Lines when the picture sits right in the middle. */}
        {guides.v ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: frame.w / 2 - 0.5, width: 1, backgroundColor: '#3fb4ff' }} /> : null}
        {guides.h ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: frame.h / 2 - 0.5, height: 1, backgroundColor: '#3fb4ff' }} /> : null}
        <Flash text={flash} />
        {hinted ? <Animated.View pointerEvents="none" entering={FadeIn.duration(180)} exiting={FadeOut.duration(180)} style={{ position: 'absolute', left: 0, right: 0, top: Math.max(6, hinted.y * frame.h - (shapeBox(hinted).h * frame.k * (hinted.scale || 1)) / 2 - 28), alignItems: 'center' }}><T weight="bold" size={14} style={{ color: '#fff', ...dark }}>{t('tapForMore')}</T></Animated.View> : null}
        {chrome && chat ? (
          <View pointerEvents="box-none" style={{ position: 'absolute', top: 13, left: 13, right: 13, flexDirection: 'row', justifyContent: 'space-between' }}>
            {round(t('closeWord'), leave, <Icon name="close" size={29} color="#fff" />)}
            <View pointerEvents="box-none" style={{ flexDirection: 'row', gap: 7 }}>
              {media ? round(t('effectsWord'), () => { setStrip(false); setLooks(filter); }, <EditIcon name="stars" size={27} />) : round(t('backgroundWord'), () => setBack((back + 1) % TEXT_BACKS.length), <Icon name="color-palette-outline" size={25} color="#fff" />)}
              {round(t('textWord'), () => setWriting('new'), <T weight="bold" size={19} style={{ color: '#fff' }}>Aa</T>)}
              {round(t('drawWord'), () => setDrawing(true), <EditIcon name="draw" size={26} />)}
              {round(t('stickersWord'), () => setTray(true), <EditIcon name="sticker" size={27} />)}
              {round(t('musicWord'), () => setChoosing(true), <Icon name="musical-notes-outline" size={25} color="#fff" />)}
              {round(t('more'), () => setMenu(true), <Icon name="ellipsis-horizontal" size={22} color="#fff" />)}
            </View>
          </View>
        ) : null}
        {looks !== null ? (
          <>
            <View style={{ position: 'absolute', top: 14, left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Press onPress={() => { setFilter(looks); setLooks(null); }} hitSlop={12}><T weight="bold" size={16} style={{ color: '#fff', ...dark }}>{t('cancel')}</T></Press>
              <Press onPress={() => setLooks(null)} hitSlop={12}><T weight="bold" size={16} style={{ color: '#fff', ...dark }}>{t('done')}</T></Press>
            </View>
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 34, height: 84 }}>
              <LooksRow value={filter} onChange={setFilter} onShoot={() => setLooks(null)} fill="#fff" bare />
              <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', width: 84, height: 84, borderRadius: 42, borderWidth: 4.5, borderColor: '#fff' }} />
            </View>
          </>
        ) : null}
        {chrome && !chat ? (
          <>
            <View style={{ position: 'absolute', top: 10, [rtl ? 'right' : 'left']: 10 }}>
              <Press onPress={leave} hitSlop={10} accessibilityLabel={t('closeWord')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="close" size={26} color="#fff" />
              </Press>
            </View>
            {/* A song to try, like Instagram's suggested audio. */}
            {showSuggestion && suggestion ? (
              <View pointerEvents="box-none" style={{ position: 'absolute', top: 12, alignSelf: 'center', alignItems: 'center', gap: 3, maxWidth: frame.w - 150 }}>
                <View style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingVertical: 5, paddingHorizontal: 8, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.45)' }}>
                  <Press onPress={() => pickSong(suggestion)} scaleTo={0.95} style={{ flexDirection: dir, alignItems: 'center', gap: 6, flexShrink: 1 }} accessibilityLabel={t('suggestedAudio')}>
                    {suggestion.cover ? <Image source={{ uri: suggestion.cover }} style={{ width: 22, height: 22, borderRadius: 4 }} /> : <Icon name="musical-notes" size={16} color="#fff" />}
                    <T weight="bold" size={12} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{catalog.artistOf(suggestion).name} · {suggestion.title}</T>
                  </Press>
                  <Press onPress={() => setNoSuggestion(true)} hitSlop={8} accessibilityLabel={t('closeWord')}><Icon name="close-circle" size={16} color="rgba(255,255,255,0.8)" /></Press>
                </View>
                <T size={11} style={{ color: 'rgba(255,255,255,0.8)', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 3 }}>{t('suggestedAudio')}</T>
              </View>
            ) : null}
            {/* The tools down the side, like Instagram: the main five; the arrow opens the rest, with names. */}
            <View pointerEvents="box-none" style={{ position: 'absolute', top: 6, [rtl ? 'left' : 'right']: 8, gap: 2, alignItems: rtl ? 'flex-start' : 'flex-end' }}>
              {tools.filter(Boolean).slice(0, labels ? undefined : 5).map((x, i) => x && (
                <Animated.View key={x.key} entering={i >= 5 ? FadeInUp.duration(180).delay((i - 5) * 25) : undefined} exiting={i >= 5 ? FadeOut.duration(120) : undefined}>
                  <Press onPress={x.on} hitSlop={4} scaleTo={0.88} accessibilityLabel={x.label} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingVertical: 5 }}>
                    {labels ? <Animated.View entering={FadeIn.duration(160)}><T weight="bold" size={13} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 4 }}>{x.label}</T></Animated.View> : null}
                    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: x.key === 'effects' && strip ? '#fff' : 'transparent', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } }}>
                      {x.node || <Icon name={x.icon} size={25} color={x.key === 'effects' && strip ? '#000' : '#fff'} />}
                    </View>
                  </Press>
                </Animated.View>
              ))}
              <Press onPress={() => setLabels(!labels)} hitSlop={8} accessibilityLabel={t('more')} style={{ width: 38, height: 30, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={labels ? 'chevron-up' : 'chevron-down'} size={22} color="#fff" />
              </Press>
            </View>
          </>
        ) : null}
        {/* Choosing the background: Cancel puts it back as it was. */}
        {backMode ? (
          <View pointerEvents="box-none" style={{ position: 'absolute', top: 12, left: 14, right: 14, flexDirection: dir, alignItems: 'center' }}>
            <Press onPress={() => { setLayout(backMode); setBackMode(null); }} hitSlop={10}><T size={16} style={{ color: '#fff' }}>{t('cancel')}</T></Press>
            <T weight="bold" size={16} style={{ color: '#fff', flex: 1, textAlign: 'center' }}>{t('backgroundWord')}</T>
            <Press onPress={() => setBackMode(null)} hitSlop={10}><T weight="bold" size={16} style={{ color: '#fff' }}>{t('done')}</T></Press>
          </View>
        ) : null}
        {/* A light shade under the caption, so it reads on a bright picture. */}
        {chrome && !strip && !chat ? <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.4)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 96 }} /> : null}
        {/* Filters, along the bottom of the picture. */}
        {strip && chrome ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ position: 'absolute', left: 0, right: 0, bottom: 64 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 14 }}>
            {FILTERS.map((x) => (
              <Press key={x.key || 'normal'} onPress={() => { setFilter(x.key); setFlash(filterName(x.key)); }} scaleTo={0.94} style={{ alignItems: 'center', gap: 4 }} accessibilityLabel={t(x.word)}>
                <View style={{ width: 58, height: 78, borderRadius: 10, overflow: 'hidden', borderWidth: filter === x.key ? 2.5 : 1, borderColor: filter === x.key ? '#fff' : 'rgba(255,255,255,0.4)', backgroundColor: '#333' }}>
                  {picked.kind === 'photo' ? <Image source={{ uri: picked.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    : picked.kind === 'video' && thumb ? <Image source={thumb} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                      : <LinearGradient colors={TEXT_BACKS[back] as any} style={{ flex: 1 }} />}
                  <FilterTint filter={x.key} />
                </View>
                <T weight="bold" size={11} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{t(x.word)}</T>
              </Press>
            ))}
          </ScrollView>
        ) : null}
        {/* Several picked: each one, to edit on its own. */}
        {items.length > 1 && chrome && !strip ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ position: 'absolute', left: 0, right: 0, bottom: 56 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}>
            {items.map((p, i) => (
              <Press key={i} onPress={() => { setAt(i); setWriting(null); }} scaleTo={0.92} accessibilityLabel={String(i + 1)}
                style={{ width: 38, height: 58, borderRadius: 29, overflow: 'hidden', borderWidth: i === at ? 2 : 0, borderColor: '#fff', backgroundColor: '#333', opacity: i === at ? 1 : 0.75 }}>
                {p.kind === 'photo' ? <Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  : drafts[i].thumb ? <Image source={drafts[i].thumb} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={14} color="#fff" /></View>}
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
      {chrome && !strip && !chat ? (
        <KeyboardSpace pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' }}>
          {/* Like Instagram: "Add a caption…" on the story; tapped, a bar with your picture rides on the keyboard. */}
          {captionOn ? <Pressable onPress={() => require('react-native').Keyboard.dismiss()} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)' }} /> : null}
          <View pointerEvents="box-none" style={captionOn
            ? { flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#17181C', borderTopLeftRadius: 16, borderTopRightRadius: 16 }
            : { marginBottom: win.height - (frame.top + frame.h) + (items.length > 1 ? 70 : 8), paddingHorizontal: 20, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
            {captionOn ? <Avatar name={me.name} uri={me.avatar || undefined} size={32} /> : null}
            <TextInput value={caption} onChangeText={setCaption} onFocus={() => setCaptionOn(true)} onBlur={() => setCaptionOn(false)} placeholder={t('addCaption')} placeholderTextColor={captionOn ? 'rgba(255,255,255,0.5)' : '#fff'}
              maxLength={300} returnKeyType="done" blurOnSubmit
              style={captionOn
                ? { flex: 1, minHeight: 40, paddingHorizontal: 4, color: '#fff', fontSize: 16, textAlign: rtl ? 'right' : 'left' }
                : { minWidth: 160, maxWidth: frame.w - 40, paddingHorizontal: 0, paddingVertical: 10, color: '#fff', fontSize: 13, fontWeight: '600', textAlign: rtl ? 'right' : 'left' }} />
            {captionOn ? <Press onPress={() => require('react-native').Keyboard.dismiss()} hitSlop={8}><T weight="bold" size={15} style={{ color: '#fff' }}>{t('done')}</T></Press> : null}
          </View>
        </KeyboardSpace>
      ) : null}

      {/* Under the story: who sees it, and the arrow; or, while choosing the background, the choices. */}
      {backMode && layout ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ position: 'absolute', left: 0, right: 0, top: frame.top + frame.h + 8, height: 52 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 14, alignItems: 'center' }}>
          {/* Fill the frame, or fit inside it. */}
          <Press onPress={() => setLayout({ ...layout, fit: layout.fit === 'contain' ? 'cover' : 'contain', x: 0, y: 0, scale: 1, rotate: 0 })} scaleTo={0.9} accessibilityLabel={t('fitWord')}
            style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={layout.fit === 'contain' ? 'expand-outline' : 'contract-outline'} size={20} color="#fff" />
          </Press>
          <Press onPress={() => setLayout({ ...layout, back: { type: 'blur' } })} scaleTo={0.9} accessibilityLabel={t('plainBack')}
            style={{ width: 42, height: 42, borderRadius: 21, overflow: 'hidden', borderWidth: layout.back.type === 'blur' ? 3 : 1.5, borderColor: '#fff', backgroundColor: '#111' }}>
            <View />
          </Press>
          {BACK_COLORS.map((c, i) => {
            const on = layout.back.type === 'color' && layout.back.colors.join() === c.join();
            return (
              <Press key={i} onPress={() => setLayout({ ...layout, back: { type: 'color', colors: c } })} scaleTo={0.9} accessibilityLabel={c.join(' ')}
                style={{ width: 42, height: 42, borderRadius: 21, overflow: 'hidden', borderWidth: on ? 3 : 1.5, borderColor: '#fff' }}>
                <LinearGradient colors={(c.length > 1 ? c : [c[0], c[0]]) as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
              </Press>
            );
          })}
        </ScrollView>
      ) : chat && looks !== null ? (
        filter ? <View style={{ position: 'absolute', alignSelf: 'center', top: frame.top + frame.h + 14, height: 44, minWidth: 220, borderRadius: 22, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', backgroundColor: '#1D1F24' }}>
          <View style={{ width: 22 }} /><T weight="bold" size={13.5} style={{ flex: 1, textAlign: 'center', color: '#fff' }}>{filterName(filter)}</T>
          <Press onPress={() => setFilter('')} hitSlop={12} accessibilityLabel={t('removeWord')}><Icon name="close-circle-outline" size={22} color="#fff" /></Press>
        </View> : null
      ) : chat ? (chrome ? (
        <View style={{ position: 'absolute', left: 13, right: 13, top: frame.top + frame.h + 12, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {chat.group ? <View /> : <Press onPress={() => setStay(stay === 'replay' ? 'once' : stay === 'once' ? 'keep' : 'replay')} disabled={busy} hitSlop={8} accessibilityLabel={t(STAYS[stay])} style={{ height: 48, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <EditIcon name={stay === 'keep' ? 'round' : 'ring'} size={28} />{stay === 'once' ? <View pointerEvents="none" style={{ position: 'absolute', left: 13, width: 28, alignItems: 'center' }}><T weight="bold" size={12} style={{ color: '#fff' }}>1</T></View> : null}
            <T weight="bold" size={15} style={{ color: '#fff' }}>{t(STAYS[stay])}</T>
          </Press>}
          <Press onPress={sendChat} disabled={busy || (!media && !overlays.length && !stickers.length && !strokes.length)} scaleTo={0.95} accessibilityLabel={t('sendWord')} style={{ height: 47, borderRadius: 24, paddingLeft: 10, paddingRight: 18, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: '#fff', opacity: busy || (!media && !overlays.length && !stickers.length && !strokes.length) ? 0.6 : 1 }}>
            {busy ? <ActivityIndicator color="#000" style={{ width: 28 }} /> : <Avatar name={chat.name} uri={chat.face || undefined} size={28} />}
            <T weight="bold" size={14.5} style={{ color: '#000' }}>{t('sendWord')}</T>
          </Press>
        </View>
      ) : null) : chrome ? (
        <View style={{ position: 'absolute', left: 10, right: 10, top: frame.top + frame.h + 8, height: 48, flexDirection: dir, gap: 8, alignItems: 'center' }}>
          <Press onPress={() => share('everyone')} disabled={busy} scaleTo={0.96} accessibilityLabel={t('shareToStory')} style={{ flex: 1, height: 48, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 24, backgroundColor: '#1D1F24', opacity: busy ? 0.6 : 1 }}>
            <Avatar name={me.name} uri={me.avatar || undefined} size={28} />
            <T weight="bold" size={14} style={{ color: '#fff' }}>{t('shareToStory')}</T>
          </Press>
          <Press onPress={() => share('friends')} onLongPress={() => router.push({ pathname: '/story-settings', params: { page: 'close' } })} disabled={busy} scaleTo={0.96} accessibilityLabel={t('closeFriends')} style={{ flex: 1, height: 48, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 24, backgroundColor: '#1D1F24', opacity: busy ? 0.6 : 1 }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: CLOSE_GREEN, alignItems: 'center', justifyContent: 'center' }}><Icon name="star" size={15} color="#fff" /></View>
            <T weight="bold" size={14} style={{ color: '#fff' }}>{t('closeFriends')}</T>
          </Press>
          {/* The arrow: choose where it goes, then share. */}
          <Press onPress={() => setShareOpen(true)} disabled={busy} scaleTo={0.9} accessibilityLabel={t('shareWord')} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            {busy ? <ActivityIndicator color="#000" /> : <Icon name={rtl ? 'arrow-back' : 'arrow-forward'} size={24} color="#000" />}
          </Press>
        </View>
      ) : null}

      {drawing ? <DrawTool top={frame.top} w={frame.w} h={frame.h} start={strokes} onDone={(list) => { setStrokes(list); setDrawing(false); }} /> : null}
      {trimming && picked.kind === 'video' ? (
        <StoryTrim player={video} uri={picked.uri} duration={picked.duration} start={openTrim(layout?.trim?.from || 0, layout?.trim?.to || picked.duration, picked.duration, STORY_SECONDS)} top={frame.top + frame.h + 14}
          onBack={() => {
            // Back from the first trim of a lone video goes back to your photos, like Instagram.
            if (!trimmed.current.has(at) && items.length === 1 && !edited) { onBack(); return; }
            trimmed.current.add(at); setTrimming(false);
          }}
          onDone={(trim) => { trimmed.current.add(at); setLayout((l) => (l ? { ...l, trim } : l)); setTrimming(false); }} />
      ) : null}
      {writing !== null ? <StoryTextTool start={writing === 'new' ? NEW_WORDS : overlays[writing]} k={frame.k} onDone={putWords} /> : null}
      {cut?.type === 'photo' ? <PhotoCutter s={cut} k={frame.k} top={frame.top} h={frame.h} onCancel={() => setCutting(null)} onDone={(s) => { setStickers((list) => list.map((x, j) => (j === cutting ? s : x))); setCutting(null); }} /> : null}
      {form ? <StickerForm kind={form.kind} start={form.index !== null ? stickers[form.index] : null} k={frame.k} face={me} onDone={putSticker} onCancel={() => setForm(null)} /> : null}

      {chat ? <MenuSheet open={menu} onClose={() => setMenu(false)} items={[
        ...(picked.kind === 'video' ? [{ icon: (muted ? 'volume-mute-outline' : 'volume-high-outline') as any, label: t(muted ? 'soundOffWord' : 'soundOnWord'), onPress: () => setMuted(!muted) }] : []),
        { icon: 'download-outline', label: t('saveWord'), onPress: () => { setTimeout(save, 300); } },
      ]} /> : null}
      <StickerSheet plain={Boolean(chat)} visible={tray} onClose={() => setTray(false)} onPhoto={() => { setTray(false); setTimeout(() => setPhotos(true), 250); }} onPick={(kind) => { setTray(false); setTimeout(() => setForm({ kind, index: null }), 250); }} onEmoji={dropEmoji} />
      <PhotoSheet visible={photos} onClose={() => setPhotos(false)} onPick={putPhoto} onFail={(problem) => { setPhotos(false); require('../lib/errors').reportError(problem, { place: 'story sticker photo' }); Alert.alert(t('storyPickFailed')); }} />
      <DragSheet visible={shareOpen} onClose={() => { setShareOpen(false); setSharePage('main'); }} header={sharePage === 'message' ? (
        // Like Instagram's "Message": a Send on each person (Undo for a moment, then Sent), Done to finish.
        <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 14, paddingTop: 6, paddingBottom: 8 }}>
          <Press onPress={() => setSharePage('main')} hitSlop={10} accessibilityLabel={t('back')}><Icon name={rtl ? 'chevron-forward' : 'chevron-back'} size={26} /></Press>
          <T weight="bold" size={16} style={{ flex: 1, textAlign: 'center' }}>{t('messageWord')}</T>
          <Press onPress={finishMessage} hitSlop={10} disabled={!Object.keys(sentTo).length} style={{ opacity: Object.keys(sentTo).length ? 1 : 0.35 }}><T weight="bold" size={15}>{t('done')}</T></Press>
        </View>
      ) : undefined}>
        {sharePage === 'main' ? (
          <View style={{ paddingHorizontal: 20, paddingBottom: 24, gap: 2 }}>
            <T weight="bold" size={17} style={{ textAlign: 'center', marginBottom: 10 }}>{t('shareWord')}</T>
            {([['everyone', t('shareToStory')], ['friends', t('closeFriends')]] as const).map(([key, label]) => (
              <Press key={key} onPress={() => setAudience(audience === key ? null : key)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 9 }}>
                {key === 'everyone' ? <Avatar name={me.name} uri={me.avatar || undefined} size={42} />
                  : <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: CLOSE_GREEN, alignItems: 'center', justifyContent: 'center' }}><Icon name="star" size={20} color="#fff" /></View>}
                <View style={{ flex: 1 }}>
                  <T weight="bold" size={15}>{label}</T>
                  {key === 'friends' ? (
                    <Press onPress={() => { setShareOpen(false); router.push({ pathname: '/story-settings', params: { page: 'close' } }); }} hitSlop={6}>
                      <T muted size={12}>{t('addPeopleWord')} ›</T>
                    </Press>
                  ) : <T muted size={12}>{t('storyGoesEveryone')}</T>}
                </View>
                <Icon name={audience === key ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={audience === key ? colors.text : undefined} />
              </Press>
            ))}
            {/* Send it in Messages instead (not on your story), like Instagram's Message row. */}
            <Press onPress={() => setSharePage('message')} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 12 }} accessibilityLabel={t('messageWord')}>
              <View style={{ width: 42, alignItems: 'center' }}><Icon name="paper-plane-outline" size={24} /></View>
              <T weight="bold" size={15} style={{ flex: 1 }}>{t('messageWord')}</T>
              <Icon name={rtl ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.muted} />
            </Press>
            <Press onPress={() => share(audience)} disabled={!audience} scaleTo={0.97} style={{ marginTop: 14, height: 50, borderRadius: 25, backgroundColor: colors.solid, opacity: audience ? 1 : 0.4, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={16} style={{ color: colors.solidText }}>{items.length > 1 ? t('shareCount', { n: items.length }) : t('shareWord')}</T>
            </Press>
          </View>
        ) : (
          <View style={{ marginHorizontal: -4, paddingBottom: 30 }}>
            <SendToPeople chosen={[]} onToggle={() => {}} limit={60} action={(p) => {
              const st = sentTo[p.id];
              return (
                <Press onPress={() => tapSend(p.id)} disabled={st === 'sent'} scaleTo={0.94}
                  style={{ minWidth: 74, height: 32, paddingHorizontal: 14, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: st ? 'transparent' : colors.solid, borderWidth: st === 'undo' ? 1 : 0, borderColor: colors.line }}>
                  <T weight="bold" size={13} style={{ color: st ? (st === 'sent' ? colors.muted : colors.text) : colors.solidText }}>{st === 'undo' ? t('undo') : st === 'sent' ? t('sentWord') : t('send')}</T>
                </Press>
              );
            }} />
          </View>
        )}
      </DragSheet>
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
          <Press onPress={() => { setMoreOpen(false); router.push({ pathname: '/story-settings', params: { page: 'story' } }); }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 12 }}>
            <Icon name="settings-outline" size={22} />
            <T weight="bold" size={15} style={{ flex: 1 }}>{t('storySettings')}</T>
            <Icon name={rtl ? 'chevron-back' : 'chevron-forward'} size={18} />
          </Press>
        </View>
      </DragSheet>
      </Animated.View>
      {choosing ? <Pressable onPress={() => setChoosing(false)} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: sheetTop }} /> : null}
      <SoundPicker open={choosing} inlineTop={sheetTop} topValue={musicTop} onClose={() => setChoosing(false)} onPick={pickSong} selected={track?.id || null} quiet playing onToggle={() => { try { if (song.playing) song.pause(); else song.play(); } catch { /* gone */ } }} />
    </View>
  );
}
