// Post a wave, like TikTok. The media comes from the camera or the in-app gallery (or the system
// picker on phones without them yet). Edit: Add sound, how loud (videos), and text on top
// (drag it around). Then the post screen: a title and description, the cover (automatic, or pick
// one), more photos, #/@, location, who can view, more options, Drafts and Post. The trdd is never
// mixed into the file; it plays from the song itself in step with the wave.
import { AltField } from '../components/AltField';
import { useAwake } from '../lib/awake';
import AsyncStorage from '../lib/storage';
import * as ImagePicker from 'expo-image-picker';
import { checkFiles, checkRules, type Finding } from '../lib/waveCheck';
import { useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, TextInput, useWindowDimensions, View } from 'react-native';
import { Switch } from '../components/Switch';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CaptionHelp } from '../components/CaptionHelp';
import { CoverPicker } from '../components/CoverPicker';
import { EditIcon, type EditIconName, PlaceSheet, SHADE, PostSettings, SoundSheet, StickersSheet, W } from '../components/EditorSheets';
import { CaptionLine, CaptionsPanel } from '../components/Captions';
import { WordSpot } from '../components/WordSpot';
import { roomAt, toWrite, withBase, written } from '../lib/wordPlace';
import { SoundTrim } from '../components/SoundTrim';
import { Placed, StoryBin } from '../components/StoryLayers';
import { Chosen, NEW_WORDS, WordsMenu, WordsTool } from '../components/WordsTool';
import { Timeline, timelineStage } from '../components/Timeline';
import { ClipFrame, useCuts } from '../components/ClipPlayer';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { WaveVoice } from '../components/VoiceOver';
import { PollCard, PollMaker, type PollDraft } from '../components/WavePoll';
import { TagPeople, type Tagged } from '../components/TagPeople';
import { ReplyCard } from '../components/WaveFeed';
import { MenuSheet, toast } from '../components/WaveSheets';
import { Avatar, Cover, GlassIcon, Icon, Press, T } from '../components/ui';
import { stillAt, voiceWithin } from '../lib/waveEdit';
import { canvasOf, fileAt, goingUp, lineSeconds, partOf, secondsOf, startsOf, tooLong, withMore } from '../lib/clipFiles';
import { lineFrames, useJoined } from '../lib/joinedPlayer';
import { type Clip, clipSeconds, intoClip, noSteps, opened, packed, placeAt, startOf, stepBack, stepOn, stepped, totalSeconds } from '../lib/waveClips';
import { MovingWords, OverlayText, showsAt, wordsRoom, waveWords } from '../components/WaveOverlays';
import { TextTiming } from '../components/TextTiming';
import { FILTERS, FilterTint, fitFor, MovingPhoto, type Edits } from '../components/WaveLook';
import { PhotoStrip } from '../components/PhotoStrip';
import { WaveCrop } from '../components/WaveCrop';
import { LocationPicker, Sheet, VisibilityChoices } from '../components/WaveSheets';
import { inWaves, useAccount } from '../lib/account';
import { API_BASE, api } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { askMore, cameraReady, leaveAs, noteUnsaved, removeDraft, saveDraft, takeDraft, takeEdits, takeHandOver, type Media, type Overlay } from '../lib/waveDraft';
import { startUpload, uploading } from '../lib/waveUpload';
import { ownFiles, postStories, storyAudience } from '../lib/stories';
import { firstLayout } from '../components/StoryLayers';
import { FilterSwipe } from '../components/FilterSwipe';
import { TuneLayers, TunePanel } from '../components/TuneTool';
import { pictureArea } from '../lib/tune';
import { goWaves } from '../lib/wavesNav';
import { WhenPicker, whenLabel } from '../components/WhenPicker';
import { clock, MAX_WAVE_SECONDS, short, soundsList, type Said, type Wave } from '../lib/waves';

const PHOTO_SECONDS = 10;
const MAX_PHOTOS = 35;
const slideLength = (n: number) => Math.min(MAX_WAVE_SECONDS, Math.max(PHOTO_SECONDS, n * 3));
const LOCATIONS = 'luka.waveLocations';
/** Words with a name of their own here, so each keeps its place in the list when another goes. */
let names = 0; const named = <O extends Overlay>(o: O): O => ({ ...o, k: 'w' + Date.now().toString(36) + names++ });

async function asJpeg(a: { uri: string; width?: number; height?: number }): Promise<Media> {
  let out = { uri: a.uri, width: a.width || 0, height: a.height || 0 };
  try {
    const IM = require('expo-image-manipulator');
    out = await IM.manipulateAsync(a.uri, out.width > 1440 ? [{ resize: { width: 1440 } }] : [], { compress: 0.86, format: IM.SaveFormat.JPEG });
  } catch { /* sent as it is */ }
  return { uri: out.uri, type: 'photo', width: out.width, height: out.height, duration: 0 };
}

const NONE: Media[] = [];
export default function WavePost() {
  const params = useLocalSearchParams<{ from?: string; stitch?: string; alt?: string; sound?: string; caption?: string; pick?: string; replyTo?: string; replyName?: string; replyText?: string; replyAvatar?: string }>();
  const { t, colors, font, rtl, lang } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const music = usePlayer();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [first] = useState(() => ({ draft: takeDraft(), media: takeHandOver(), edits: takeEdits() }));
  const d = first.draft;
  // A video is always clips here, and its words' times are as it plays.
  const [begun] = useState(() => { const m = (d?.media || first.media || [])[0]; return m?.type === 'video' ? opened(d?.edits || first.edits, d?.overlays || [], m.duration) : null; });
  const [clips, setClips] = useState<Clip[]>(begun?.clips || []);
  // Answering a comment: it shows on the wave.
  const [replyTo, setReplyTo] = useState(d?.replyTo || (params.replyTo ? { id: Number(params.replyTo), name: params.replyName || '', avatar: params.replyAvatar || '', text: params.replyText || '' } : null));
  const [draftId] = useState(() => d?.id || Date.now().toString(36));
  const [media, setMedia] = useState<Media[]>(d?.media || first.media || []);
  const [track, setTrack] = useState<Track | null>(() => {
    const id = d ? d.trackId : params.sound ? Number(params.sound) : null;
    return id ? catalog.byId(id) || null : null;
  });
  const [start, setStart] = useState(d?.soundStart || 0);
  // Photos open with a sound already on (a popular trdd right now, or one you like); tap it to change it, or the × to post
  // without one. A video keeps its own sound.
  const [finding, setFinding] = useState(false);
  const autoSound = useRef(Boolean(d) || Boolean(params.sound) || Boolean(params.stitch));
  useEffect(() => {
    if (autoSound.current || track || !media.length) return;
    autoSound.current = true;
    if (media.some((m) => m.type === 'video')) return;
    const usable = (id: number) => { const x = catalog.byId(id); return x && x.audioUrl && x.kind !== 'video' ? x : null; };
    setFinding(true);
    soundsList(account.token).then((r) => {
      const pool = [...(r.hot || []).slice(0, 6), ...(account.likes || []).slice(0, 6)].map(usable).filter(Boolean) as Track[];
      const pick = pool.length ? pool[Math.floor(Math.random() * Math.min(pool.length, 4))] : catalog.tracks.find((x) => x.audioUrl && x.kind !== 'video');
      setTrack((cur) => cur || pick || null);
    }).catch(() => {}).finally(() => setFinding(false));
  }, [media.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const [soundVol, setSoundVol] = useState(d?.soundVolume ?? 1);
  const [videoVol, setVideoVol] = useState(d?.videoVolume ?? 1);
  const [title, setTitle] = useState(d?.title || '');
  const [caption, setCaption] = useState(d?.caption ?? String(params.caption || ''));
  const [location, setLocation] = useState(d?.location || '');
  const [visibility, setVisibility] = useState<'everyone' | 'followers' | 'friends' | 'me'>(d?.visibility || 'everyone');
  const [comments, setComments] = useState(d?.allowComments ?? true); const [alt, setAlt] = useState(String((d as any)?.alt || params.alt || ''));
  // It opens with a part of someone else's wave.
  const [stitch] = useState<{ id: number; from: number; seconds: number; name: string } | null>(() => { if (d) return (d as any).stitch || null; try { return params.stitch ? JSON.parse(params.stitch) : null; } catch { return null; } });
  const [downloads, setDownloads] = useState(d?.allowDownload ?? true); const [reuse, setReuse] = useState((d as any)?.allowReuse ?? true);
  const [ai, setAi] = useState(d?.ai ?? false);
  const [overlays, setOverlays] = useState<Overlay[]>(() => (begun?.words || d?.overlays || []).map((o) => named(withBase(waveWords(o)))));
  // What's said in the video, with its times.
  const [spoken, setSpoken] = useState<Said[]>(d?.words || []); const [writtenNow, setWrittenNow] = useState<Said[]>([]);
  // Where words were just written, to glide from there to their place.
  const [wrote, setWrote] = useState<{ k: string; x: number; y: number } | null>(null);
  const [poll, setPoll] = useState<PollDraft | null>(d?.poll || null);
  const [polling, setPolling] = useState(false);
  const [tagged, setTagged] = useState<Tagged[]>(d?.people || []);
  const [partners, setPartners] = useState<Tagged[]>(d?.partners || []);
  const [cover, setCover] = useState<string | null>(d?.cover || null);
  const artist = account.listener?.artist ? inWaves(account.listener.artist) : null;
  const [asArtist, setAsArtist] = useState(Boolean((d?.asArtist ?? account.asArtist) && artist));
  const [picker, setPicker] = useState(false);
  const [step, setStep] = useState<'edit' | 'details'>('edit');
  // Looked at as it will be, from the post page.
  const [previewing, setPreviewing] = useState(false);
  const [writing, setWriting] = useState(false);
  const [stripOff, setStripOff] = useState(false);
  const [posting, setPosting] = useState('');
  const [sheet, setSheet] = useState<'' | 'location' | 'visibility' | 'more' | 'when' | 'people' | 'partners'>('');
  // Post later: the time it goes up (null = now).
  const [publishAt, setPublishAt] = useState<Date | null>(() => (d?.publishAt && Date.parse(d.publishAt) > Date.now() + 5 * 60e3 ? new Date(d.publishAt) : null));
  const [editing, setEditing] = useState<{ index: number; o: Overlay; from?: { x: number; y: number; scale: number; rotate: number } | null; ready?: boolean } | null>(null);
  const [recentPlaces, setRecentPlaces] = useState<string[]>([]);
  const thumbRef = useRef<any>(null);
  const [thumb, setThumb] = useState<any>(null);
  const captionRef = useRef<any>(null);
  const [slide, setSlide] = useState(0);
  const [edits, setEdits] = useState<Edits>(() => { const { clips: _c, trimStart: _a, trimEnd: _b, speed: _s, ...rest } = (d?.edits || first.edits || {}) as Edits; return rest; });
  const [cropping, setCropping] = useState(false);
  // Paused by a tap on the picture (TikTok: tap to pause, tap again to play).
  const [held, setHeld] = useState(false);
  const [shareTo, setShareTo] = useState<'whatsapp' | 'telegram' | null>(d?.shareTo || null);
  const [panel, setPanel] = useState<'' | 'filters' | 'stickers' | 'sound' | 'timing' | 'settings' | 'place' | 'captions' | 'tune'>('');
  // Words whose menu is open, words having their time set, and where the video is.
  const [wordsMenu, setWordsMenu] = useState<number | null>(null); const [wordsTall, setWordsTall] = useState(40);
  const [words, setWords] = useState<number | null>(null);
  const [at, setAt] = useState(0);
  const [covering, setCovering] = useState(false);
  const coverAt = useRef<number | undefined>(undefined);
  const [dragging, setDragging] = useState(false);
  const [over, setOver] = useState(false);
  // The timeline is open; `full`: the picture fills the screen for a look, from there.
  const [timeline, setTimeline] = useState(false); const [full, setFull] = useState(false);

  const video = media[0] && media[0].type === 'video' ? media[0] : null;
  // A video may be made of several files: they stand on one line of seconds (clipFiles.ts), the first of them `video`.
  const files = video ? media : NONE; const many = files.length > 1; const line = many ? lineSeconds(files) : video?.duration || 0;
  const photos = video ? NONE : media;
  const isPhoto = !video && photos.length > 0;
  const trimFrom = video && clips.length ? Math.min(...clips.map((c) => c.a)) : 0;
  const trimTo = video ? (clips.length ? Math.max(...clips.map((c) => c.b)) : line) : 0;
  const length = video ? (clips.length ? totalSeconds(clips) : video.duration) : slideLength(photos.length);
  /** The edits as they're kept and sent. */
  const editsOut: Edits = video && clips.length ? { ...edits, ...(many ? { clips } : packed(clips, video.duration)) } : edits;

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
      setClips([{ a: 0, b: seconds }]); setMedia([{ uri: v.uri, type: 'video', width: v.width || 0, height: v.height || 0, duration: seconds }]);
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
    if (music.playing) music.hush();
    if (media.length) return;
    // With the camera in the app, making a wave starts there; otherwise the library opens.
    if (Platform.OS !== 'web') pick();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const own = useVideoPlayer(video ? video.uri : null, (p) => { p.loop = true; p.audioMixingMode = 'mixWithOthers'; });
  const { player, on: onNow, each } = useJoined(own, files);
  const sound = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  // The trdd plays to its end and again (photos turn over on top of it), like TikTok.
  useEffect(() => { try { sound.loop = !video; } catch { /* gone */ } }, [sound, video?.uri]); // eslint-disable-line react-hooks/exhaustive-deps
  // Photos: the sound from the chosen start. (A video's clips and its sound are played together, below.)
  useEffect(() => {
    if (!media.length || video) return;
    try { if (track?.audioUrl) { sound.volume = soundVol; sound.seekTo(start); sound.play(); } } catch { /* not ready */ }
  }, [media[0]?.uri, track?.id, start]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { sound.volume = soundVol; } catch { /* gone */ } }, [soundVol]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { try { player.pause(); sound.pause(); } catch { /* gone */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Sound and video play only while editing: Next (the post screen), cropping or a tap pauses them, and
  // coming back carries on from where they were.
  const awake = useAwake();
  const playingNow = awake && step === 'edit' && !held && !cropping && !posting && !covering;
  useEffect(() => {
    if (video) return;
    try { if (playingNow) { if (track?.audioUrl) sound.play(); } else sound.pause(); } catch { /* not ready */ }
  }, [playingNow]); // eslint-disable-line react-hooks/exhaustive-deps
  // The editor follows the video closely only while something on it has its own time.
  const following = Boolean(video) && step === 'edit' && (panel === 'timing' || panel === 'captions' || spoken.length > 0 || Boolean(edits.voice) || overlays.some((o) => Number(o.to) > 0));
  const follow = useRef(following); follow.current = following; const [seeking, setSeeking] = useState(false);
  const cuts = useCuts(player, clips, { off: !video || !clips.length, on: playingNow && !seeking, volume: videoVol, muted: videoVol <= 0.01, sound: track?.audioUrl ? sound : undefined, soundStart: start,
    onTime: (n) => { if (follow.current) setAt((v) => (Math.abs(v - n) > 0.04 ? n : v)); } });
  // (As they are now: a file put in or taken out changes what plays.)
  const cutsNow = useRef(cuts); cutsNow.current = cuts;
  // Another sound, or another part of it: from the start again.
  useEffect(() => { if (video && clips.length) cuts.seek(0); }, [video?.uri, track?.id, start]); // eslint-disable-line react-hooks/exhaustive-deps
  const span = length;
  // Every change on the timeline can be taken back.
  type Look = { media: Media[]; clips: Clip[]; overlays: Overlay[]; videoVol: number; filter?: string; back?: string; tune?: typeof edits.tune; voice?: typeof edits.voice };
  const [steps, setSteps] = useState(() => noSteps<Look>()); const [note, setNote] = useState('');
  const look = (): Look => ({ media, clips, overlays, videoVol, filter: edits.filter, back: edits.back, tune: edits.tune, voice: edits.voice });
  // Words, a filter or a voice from outside the timeline: its steps begin again from there, or going back would wipe them.
  const left = useRef<Look | null>(null);
  const openTimeline = () => { const was = left.current; const now = look(); if (was && (Object.keys(now) as (keyof Look)[]).some((k) => was[k] !== now[k])) setSteps(noSteps<Look>()); setTimeline(true); };
  const record = (what: string) => { setSteps((x) => stepped(x, look(), what)); setNote(''); };
  const walk = (to: ReturnType<typeof stepBack<Look>>, word: 'undidWhat' | 'redidWhat') => {
    if (!to) return; const n = to.now;
    setSteps(to.steps); setMedia(n.media); setClips(n.clips); setOverlays(n.overlays); setVideoVol(n.videoVol); setEdits((e) => ({ ...e, filter: n.filter, back: n.back, tune: n.tune, voice: n.voice })); setNote(t(word, { what: to.said }));
    setTimeout(() => cutsNow.current.seek(Math.min(cutsNow.current.now(), Math.max(0, totalSeconds(n.clips) - 0.05))), 30);
  };
  useEffect(() => { if (!note) return; const id = setTimeout(() => setNote(''), 1800); return () => clearTimeout(id); }, [note, steps]);
  const cutTo = (next: Clip[], what: string) => {
    if (tooLong(clips, next, MAX_WAVE_SECONDS)) { Alert.alert(t('waveFull')); return false; }
    record(what); setClips(next); const long = totalSeconds(next);
    // Words and the voice stay inside what's left.
    setOverlays((l) => l.map((o) => (Number(o.to) > long ? ((o.from || 0) < long - 0.5 ? { ...o, to: long } : { ...o, from: undefined, to: undefined }) : o)));
    setEdits((e) => ({ ...e, voice: voiceWithin(e.voice, long) })); return true;
  };
  // Another video or photo, from the gallery: put in where the line stood, or in the place of a clip.
  const latest = useRef({ media, clips }); latest.current = { media, clips };
  const more = (where: { at: number } | { instead: number }) => {
    const got = (list: Media[]) => {
      const now = latest.current; const next = withMore(now.media, now.clips, list, MAX_WAVE_SECONDS, where);
      if (!next) { Alert.alert(t('waveFull')); return; }
      cutTo(next.clips, t('instead' in where ? 'replaceWord' : 'addClip')); setMedia(next.files);
      setTimeout(() => cutsNow.current.seek(startOf(next.clips, next.first)), 60);
    };
    if (!('instead' in where) && MAX_WAVE_SECONDS - totalSeconds(clips) < 0.3) { Alert.alert(t('waveFull')); return; }
    if (cameraReady) { askMore(got); router.push({ pathname: '/wave-more' as any, params: { more: 'instead' in where ? 'replace' : 'add' } }); return; }
    ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos', 'images'], allowsMultipleSelection: !('instead' in where), selectionLimit: 'instead' in where ? 1 : 8, orderedSelection: true, quality: 1 } as any).then(async (r) => {
      if (r.canceled || !r.assets?.length) return;
      got(await Promise.all(r.assets.map((a) => (a.type === 'image' || /^image\//.test(a.mimeType || '') ? asJpeg(a) : { uri: a.uri, type: 'video' as const, width: a.width || 0, height: a.height || 0, duration: Platform.OS === 'web' ? a.duration || 0 : (a.duration || 0) / 1000 }))));
    }).catch((e: any) => Alert.alert(e?.message || t('somethingWrong')));
  };
  const setTiming = (from: number, to: number) => setOverlays((l) => l.map((v, j) => (j !== words ? v : from <= 0.05 && to >= span - 0.05 ? { ...v, from: undefined, to: undefined } : { ...v, from, to })));
  const photoPager = useRef<any>(null);
  // On the beat: they turn by themselves here too.
  useEffect(() => { if (!edits.pace || photos.length < 2 || !playingNow) return; const id = setInterval(() => setSlide((i) => { const n = (i + 1) % photos.length; photoPager.current?.scrollTo({ x: n * screen.width, animated: false }); return n; }), edits.pace * 1000); return () => clearInterval(id); }, [edits.pace, photos.length, playingNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const goPhoto = (i: number) => { setSlide(i); photoPager.current?.scrollTo({ x: i * screen.width, animated: true }); };
  // A still from the part that plays, for its cover (grids and while loading): out of whichever file is first.
  const firstStill = stillAt(clips[0]?.a || 0, clips[0]?.b || trimTo); const firstFile = fileAt(files, clips[0]?.a || 0); const opening = files[firstFile.i];
  const coverFile = opening?.type === 'video' ? opening : null; const coverPart = coverFile ? (many ? partOf(files, clips, firstFile.i) : { from: trimFrom, to: trimTo }) : null;
  useEffect(() => {
    if (!video || Platform.OS === 'web') return;
    let on = true;
    if (many) { const off = lineFrames(files, each, [firstStill], (_i, p) => { if (on && p) setThumb(p); }, 900); return () => { on = false; off(); }; }
    (player as any).generateThumbnailsAsync?.([stillAt(clips[0]?.a || 0, clips[0]?.b || trimTo)]).then((list: any[]) => { if (on) setThumb(list?.[0] || null); }).catch(() => {});
    return () => { on = false; };
  }, [video?.uri, clips[0]?.a, many]); // eslint-disable-line react-hooks/exhaustive-deps


  const draftNow = () => ({
    id: draftId, media, trackId: track?.id || null, soundStart: start, soundVolume: soundVol, videoVolume: videoVol,
    alt, stitch, title, caption, location, visibility, allowComments: comments, allowDownload: downloads, allowReuse: reuse, ai, overlays, words: spoken, cover, edits: editsOut, replyTo, poll, people: tagged, partners, savedAt: '',
    publishAt: publishAt?.toISOString() || null, asArtist, shareTo,
  });
  const [leaving, setLeaving] = useState(false);
  // Written down as it changes; gone once it's posted, kept as a draft or thrown away (leaving the page).
  const now = useRef(draftNow); now.current = draftNow;
  useEffect(() => { if (!media.length) return; const id = setTimeout(() => noteUnsaved(now.current()), 1200); return () => clearTimeout(id); }, [media, track?.id, start, title, caption, location, visibility, overlays, cover, edits, clips, poll, tagged, partners, publishAt, asArtist, shareTo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { setTimeout(() => noteUnsaved(null), 50); }, []);
  const keepDraft = async () => {
    try { player.pause(); sound.pause(); } catch { /* gone */ }
    try { await saveDraft(draftNow(), undefined, false); } catch (e: any) { Alert.alert(t(e?.message === 'draftsFull' ? 'draftsFull' : 'somethingWrong')); return; }
    // The gallery under it goes too.
    if (params.from === 'gallery' && router.canGoBack()) router.dismiss(2); else router.back();
  };
  const leave = () => {
    if (!media.length) { router.back(); return; }
    // From the gallery it slides back to it, with nothing asked: what was done here waits for the same ones.
    if (params.from === 'gallery') { try { player.pause(); sound.pause(); } catch { /* gone */ } leaveAs(finding ? null : draftNow()); router.back(); return; }
    setLeaving(true);
  };

  // The cover: one picked, or a still from the video (photos use their first one).
  const makePoster = async (): Promise<{ uri?: string; blob?: Blob | null; type: string } | null> => {
    try {
      if (cover) return { uri: cover, type: 'image/jpeg' };
      if (isPhoto) return null;
      if (opening?.type === 'photo') return { uri: opening.uri, type: 'image/jpeg' };
      if (Platform.OS === 'web') {
        const el = document.createElement('video');
        el.src = opening!.uri; el.muted = true; el.playsInline = true; el.crossOrigin = 'anonymous';
        await new Promise<void>((done, fail) => { el.onloadeddata = () => done(); el.onerror = () => fail(new Error('x')); });
        el.currentTime = many ? fileAt(files, firstStill).at : stillAt(clips[0]?.a || 0, clips[0]?.b || el.duration || 1);
        await new Promise<void>((done) => { el.onseeked = () => done(); });
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 720 / Math.max(el.videoWidth, 1));
        canvas.width = Math.round(el.videoWidth * scale); canvas.height = Math.round(el.videoHeight * scale);
        canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((done) => canvas.toBlob((b) => done(b), 'image/jpeg', 0.8));
        return blob ? { blob, type: 'image/jpeg' } : null;
      }
      if (!thumb || !thumbRef.current) return null;
      const { captureRef } = require('react-native-view-shot');
      const file = await captureRef(thumbRef, { format: 'jpg', quality: 0.8, result: 'tmpfile' });
      return { uri: /^file:/.test(file) ? file : 'file://' + file, type: 'image/jpeg' };
    } catch { return null; }
  };

  // Checked by itself once the details are open, and again when the words change: its files, length and
  // sharpness, then whether the picture and the words follow the rules.
  const [checked, setChecked] = useState<{ busy: boolean; found: Finding[] }>({ busy: false, found: [] });
  const runCheck = async () => {
    setChecked((c) => ({ ...c, busy: true }));
    const found = await checkFiles(media, length).catch(() => [] as Finding[]);
    const words = [title, caption, ...overlays.map((o) => o.text), poll?.question, ...(poll?.options || [])].filter(Boolean).join(' ');
    const picture = isPhoto ? media[0]?.uri : (await makePoster())?.uri || null;
    const rules = found.some((f) => f.stops) ? { state: 'later' as const } : await checkRules(picture || null, words, account.token);
    if (rules.state === 'against') found.push({ key: 'against', stops: false, hits: rules.hits });
    setChecked({ busy: false, found });
  };
  useEffect(() => { if (step !== 'details' || !media.length) return; const id = setTimeout(runCheck, 1500); return () => clearTimeout(id); }, [(step === 'details'), caption, title, media, length, overlays, poll, cover, thumb]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Your story": what's on the screen (its sound, words, filter and part) goes on your story for a day.
  const toStory = async () => {
    if (!media.length || posting) return;
    // For the same people as the wave would be.
    const audience = storyAudience(visibility);
    if (!audience) { Alert.alert(t('storyOnlyMe'), t('storyOnlyMeHint')); return; }
    const lost = [edits.voice ? t('voiceOver') : '', edits.tune ? t('tuneWord') : '', video && clips.some((c) => c.speed || c.curve) ? t('speedWord') : '', video && (clips.length > 1 || many || edits.back || clips.some((c) => c.crop || c.turn || c.mask || c.opacity !== undefined || c.volume !== undefined || c.in || c.out || c.combo)) ? t('cutsWord') : '', photos.length > 10 ? t('photosPastTen') : ''].filter(Boolean);
    if (lost.length && !(await new Promise<boolean>((ok) => Alert.alert(t('storyWithout', { what: lost.join('، ') }), undefined, [{ text: t('cancel'), style: 'cancel', onPress: () => ok(false) }, { text: t('postStoryAnyway'), onPress: () => ok(true) }])))) return;
    setPosting(t('postingWave'));
    try {
      try { player.pause(); sound.pause(); } catch { /* gone */ }
      const poster = video ? await makePoster() : null; const page = Boolean(asArtist && artist); const l = account.listener;
      const up = many ? goingUp(files, clips, []) : null; const has = Boolean(up?.clips.some((c) => fileAt(up.files, c.a).i === 0)); const only = up ? (has ? up.files[0] : opening) : video;
      const part = up && has ? partOf(up.files, up.clips, 0) : { from: trimFrom, to: trimTo };
      const list = (video ? [only!] : photos.slice(0, 10)).map((m, i) => {
        const ext = m.type === 'photo' ? 'jpg' : /\.mov$/i.test(m.uri) ? 'mov' : 'mp4'; const long = m.type === 'video' && (part.to - part.from > 60 || part.from > 0 || part.to < m.duration - 0.05);
        const trim = long ? { from: part.from, to: Math.min(part.to, part.from + 60) } : undefined;
        return {
          main: { uri: m.uri, type: m.type === 'photo' ? 'image/jpeg' : ext === 'mov' ? 'video/quicktime' : 'video/mp4' }, ext, poster: poster?.uri ? { uri: poster.uri, type: 'image/jpeg' } : null,
          kind: m.type, duration: trim ? trim.to - trim.from : m.duration, trackId: track?.id || null, soundStart: track ? start : 0, caption: '', asArtist: page,
          // The words and the poll belong to the first photo, as on the wave.
          overlays: i ? [] : overlays.filter((o) => o.text.trim()), stickers: i || !poll ? [] : [{ type: 'poll' as const, question: poll.question, options: poll.options, x: poll.x, y: poll.y, scale: 1, rotate: 0 } as any],
          audience, videoMuted: m.type === 'video' && videoVol <= 0.01, allowReplies: true, filter: edits.filter || '',
          layout: { ...firstLayout(m.width && m.height ? m.width / m.height : screen.width / screen.height, screen.width, screen.height), ...(trim ? { trim } : {}) },
        };
      });
      // (The draft's files go with it: the story takes its own first.)
      postStories(await ownFiles(list), account.token, l ? (page ? { id: l.id, artistId: Number(artist!.id), name: artist!.name, username: (artist as any).username || l.username || '', avatar: artist!.avatar || '', verified: true } : { id: l.id, name: l.name, username: l.username || '', avatar: l.avatar || '', verified: (l as any).verified || false }) : undefined);
      if (d) removeDraft(d.id).catch(() => {});
      noteUnsaved(null);
      if (router.canDismiss()) router.dismissAll();
      setTimeout(() => { router.navigate('/waves' as any); toast(t('onItsWayStory')); }, 300);
    } catch (problem: any) { setPosting(''); Alert.alert(problem?.message || t('somethingWrong')); }
  };

  // Post: the cover is made here, then everything goes up in the background while you're back on
  // the feed (a card there shows how far it has got), like TikTok.
  const postingNow = useRef(false);
  const post = async () => {
    if (!media.length || posting || postingNow.current) return;
    // One at a time, like TikTok: the one going up finishes first.
    if (uploading()) { Alert.alert(t('stillPosting')); return; }
    // Its files and length as they are now, not as they were when last looked at.
    postingNow.current = true;
    const stop = (await checkFiles(media, length).catch(() => [] as Finding[])).find((f) => f.stops);
    postingNow.current = false;
    if (stop) { Alert.alert(t('checkCantPost'), t(('found_' + stop.key) as any)); return; }
    if (checked.found.some((f) => f.key === 'against') && !(await new Promise<boolean>((ok) => Alert.alert(t('found_against'), t('againstHint'), [{ text: t('editWord'), style: 'cancel', onPress: () => ok(false) }, { text: t('postAnyway'), onPress: () => ok(true) }])))) return;
    try {
      setPosting(t('postingWave'));
      try { player.pause(); sound.pause(); } catch { /* gone */ }
      // Of several files, the ones in use; with one left it goes up like any other.
      const out = many ? goingUp(files, clips, spoken) : null; const main = out ? out.files[0] : media[0]; const joined = out && out.files.length > 1 ? out : null;
      const lines = out ? out.lines : spoken; const shapeUp = out ? out.canvas : main;
      const ext = main.type === 'photo' ? 'jpg' : /\.mov$/i.test(main.uri) ? 'mov' : /\.webm$/i.test(main.uri) ? 'webm' : 'mp4';
      const type = main.type === 'photo' ? 'image/jpeg' : ext === 'mov' ? 'video/quicktime' : ext === 'webm' ? 'video/webm' : 'video/mp4';
      const extra = isPhoto ? photos.slice(1) : [];
      const poster = await makePoster();
      const list = asArtist && artist ? `artist:${artist.id}` : `person:${account.listener?.id}`;
      startUpload({
        draft: draftNow() as any, cover: poster?.uri || (isPhoto ? photos[0].uri : thumb || ''), token: account.token, list, ext, shareTo,
        shareText: (title || caption || '').slice(0, 120),
        ...(joined ? { joins: joined.files.slice(1).map((m) => ({ uri: m.uri, type: m.type === 'photo' ? 'image/jpeg' : /\.mov$/i.test(m.uri) ? 'video/quicktime' : 'video/mp4', ext: m.type === 'photo' ? 'jpg' : /\.mov$/i.test(m.uri) ? 'mov' : 'mp4', seconds: secondsOf(m) })) } : {}),
        main: { uri: main.uri, type }, extra: extra.map((m) => ({ uri: m.uri, type: 'image/jpeg' })), poster,
        body: {
          ...(stitch && video ? { stitch } : {}), alt: alt.trim(), title: title.trim(), caption: caption.trim(), location: location.trim(), trackId: track?.id || null, soundStart: start,
          soundVolume: track ? soundVol : 0, videoVolume: videoVol, duration: length, width: main.width, height: main.height, ...(joined ? { mainSeconds: secondsOf(main), canvas: [shapeUp.width, shapeUp.height] } : {}),
          allowComments: comments, allowDownload: downloads, allowReuse: reuse, ai, asArtist, visibility, overlays: overlays.map(({ k: _k, ...o }) => o), ...(video && lines.length ? { words: lines } : {}), edits: joined ? { ...edits, clips: joined.clips } : out ? { ...edits, ...packed(out.clips, main.duration) } : editsOut, replyTo: replyTo?.id, poll, people: tagged.map((p) => p.id), partners: visibility === 'everyone' ? partners.map((p) => p.id) : [],
          ...(publishAt && publishAt.getTime() > Date.now() + 5 * 60e3 ? { publishAt: publishAt.toISOString() } : {}),
        },
      });
      if (location.trim()) AsyncStorage.setItem(LOCATIONS, JSON.stringify([location.trim(), ...recentPlaces.filter((x) => x !== location.trim())].slice(0, 8))).catch(() => {});
      noteUnsaved(null);
      // Close the camera and the editor; back on the Waves feed.
      if (router.canDismiss()) router.dismissAll();
      // The feed itself, wherever Waves was left (its Inbox, your profile): the small picture and the wave show there.
      goWaves('feed');
      setTimeout(() => router.navigate('/waves' as any), 60);
    } catch (problem: any) {
      setPosting('');
      Alert.alert(problem?.message || t('somethingWrong'));
    }
  };

  // The picture stands on a card with round corners; the buttons are on the black under it. On the timeline the same card
  // goes small at the top, and back.
  const cardTop = insets.top; const cardH = screen.height - cardTop - Math.max(insets.bottom, 8) - 60;
  // What's said is heard in the files in use.
  const starts = startsOf(files); const inUse = files.flatMap((m, i) => (m.type === 'video' && (!many || clips.some((c) => fileAt(files, c.a).i === i)) ? [{ uri: m.uri, from: starts[i], seconds: secondsOf(m) }] : [])); const toHear = inUse.length ? inUse : [{ uri: video?.uri || '', from: 0, seconds: line }];
  const captioning = panel === 'captions' && Boolean(video); const capTop = Math.round(screen.height * 0.485);
  const stage = captioning ? { top: insets.top + 2, height: capTop - 43 - insets.top } : timelineStage(screen.height, insets); const shrink = Math.min(stage.height / cardH, 0.8);
  const smaller = useSharedValue(0); useEffect(() => { smaller.value = withTiming(captioning || (timeline && !full) ? 1 : 0, { duration: 260, easing: Easing.out(Easing.cubic) }); }, [timeline, full, captioning]); // eslint-disable-line react-hooks/exhaustive-deps
  const down = stage.top + stage.height / 2 - (cardTop + cardH / 2);
  const small = useAnimatedStyle(() => { const k = 1 - (1 - shrink) * smaller.value; return { borderRadius: 20 / k, transform: [{ translateY: down * smaller.value }, { scale: k }] as any }; }, [down, shrink]);
  const closeTimeline = () => { left.current = look(); setTimeline(false); setFull(false); setPanel(''); setHeld(false); };

  if (!media.length) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        {(
          <Press onPress={pick} style={{ paddingHorizontal: 22, height: 46, borderRadius: 23, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" style={{ color: colors.overText }}>{t('pickVideo')}</T>
          </Press>
        )}
        <View style={{ position: 'absolute', top: insets.top + 6, left: 12 }}><GlassIcon icon="close" onPress={() => router.back()} label={t('cancel')} /></View>
      </View>
    );
  }

  const shape = many ? canvasOf(files) : media[0]; const stillShape = many && opening ? opening : shape;
  const coverUri = cover || (isPhoto ? photos[0].uri : null);
  const visLabel = visibility === 'everyone' ? t('everyoneCanView') : visibility === 'followers' ? t('followersCanView') : visibility === 'friends' ? t('friendsCanView') : t('onlyYouCanView');
  const visIcon = visibility === 'everyone' ? 'earth-outline' : visibility === 'followers' ? 'people-outline' : visibility === 'friends' ? 'star-outline' : 'lock-closed-outline';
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
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
        <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <Press onPress={() => setStep('edit')} hitSlop={10} style={{ width: 44 }}><Icon name="chevron-back" size={28} flip /></Press>
          <View style={{ flex: 1 }} />
          <Press onPress={() => { setHeld(false); setPreviewing(true); setStep('edit'); }} hitSlop={10}><T weight="bold" size={15.5}>{t('previewWord')}</T></Press>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 120 }}>
          {isPhoto ? (
            // Photos, like TikTok: all of them along the top (the first is the cover), + to add more.
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
              {photos.map((p, i) => (
                <Press key={p.uri + i} onPress={() => (i === 0 ? pickCover() : undefined)} style={{ width: 88, height: 88, borderRadius: 10, overflow: 'hidden', backgroundColor: '#111' }}>
                  <Image source={{ uri: i === 0 && cover ? cover : p.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  {i === 0 ? <View style={{ position: 'absolute', top: 4, left: 4, paddingHorizontal: 6, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.55)' }}><T weight="bold" size={11} style={{ color: '#fff' }}>{t('coverWord')}</T></View> : null}
                  {photos.length > 1 ? (
                    <Pressable hitSlop={6} onPress={() => setMedia((m) => m.filter((_, j) => j !== i))} style={{ position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="close" size={13} color="#fff" />
                    </Pressable>
                  ) : null}
                </Press>
              ))}
              {photos.length < MAX_PHOTOS ? (
                <Press onPress={addPhotos} style={{ width: 88, height: 88, borderRadius: 10, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="add" size={30} />
                </Press>
              ) : null}
            </ScrollView>
          ) : null}
          <View style={{ flexDirection: dir, gap: 12 }}>
            <View style={{ flex: 1 }}>
              <TextInput value={title} onChangeText={setTitle} placeholder={t('waveTitle')} placeholderTextColor={colors.faint} maxLength={90}
                style={{ color: colors.text, ...font.bold, fontSize: 16.5, height: 46, paddingVertical: 0, borderBottomWidth: 0.5, borderBottomColor: colors.line, writingDirection: 'auto' } as any} />
              <TextInput ref={captionRef} value={caption} onChangeText={setCaption} placeholder={t('waveDescription')} placeholderTextColor={colors.faint} multiline maxLength={2200}
                style={{ minHeight: writing ? 280 : 118, paddingTop: 12, color: colors.text, ...font.medium, fontSize: 15.5, lineHeight: 22, textAlignVertical: 'top', writingDirection: 'auto' } as any} />
            </View>
            {isPhoto ? null : (
              <View style={{ width: 96, height: 128, borderRadius: 8, overflow: 'hidden', backgroundColor: '#111' }}>
                <Press onPress={() => (coverFile ? setCovering(true) : pickCover())} style={{ flex: 1 }}>
                  {coverUri ? <Image source={{ uri: coverUri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    : thumb ? <Image source={thumb} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    : opening?.type === 'photo' ? <Image source={{ uri: opening.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    : <VideoView allowsVideoFrameAnalysis={false} player={(many && each[firstFile.i]) || own} style={{ width: '100%', height: '100%' }} contentFit="cover" nativeControls={false} />}
                  <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center' }}>
                    <T weight="bold" size={11} style={{ color: '#fff' }}>{t('editCover')}</T>
                  </View>
                </Press>
              </View>
            )}
          </View>
          <CaptionHelp caption={caption} onChange={setCaption} />
          <View style={{ flexDirection: dir, gap: 8, marginTop: 6, marginBottom: 6 }}>
            {[['#', t('hashtags')], ['@', t('mention')]].map(([mark, label]) => (
              <Press key={mark} onPress={() => insert(mark)} accessibilityLabel={label} style={{ width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}><T weight="bold" size={17}>{mark}</T></Press>
            ))}
            <View style={{ flex: 1 }} />
            <Press onPress={() => { setWriting((x) => !x); captionRef.current?.focus(); }} accessibilityLabel={t('moreRoom')} style={{ width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}><Icon name={writing ? 'contract-outline' : 'expand-outline'} size={17} /></Press>
          </View>
          <View style={{ height: 0.5, backgroundColor: colors.faint, opacity: 0.5, marginVertical: 6 }} />
          {row('person-outline', t('tagPeople'), tagged.length > 1 ? t('taggedMany', { name: tagged[0].name, n: tagged.length - 1 }) : tagged[0]?.name || '', () => setSheet('people'))}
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
          {row('settings-outline', t('waveMoreOptions'), publishAt ? whenLabel(publishAt, lang) : partners.length ? partners[0].name : '', () => setSheet('more'))}
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 12 }}>
            <Icon name="arrow-redo-outline" size={21} />
            <T weight="medium" size={15} style={{ flex: 1 }}>{t('shareTo')}</T>
            {([['whatsapp', 'logo-whatsapp', '#25d366'], ['telegram', 'paper-plane', '#2aa3df']] as const).map(([k, icon, tint]) => (
              <Press key={k} onPress={() => setShareTo((x) => (x === k ? null : k))} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: shareTo === k ? tint : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={icon as any} size={18} color={shareTo === k ? '#fff' : colors.muted} />
              </Press>
            ))}
          </View>

          {checked.found.length ? (
          <Press onPress={runCheck} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 12 }}>
            <Icon name="shield-checkmark-outline" size={21} />
            <View style={{ flex: 1, gap: 2 }}>
              <T weight="medium" size={15} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('checksWord')}</T>
              <T muted size={12.5} style={{ textAlign: rtl ? 'right' : 'left' }}>{checked.busy ? t('checkingWord') : checked.found.length ? checked.found.map((f) => t(('found_' + f.key) as any)).join(' · ') : t('checkAllGood')}</T>
              {!track && !isPhoto ? <T muted size={12.5} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('soundCheckedAfter')}</T> : null}
            </View>
            {checked.busy ? <ActivityIndicator size="small" color={colors.muted} /> : <Icon name={checked.found.some((f) => f.stops) ? 'alert-circle' : checked.found.length ? 'warning' : 'checkmark-circle'} size={20} color={checked.found.some((f) => f.stops) ? colors.red : checked.found.length ? '#f5a623' : '#22b573'} />}
          </Press>
          ) : null}
          {track ? (
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 14 }}>
              <Icon name="musical-notes-outline" size={21} />
              <T size={14} numberOfLines={1} style={{ flex: 1 }}>{track.id < 0 ? t('originalSoundBy', { name: track.title }) : track.title + ' · ' + catalog.artistOf(track).name}</T>
            </View>
          ) : null}
        </ScrollView>
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 10, flexDirection: dir, gap: 8 }}>
          <Press onPress={keepDraft} disabled={Boolean(posting)} style={{ flex: 1, height: 50, borderRadius: 25, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
            <Icon name="file-tray-outline" size={19} />
            <T weight="bold" size={16}>{t('drafts')}</T>
          </Press>
          <Press onPress={post} disabled={Boolean(posting)} style={{ flex: 1, height: 50, borderRadius: 25, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
            {posting ? <ActivityIndicator color={colors.brandText} /> : <Icon name="arrow-up-circle" size={20} color={colors.brandText} />}
            <T weight="bold" size={16} numberOfLines={1} style={{ color: colors.brandText }}>{posting || (publishAt ? t('scheduleWord') : t('post'))}</T>
          </Press>
        </View>
        {/* Off screen: the still used for the wave's cover. */}
        {thumb ? <View ref={thumbRef} collapsable={false} style={{ position: 'absolute', left: -2000, width: 360, height: Math.round(360 * (stillShape.height / Math.max(stillShape.width, 1))) }}><Image source={thumb} style={{ width: '100%', height: '100%' }} /></View> : null}

        {video && coverFile && coverPart ? <CoverPicker key={coverFile.uri} open={covering} uri={coverFile.uri} player={many ? each[firstFile.i] : player} from={coverPart.from} to={coverPart.to} start={coverAt.current} ratio={stillShape.height / Math.max(stillShape.width, 1) || 16 / 9} onClose={() => setCovering(false)} onGallery={pickCover} onDone={(uri, at) => { coverAt.current = at; setCover(uri); }} /> : null}
        <Sheet open={sheet === 'location'} onClose={() => setSheet('')} title={t('location')}>
          <LocationPicker value={location} recent={recentPlaces} onPick={(v) => { setLocation(v); setSheet(''); }} />
        </Sheet>
        <Sheet open={sheet === 'people'} onClose={() => setSheet('')} title={t('tagPeople')}>
          <TagPeople value={tagged} onChange={setTagged} onDone={() => setSheet('')} />
        </Sheet>
        <Sheet open={sheet === 'partners'} onClose={() => setSheet('')} title={t('shareWithPartner')}>
          <T muted size={13} style={{ paddingBottom: 10 }}>{t('partnerHint')}</T>
          <TagPeople value={partners} onChange={setPartners} onDone={() => setSheet('')} most={3} />
        </Sheet>
        <Sheet open={sheet === 'when'} onClose={() => setSheet('')} title={t('postLater')}>
          <WhenPicker value={publishAt} onPick={(at) => { setPublishAt(at); setSheet(''); }} />
        </Sheet>
        <Sheet open={sheet === 'visibility'} onClose={() => setSheet('')} title={t('whoCanWatch')}>
          <VisibilityChoices value={visibility} onPick={(v) => { setVisibility(v); setSheet(''); }} />
        </Sheet>
        <Sheet open={sheet === 'more'} onClose={() => setSheet('')} title={t('waveMoreOptions')}>
          {row('people-outline', t('shareWithPartner'), visibility !== 'everyone' ? t('onlyForEveryone') : partners.length > 1 ? t('taggedMany', { name: partners[0].name, n: partners.length - 1 }) : partners[0]?.name || '', () => (visibility === 'everyone' ? setSheet('partners') : toast(t('onlyForEveryone'))))}
          {row('time-outline', t('postLater'), publishAt ? whenLabel(publishAt, lang) : '', () => setSheet('when'))}
          {[[t('allowComments'), comments, setComments], [t('allowReuseContent'), reuse, setReuse], [t('waveDownloads'), downloads, setDownloads], [t('aiGenerated'), ai, setAi]].map(([label, on, set]: any) => (
            <View key={label} style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 }}>
              <T weight="medium" size={15} style={{ flex: 1 }}>{label}</T>
              <Switch value={on} onValueChange={set} />
            </View>
          ))}
          <T muted size={12} style={{ marginBottom: 8 }}>{t('aiGeneratedHint')}</T>
          <AltField value={alt} onChange={setAlt} />
          {artist ? (
            <View style={{ gap: 8, paddingVertical: 8 }}>
              <T muted weight="bold" size={13}>{t('postAs')}</T>
              <View style={{ flexDirection: dir, gap: 8 }}>
                {[false, true].map((a) => (
                  <Press key={String(a)} onPress={() => setAsArtist(a)} style={{ paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, borderColor: asArtist === a ? colors.text : colors.faint, backgroundColor: asArtist === a ? colors.solid : 'transparent', justifyContent: 'center' }}>
                    <T weight="bold" size={13} style={{ color: asArtist === a ? colors.solidText : colors.text }}>{a ? artist.name : account.listener?.name}</T>
                  </Press>
                ))}
              </View>
            </View>
          ) : null}
        </Sheet>
      </KeyboardAvoidingView>
    );
  }

  const tool = (icon: EditIconName | null, label: string, onPress: () => void, on = false, node?: React.ReactNode) => (
    <Press key={label} onPress={onPress} hitSlop={6} accessibilityLabel={label} style={{ width: 52, height: 51, alignItems: 'center', justifyContent: 'center' }}>
      {node ? <View style={SHADE}>{node}</View> : (icon ? <EditIcon name={icon} color={on ? colors.brandOver : '#fff'} /> : null)}
    </Press>
  );
  const togglePanel = (p: typeof panel) => setPanel((x) => (x === p ? '' : p));
  const put = (o: Overlay) => { if (timeline) record(t(o.style === 'emoji' ? 'stickers' : 'text')); setOverlays((l) => [...l, named(o)].slice(0, 10)); setPanel(''); };
  const write = (text = '') => { setWordsMenu(null); setPanel(''); setEditing({ index: -1, o: { ...NEW_WORDS, text } }); };
  /** Written again: they go up from where they are. */
  const rewrite = (i: number) => { const o = overlays[i]; setWordsMenu(null); setEditing({ index: i, o: toWrite(o), from: timeline ? null : { x: o.x * screen.width, y: cardTop + o.y * cardH, scale: o.size / (o.base || o.size), rotate: o.rotate || 0 } }); };
  const shareOut = () => { const uri = isPhoto ? photos[Math.min(slide, photos.length - 1)].uri : video?.uri; if (uri) Share.share(Platform.OS === 'ios' ? { url: uri } : { message: uri }).catch(() => {}); };
  const clockNow = () => { const n = new Date(); return n.getHours() + ':' + String(n.getMinutes()).padStart(2, '0'); };
  const sheeted = picker || panel === 'stickers' || panel === 'settings' || panel === 'place' || polling || captioning;
  const bare = dragging || previewing || timeline || Boolean(editing) || sheeted || panel === 'sound';
  const fit = fitFor(shape.width, shape.height, screen.width, cardH);
  const still = isPhoto ? photos[Math.min(slide, photos.length - 1)].uri : cover || (thumb?.uri ?? null);
  const filterRow = (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>
              {FILTERS.map((f) => (
                <Press key={f.key || 'none'} onPress={() => { if (timeline) record(t('filters')); setEdits((e) => ({ ...e, filter: f.key || undefined })); }} style={{ alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 58, height: 76, borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: (edits.filter || '') === f.key ? colors.brandOver : 'transparent' }}>
                    {still ? <Image source={{ uri: still }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <View style={{ flex: 1, backgroundColor: '#333' }} />}
                    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: f.tint, ...(f.mode ? { mixBlendMode: f.mode } : {}) } as any} />
                  </View>
                  <T size={11} weight="bold" style={{ color: '#fff' }}>{t(f.word)}</T>
                </Press>
              ))}
            </ScrollView>
  );
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Animated.View style={[{ position: 'absolute', top: cardTop, left: 0, width: screen.width, height: cardH, borderRadius: 20, overflow: 'hidden', backgroundColor: '#0c0c0d' }, small]}>
      {video
        ? <ClipFrame clip={clips[cuts.index]} within={cuts.within} width={screen.width} height={cardH} shape={shape} fill={fit === 'cover'} back={edits.back}>{files.map((m, i) => (
            // All of them there, the one that's on seen: going from one to the next shows nothing in between.
            <View key={i ? m.uri : 'first'} pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: i === onNow ? 1 : 0 }}>
              {m.type === 'photo' ? <Image source={{ uri: m.uri }} style={{ width: '100%', height: '100%' }} contentFit="contain" /> : <VideoView allowsVideoFrameAnalysis={false} player={each[i]} style={{ width: '100%', height: '100%' }} contentFit={many ? 'contain' : 'fill'} nativeControls={false} />}
            </View>
          ))}</ClipFrame>
        : photos.length > 1 ? (
          // Several photos: swipe through them, like TikTok's editor.
          <ScrollView ref={photoPager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ position: 'absolute', top: 0, left: 0, width: screen.width, height: cardH }}
            onMomentumScrollEnd={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / screen.width))}>
            {photos.map((p, i) => <Pressable key={p.uri + i} onPress={() => (panel ? setPanel('') : setHeld((h) => !h))}><View style={{ width: screen.width, height: cardH, overflow: 'hidden' }}><MovingPhoto motion={edits.motion} on={playingNow && i === slide} show={i === slide} seconds={edits.pace || 6}><Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%' }} contentFit={fitFor(p.width, p.height, screen.width, cardH)} /></MovingPhoto></View></Pressable>)}
          </ScrollView>
        ) : <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}><MovingPhoto key={edits.motion || ''} motion={edits.motion} on={playingNow} seconds={6}><Image source={{ uri: photos[0].uri }} transition={250} style={{ width: '100%', height: '100%' }} contentFit={fit} /></MovingPhoto></View>}
      {video ? <TuneLayers tune={edits.tune} area={pictureArea(screen.width, cardH, shape, fit === 'cover')} /> : null}
      <FilterSwipe filter={edits.filter} width={screen.width} off={photos.length > 1 || Boolean(panel) || previewing || timeline} onTap={() => setHeld((h) => !h)} onPick={(k) => setEdits((e) => ({ ...e, filter: k || undefined }))} />
      {edits.voice ? <WaveVoice key={edits.voice.uri} voice={edits.voice} on={playingNow} at={video ? at : undefined} /> : null}
      {panel ? <Pressable onPress={() => setPanel('')} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        : previewing ? <Pressable onPress={() => setHeld((h) => !h)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
      {held && !timeline ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={72} color="rgba(255,255,255,0.8)" /></View> : null}
      {/* Words and emoji: drag, pinch and turn them; a tap changes the words, the bin takes them off. */}
      {overlays.map((o, i) => (following && !dragging && !showsAt(o, at) && editing?.index !== i ? null : (
        <WordSpot key={o.k || i} o={o} w={screen.width} h={cardH} top={cardTop} off={Boolean(panel) || previewing || timeline || sheeted} hidden={editing?.index === i && (!editing.from || editing.ready)} from={wrote && wrote.k === o.k ? wrote : null}
          onDrag={(on) => { setDragging(on); if (on) setWordsMenu(null); }}
          onOver={(on) => { setOver(on); if (on && Platform.OS === 'ios') require('expo-haptics').selectionAsync().catch(() => {}); }}
          onMove={(p) => setOverlays((l) => l.map((v) => (v.k === o.k ? { ...v, ...p } : v)))}
          onTap={() => { if (video) setWordsMenu(i); else if (o.style !== 'emoji') rewrite(i); }}
          onDrop={() => setOverlays((l) => l.filter((v) => v.k !== o.k))}>
          {(k, big) => { const max = o.style === 'emoji' ? undefined : roomAt(wordsRoom(screen.width), o, big.size); return <Chosen on={wordsMenu === i} k={k} onTall={setWordsTall}>{o.move && !dragging ? <MovingWords o={big} max={max} /> : <OverlayText o={big} max={max} />}</Chosen>; }}
        </WordSpot>
      )))}
      {poll ? (
        <WordSpot fixed o={{ ...NEW_WORDS, x: poll.x, y: poll.y, size: 100 }} w={screen.width} h={cardH} top={cardTop} off={Boolean(panel) || previewing || timeline || sheeted} onDrag={setDragging} onOver={setOver}
          onMove={(p) => setPoll((v) => (v ? { ...v, x: p.x, y: p.y } : v))} onTap={() => setPolling(true)} onDrop={() => setPoll(null)}>
          {() => <PollCard poll={poll} width={Math.min(260, screen.width * 0.66)} />}
        </WordSpot>
      ) : null}
      {stitch && video && !dragging && !panel ? <View pointerEvents="none" style={{ position: 'absolute', top: 66, left: 14, flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.5)' }}><Icon name="cut" size={14} color="#fff" /><T weight="bold" size={13} numberOfLines={1} style={{ color: '#fff', maxWidth: 220 }}>{t('stitchFrom', { name: stitch.name })}</T></View> : null}
      {replyTo && !dragging ? (
        <>
          <View pointerEvents="none"><ReplyCard reply={{ ...replyTo, waveId: 0 }} top={62} /></View>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={10} style={{ position: 'absolute', top: 54, left: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={13} color="#fff" /></Pressable>
        </>
      ) : null}
      {wordsMenu !== null && overlays[wordsMenu] && !dragging && !timeline && !panel && !editing && !sheeted ? <WordsMenu x={overlays[wordsMenu].x * screen.width} y={overlays[wordsMenu].y * cardH} tall={wordsTall} w={screen.width} h={cardH} onClose={() => setWordsMenu(null)} items={[
        { icon: 'time-outline', label: t('textDuration'), onPress: () => { const i = wordsMenu; setHeld(false); setWords(i); setPanel('timing'); } },
        ...(overlays[wordsMenu].style !== 'emoji' ? [{ icon: 'create-outline', label: t('editWord'), onPress: () => rewrite(wordsMenu) }] : []),
      ]} /> : null}
      {video && (captioning || spoken.length) && !editing && !dragging ? <CaptionLine lines={captioning ? writtenNow : spoken} at={clips.length ? placeAt(clips, at).src : at} bottom={captioning || timeline ? 90 : 74} /> : null}
      {dragging ? <StoryBin over={over} w={screen.width} h={cardH} /> : null}
      </Animated.View>
      {previewing ? <View style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12 }}><GlassIcon icon="chevron-back" flip onPress={() => { setPreviewing(false); setStep('details'); }} label={t('back')} /></View> : null}
      {bare ? null : <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Press onPress={leave} hitSlop={12} accessibilityLabel={t('cancel')} style={{ position: 'absolute', top: cardTop + 13, left: 8, width: 38, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={SHADE}><Icon name="chevron-back" size={29} color="#fff" /></View></Press>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: cardTop + 14, left: 0, right: 0, alignItems: 'center' }}>
        <Press onPress={() => { setWordsMenu(null); setPanel(''); setPicker(true); }} scaleTo={0.95} accessibilityLabel={t('addSound')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 188, paddingHorizontal: 15, height: 42, borderRadius: 21, backgroundColor: 'rgba(28,28,30,0.55)' }}>
          {finding && !track ? <ActivityIndicator size="small" color="#fff" style={{ width: 16, height: 16 }} /> : <Icon name="musical-notes" size={16} color="#fff" />}
          <W size={15} style={{ flexShrink: 1 }}>{track ? track.title : t('addSound')}</W>
          {track ? <><View style={{ width: 1, height: 15, marginLeft: 6, backgroundColor: 'rgba(255,255,255,0.3)' }} /><Pressable onPress={() => setTrack(null)} hitSlop={12} accessibilityLabel={t('removeWord')} style={{ paddingLeft: 5 }}><Icon name="close" size={18} color="#fff" /></Pressable></> : null}
        </Press>
      </View>
      {/* The tools down the side, from the top corner. */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: cardTop + 9.5, right: 0, width: 52 }}>
        {tool('settings', t('settings'), () => { setWordsMenu(null); setPanel('settings'); })}
        {tool('share', t('shareWord'), shareOut)}
        <View style={{ height: 12.5, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 20, height: 1, backgroundColor: 'rgba(255,255,255,0.45)' }} /></View>
        {video ? tool('cut', t('editWord'), () => { setWordsMenu(null); setPanel(''); setHeld(true); openTimeline(); }) : null}
        {tool(null, t('text'), () => write(), false, <W size={24}>Aa</W>)}
        {tool('sticker', t('stickers'), () => { setWordsMenu(null); setPanel('stickers'); })}
        {tool('filters', t('filters'), () => togglePanel('filters'), panel === 'filters' || Boolean(edits.filter))}
        {video ? tool('captions', t('captionsWord'), () => { setWordsMenu(null); setHeld(false); setPanel('captions'); }, spoken.length > 0) : null}
        {isPhoto ? tool(null, t('crop'), () => { setPanel(''); setCropping(true); }, false, <Icon name="crop" size={26} color="#fff" />) : null}
      </View>

      <View style={{ position: 'absolute', left: 12, right: 12, bottom: Math.max(insets.bottom, 8), flexDirection: 'row', gap: 8 }}>
        {/* Straight to your story, as it is here; the draft is in the way out. */}
        <Press onPress={toStory} disabled={Boolean(posting)} scaleTo={0.96} accessibilityLabel={t('yourStory')} style={{ flex: 1, height: 42, borderRadius: 21, backgroundColor: colors.theme ? '#fff' : '#2c2c2e', flexDirection: dir, gap: 7, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 31, height: 31, borderRadius: 16, borderWidth: 2, borderColor: '#25c8d8', alignItems: 'center', justifyContent: 'center' }}><Avatar name={(asArtist && artist ? artist.name : account.listener?.name) || ''} uri={(asArtist && artist ? artist.avatar : account.listener?.avatar) || undefined} size={25} /></View>
          <W size={15.5} color={colors.theme ? '#111' : '#fff'}>{t('yourStory')}</W>
        </Press>
        <Press onPress={() => { setEditing(null); setPanel(''); setStep('details'); }} accessibilityLabel={t('next')} style={{ flex: 1, height: 42, borderRadius: 21, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center' }}>
          <W size={15.5} color={colors.overText}>{t('next')}</W>
        </Press>
      </View>
      {isPhoto && !panel ? (
        <PhotoStrip away={stripOff} onAway={setStripOff} photos={photos.map((p) => p.uri)} current={slide} bottom={insets.bottom + 60} canAdd={photos.length < MAX_PHOTOS} onAdd={addPhotos}
          onGo={goPhoto} onDragging={() => {}}
          onMove={(from, to) => { setMedia((m) => { const a = [...m]; const [x] = a.splice(from, 1); a.splice(to, 0, x); return a; }); setTimeout(() => goPhoto(to), 50); }}
          onDelete={(i) => { setMedia((m) => m.filter((_, j) => j !== i)); const to = Math.max(0, Math.min(slide, photos.length - 2)); setTimeout(() => goPhoto(to), 50); }} />
      ) : null}
      <WaveCrop photos={cropping ? photos.map((p) => ({ uri: p.uri, width: p.width, height: p.height })) : null} start={Math.min(slide, photos.length - 1)} onCancel={() => setCropping(false)}
        onSave={(i, out) => { setMedia((m) => m.map((x, j) => (j === i ? { ...x, uri: out.uri, width: out.width, height: out.height } : x))); setCropping(false); setTimeout(() => goPhoto(i), 50); }} />
      </Animated.View>}
      {/* A tool's own panel, along the foot of the picture. */}
      {!timeline && !previewing && (panel === 'filters' || (panel === 'sound' && track) || (panel === 'timing' && words !== null && overlays[words])) ? (
        <Animated.View entering={FadeIn.duration(160)} style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom, 8) + 60, paddingVertical: 14, gap: 12, borderBottomLeftRadius: 20, borderBottomRightRadius: 20, backgroundColor: 'rgba(0,0,0,0.72)' }}>
          {panel === 'filters' ? filterRow
            : panel === 'sound' && track ? <SoundTrim key={track.id} duration={Number(sound.duration) || 0} length={length} start={start} seed={track.id} onChange={setStart} onDone={() => { setPanel(''); setPicker(true); }} />
            : words !== null ? <TextTiming length={span} from={overlays[words].from || 0} to={Math.min(span, overlays[words].to || span)} at={at} onChange={setTiming}
              onSeek={(s) => { cuts.seek(Math.min(s, span - 0.1)); setAt(s); }}
              onHold={setSeeking} onDone={() => { setPanel(''); setWords(null); }} /> : null}
        </Animated.View>
      ) : null}
      {timeline && video && !captioning ? (full ? <Pressable onPress={() => setFull(false)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}><View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 18, flexDirection: 'row', justifyContent: 'center', gap: 60 }}><Press onPress={() => setHeld((h) => !h)} hitSlop={12}><Icon name={held ? 'play' : 'pause'} size={28} color="#fff" /></Press><Press onPress={() => setFull(false)} hitSlop={12} accessibilityLabel={t('closeWord')}><Icon name="contract-outline" size={26} color="#fff" /></Press></View></Pressable> : (
        <Timeline player={player} files={files} each={each} onMore={more} shape={shape} clips={clips} onClips={cutTo} onLive={setClips} card={{ w: screen.width, h: cardH, k: shrink, fill: fit === 'cover' }} cuts={cuts} playing={playingNow} onPlay={(on) => setHeld(!on)}
          words={overlays} onWords={(l, what) => { record(what); setOverlays(l.slice(0, 10).map((o, i, all) => (!o.k || all.findIndex((x) => x.k === o.k) < i ? named(o) : o))); }} onEditWords={rewrite} sound={track ? track.title : ''} onSound={() => setPicker(true)}
          onText={() => { setHeld(true); write(); }} onStickers={() => setPanel('stickers')} onFilters={() => setPanel('filters')} onTune={() => setPanel('tune')} tuned={Boolean(edits.tune)} onCaptions={() => { setHeld(false); setPanel('captions'); }} captions={spoken.length > 0}
          muted={videoVol <= 0.01} onMute={() => { const on = videoVol <= 0.01; record(t(on ? 'videoSoundOn' : 'videoSoundOff')); setVideoVol(on ? 1 : 0); }}
          back={edits.back} onBack={(c) => { record(t('backgroundWord')); setEdits((e) => ({ ...e, back: c || undefined })); }}
          undo={steps.past.length ? () => walk(stepBack(steps, look()), 'undidWhat') : undefined} redo={steps.next.length ? () => walk(stepOn(steps, look()), 'redidWhat') : undefined}
          onClose={closeTimeline} onNext={() => { closeTimeline(); setEditing(null); setStep('details'); }} onFull={() => setFull(true)} note={note} />
      )) : null}
      {timeline && panel === 'tune' ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <Pressable onPress={() => setPanel('')} style={{ flex: 1 }} />
          <View style={{ paddingBottom: Math.max(insets.bottom, 14), borderTopLeftRadius: 16, borderTopRightRadius: 16, backgroundColor: '#1c1c1e' }}>
            <TunePanel tune={edits.tune} onBegin={() => record(t('tuneWord'))} onTune={(tune) => setEdits((e) => ({ ...e, tune }))} onDone={() => setPanel('')} />
          </View>
        </View>
      ) : null}
      {timeline && panel === 'filters' ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <Pressable onPress={() => setPanel('')} style={{ flex: 1 }} />
          <View style={{ paddingBottom: Math.max(insets.bottom, 14) + 6, borderTopLeftRadius: 16, borderTopRightRadius: 16, backgroundColor: '#1c1c1e' }}>
            <View style={{ height: 52, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={14.5} style={{ color: '#fff' }}>{t(panel)}</T><Press onPress={() => setPanel('')} hitSlop={12} accessibilityLabel={t('done')} style={{ position: 'absolute', right: 16 }}><Icon name="checkmark" size={24} color="#fff" /></Press></View>
            {filterRow}
          </View>
        </View>
      ) : null}
      <Sheet open={polling} onClose={() => setPolling(false)} title={t('pollWord')}>
        <PollMaker start={poll} onDone={(p) => { setPoll(p); setPolling(false); }} onRemove={() => { setPoll(null); setPolling(false); }} />
      </Sheet>
      <MenuSheet open={leaving} onClose={() => setLeaving(false)} title={t('leaveWave')} items={[
        { icon: 'document-outline', label: t('saveDraft'), onPress: keepDraft }, { icon: 'trash-outline', label: t('discard'), danger: true, onPress: () => router.back() },
      ]} />
      <SoundSheet open={picker} onClose={() => setPicker(false)} track={track} playing={playingNow} video={Boolean(video)} videoVol={videoVol} soundVol={soundVol} onVideoVol={setVideoVol} onSoundVol={setSoundVol}
        onTrack={(x) => { if (x && x.id !== track?.id) { setStart(0); setHeld(false); } setTrack(x); }} onCut={() => { if (timeline) closeTimeline(); setPicker(false); setHeld(false); setPanel('sound'); }} />
      <PostSettings open={panel === 'settings'} onClose={() => setPanel('')} visibility={visibility} onVisibility={setVisibility} toggles={[
        { icon: 'chatbubble-outline', label: t('allowComments'), on: comments, set: setComments }, { icon: 'albums-outline', label: t('allowReuseContent'), hint: t('allowReuseHint'), on: reuse, set: setReuse }, { icon: 'download-outline', label: t('waveDownloads'), on: downloads, set: setDownloads },
        { icon: 'color-wand-outline', label: t('aiGenerated'), hint: t('aiGeneratedHint'), on: ai, set: setAi, more: true },
      ]} />
      {captioning ? <CaptionsPanel top={capTop} files={toHear} start={spoken} at={at} total={span} playing={playingNow} onPlay={() => setHeld((h) => !h)} onClose={() => { setPanel(''); setHeld(timeline); }}
        onSeek={(src) => { let s = src; if (clips.length) { let n = 0; for (const c of clips) { if (!c.hold && src >= c.a && src < c.b) { s = n + intoClip(c, src); break; } n += clipSeconds(c); } } cuts.seek(Math.min(s, span - 0.1)); setAt(s); }}
        onLines={setWrittenNow} onDone={(l) => { setSpoken(l); setPanel(''); setHeld(timeline); }} /> : null}
      <StickersSheet open={panel === 'stickers'} onClose={() => setPanel('')} onEmoji={(e) => put({ ...NEW_WORDS, text: e, style: 'emoji', size: 64 })} pills={[
        { key: 'mention', label: t('mentionWord'), icon: 'at', tint: '#4b4d58', onPress: () => write('@') }, { key: 'hashtag', label: t('hashtagWord'), icon: 'pricetag', tint: '#5b5bf0', onPress: () => write('#') },
        { key: 'poll', label: t('pollWord'), icon: 'stats-chart', tint: '#ff7a45', onPress: () => { setPanel(''); setPolling(true); } }, { key: 'place', label: t('placeWord'), icon: 'location', tint: '#12a594', onPress: () => setPanel('place') },
        { key: 'time', label: clockNow(), icon: 'time', tint: '#111', onPress: () => put({ ...NEW_WORDS, text: clockNow(), style: 'box', size: 34, base: 34 }) },
      ]} />
      <PlaceSheet open={panel === 'place'} onClose={() => setPanel('')} onPick={(place) => { put({ ...NEW_WORDS, text: '📍 ' + place, style: 'box', size: 22, base: 22 }); if (!location) setLocation(place); }} />
      {editing ? (
        <WordsTool start={editing.o} from={editing.from} onReady={() => setEditing((e) => (e ? { ...e, ready: true } : e))}
          onDone={(o, spot) => {
            if (timeline && (o.text.trim() || editing.index >= 0)) record(t('text'));
            const was = editing.index < 0 ? null : overlays[editing.index]; const next = { ...written(o, was || null), k: was?.k || named(o).k };
            setWrote(spot && !timeline ? { k: next.k!, x: spot.x, y: spot.y - cardTop } : null);
            setOverlays((l) => (!o.text.trim() ? l.filter((_, j) => j !== editing.index) : editing.index < 0 ? [...l, next].slice(0, 10) : l.map((v, j) => (j === editing.index ? next : v))));
            setEditing(null);
          }} />
      ) : null}
    </View>
  );
}
