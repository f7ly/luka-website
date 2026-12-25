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
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, Switch, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CaptionHelp } from '../components/CaptionHelp';
import { CoverPicker } from '../components/CoverPicker';
import { SoundPicker } from '../components/SoundPicker';
import { SoundTrim } from '../components/SoundTrim';
import { Placed, StoryBin } from '../components/StoryLayers';
import { NEW_WORDS, StoryTextTool } from '../components/StoryMaker';
import { StoryTrim } from '../components/StoryTrim';
import { VoicePanel, WaveVoice } from '../components/VoiceOver';
import { PollCard, PollMaker, type PollDraft } from '../components/WavePoll';
import { TagPeople, type Tagged } from '../components/TagPeople';
import { ReplyCard } from '../components/WaveFeed';
import { MenuSheet, toast } from '../components/WaveSheets';
import { Avatar, Cover, GlassIcon, Icon, Press, T } from '../components/ui';
import { openTrim, playedSeconds, retime, stillAt, voiceWithin } from '../lib/waveEdit';
import { MovingWords, OverlayText, showsAt } from '../components/WaveOverlays';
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
import { cameraReady, noteUnsaved, removeDraft, saveDraft, takeDraft, takeEdits, takeHandOver, type Media, type Overlay } from '../lib/waveDraft';
import { startUpload, uploading } from '../lib/waveUpload';
import { ownFiles, postStories, storyAudience } from '../lib/stories';
import { firstLayout } from '../components/StoryLayers';
import { FilterSwipe } from '../components/FilterSwipe';
import { goWaves } from '../lib/wavesNav';
import { WhenPicker, whenLabel } from '../components/WhenPicker';
import { clock, MAX_WAVE_SECONDS, short, soundsList, type Wave } from '../lib/waves';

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
  const params = useLocalSearchParams<{ stitch?: string; alt?: string; sound?: string; caption?: string; pick?: string; replyTo?: string; replyName?: string; replyText?: string; replyAvatar?: string }>();
  const { t, colors, font, rtl, lang } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const music = usePlayer();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [first] = useState(() => ({ draft: takeDraft(), media: takeHandOver(), edits: takeEdits() }));
  const d = first.draft;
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
  const autoSound = useRef(Boolean(d) || Boolean(params.sound) || Boolean(params.stitch));
  useEffect(() => {
    if (autoSound.current || track || !media.length) return;
    autoSound.current = true;
    if (media.some((m) => m.type === 'video')) return;
    const usable = (id: number) => { const x = catalog.byId(id); return x && x.audioUrl && x.kind !== 'video' ? x : null; };
    soundsList(account.token).then((r) => {
      const pool = [...(r.hot || []).slice(0, 6), ...(account.likes || []).slice(0, 6)].map(usable).filter(Boolean) as Track[];
      const pick = pool.length ? pool[Math.floor(Math.random() * Math.min(pool.length, 4))] : catalog.tracks.find((x) => x.audioUrl && x.kind !== 'video');
      setTrack((cur) => cur || pick || null);
    }).catch(() => {});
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
  const [downloads, setDownloads] = useState(d?.allowDownload ?? true);
  const [ai, setAi] = useState(d?.ai ?? false);
  const [overlays, setOverlays] = useState<Overlay[]>(d?.overlays || []);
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
  const [editing, setEditing] = useState<{ index: number; o: Overlay } | null>(null);
  const [recentPlaces, setRecentPlaces] = useState<string[]>([]);
  const thumbRef = useRef<any>(null);
  const [thumb, setThumb] = useState<any>(null);
  const captionRef = useRef<any>(null);
  const [slide, setSlide] = useState(0);
  const [edits, setEdits] = useState<Edits>(d?.edits || first.edits || {});
  const [cropping, setCropping] = useState(false);
  // Paused by a tap on the picture (TikTok: tap to pause, tap again to play).
  const [held, setHeld] = useState(false);
  const [shareTo, setShareTo] = useState<'whatsapp' | 'telegram' | null>(d?.shareTo || null);
  const [panel, setPanel] = useState<'' | 'volume' | 'filters' | 'speed' | 'trim' | 'stickers' | 'sound' | 'timing' | 'voice' | 'motion'>('');
  // Words whose menu is open, words having their time set, and where the video is.
  const [wordsMenu, setWordsMenu] = useState<number | null>(null);
  const [words, setWords] = useState<number | null>(null);
  const [at, setAt] = useState(0);
  // Recording a voice over it: everything else goes quiet.
  const [talking, setTalking] = useState(false);
  const [covering, setCovering] = useState(false);
  const coverAt = useRef<number | undefined>(undefined);
  const [dragging, setDragging] = useState(false);
  const [over, setOver] = useState(false);
  const trimming = panel === 'trim';

  const video = media[0] && media[0].type === 'video' ? media[0] : null;
  const photos = media.filter((m) => m.type === 'photo');
  const isPhoto = !video && photos.length > 0;
  const trimFrom = video && edits.trimEnd ? edits.trimStart || 0 : 0;
  const trimTo = video && edits.trimEnd ? edits.trimEnd : video ? video.duration : 0;
  const length = video ? playedSeconds(video.duration, edits) : slideLength(photos.length);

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
    if (music.playing) music.hush();
    if (media.length) return;
    // With the camera in the app, making a wave starts there; otherwise the library opens.
    if (Platform.OS !== 'web') pick();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const player = useVideoPlayer(video ? video.uri : null, (p) => { p.loop = true; p.audioMixingMode = 'mixWithOthers'; });
  const sound = useAudioPlayer(track?.audioUrl ? { uri: track.audioUrl } : null);
  // The trdd plays to its end and again (photos turn over on top of it), like TikTok.
  useEffect(() => { try { sound.loop = !video; } catch { /* gone */ } }, [sound, video?.uri]); // eslint-disable-line react-hooks/exhaustive-deps
  // Preview: the video and the sound together, from the chosen start.
  useEffect(() => {
    if (!media.length) return;
    try { if (track?.audioUrl) { sound.volume = soundVol; sound.seekTo(start); sound.play(); } } catch { /* not ready */ }
    try { if (video) { player.volume = videoVol; player.muted = videoVol <= 0.01; player.playbackRate = edits.speed || 1; player.currentTime = trimFrom; player.play(); } } catch { /* not ready */ }
  }, [media[0]?.uri, track?.id, start, length, edits.speed, trimFrom]); // eslint-disable-line react-hooks/exhaustive-deps
  // The trim plays only its part, over and over.
  useEffect(() => {
    if (!video || !edits.trimEnd || trimming || covering) return;
    const id = setInterval(() => {
      try { if (player.currentTime >= trimTo || player.currentTime < trimFrom - 0.3) { player.currentTime = trimFrom; if (track?.audioUrl) sound.seekTo(start); } } catch { /* gone */ }
    }, 150);
    return () => clearInterval(id);
  }, [video?.uri, trimFrom, trimTo, track?.id, start, trimming, covering]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { player.volume = videoVol; player.muted = talking || videoVol <= 0.01; } catch { /* gone */ } }, [videoVol, talking]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { sound.volume = talking ? 0 : soundVol; } catch { /* gone */ } }, [soundVol, talking]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { try { player.pause(); sound.pause(); } catch { /* gone */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Sound and video play only while editing: Next (the post screen), cropping or a tap pauses them, and
  // coming back carries on from where they were.
  const awake = useAwake();
  const playingNow = awake && step === 'edit' && !held && !cropping && !posting && !covering;
  useEffect(() => {
    try {
      if (playingNow) { if (track?.audioUrl) sound.play(); if (video) player.play(); }
      else { sound.pause(); if (video) player.pause(); }
    } catch { /* not ready */ }
  }, [playingNow]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const sub = player.addListener('playToEnd', () => { if (track?.audioUrl) { try { sound.seekTo(start); } catch { /* gone */ } } });
    return () => sub.remove();
  }, [player, track?.id, start]); // eslint-disable-line react-hooks/exhaustive-deps
  // While some words have their own time (or it's being set), the editor follows the video closely.
  const following = Boolean(video) && step === 'edit' && (panel === 'timing' || panel === 'voice' || Boolean(edits.voice) || overlays.some((o) => Number(o.to) > 0));
  useEffect(() => {
    if (!following) return;
    const id = setInterval(() => { try { const n = Math.max(0, player.currentTime - trimFrom); setAt((v) => (Math.abs(v - n) > 0.04 ? n : v)); } catch { /* gone */ } }, 80);
    return () => clearInterval(id);
  }, [following, trimFrom, player]); // eslint-disable-line react-hooks/exhaustive-deps
  const span = Math.max(0, trimTo - trimFrom);
  const setTiming = (from: number, to: number) => setOverlays((l) => l.map((v, j) => (j !== words ? v : from <= 0.05 && to >= span - 0.05 ? { ...v, from: undefined, to: undefined } : { ...v, from, to })));
  const photoPager = useRef<any>(null);
  // On the beat: they turn by themselves here too.
  useEffect(() => { if (!edits.pace || photos.length < 2 || !playingNow) return; const id = setInterval(() => setSlide((i) => { const n = (i + 1) % photos.length; photoPager.current?.scrollTo({ x: n * screen.width, animated: false }); return n; }), edits.pace * 1000); return () => clearInterval(id); }, [edits.pace, photos.length, playingNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const goPhoto = (i: number) => { setSlide(i); photoPager.current?.scrollTo({ x: i * screen.width, animated: true }); };
  // A still from the part that plays, for its cover (grids and while loading).
  useEffect(() => {
    if (!video || Platform.OS === 'web') return;
    let on = true;
    (player as any).generateThumbnailsAsync?.([stillAt(trimFrom, trimTo)]).then((list: any[]) => { if (on) setThumb(list?.[0] || null); }).catch(() => {});
    return () => { on = false; };
  }, [video?.uri, trimFrom]); // eslint-disable-line react-hooks/exhaustive-deps


  const draftNow = () => ({
    id: draftId, media, trackId: track?.id || null, soundStart: start, soundVolume: soundVol, videoVolume: videoVol,
    alt, stitch, title, caption, location, visibility, allowComments: comments, allowDownload: downloads, ai, overlays, cover, edits, replyTo, poll, people: tagged, partners, savedAt: '',
    publishAt: publishAt?.toISOString() || null, asArtist, shareTo,
  });
  const [leaving, setLeaving] = useState(false);
  // Written down as it changes; gone once it's posted, kept as a draft or thrown away (leaving the page).
  const now = useRef(draftNow); now.current = draftNow;
  useEffect(() => { if (!media.length) return; const id = setTimeout(() => noteUnsaved(now.current()), 1200); return () => clearTimeout(id); }, [media, track?.id, start, title, caption, location, visibility, overlays, cover, edits, poll, tagged, partners, publishAt, asArtist, shareTo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { setTimeout(() => noteUnsaved(null), 50); }, []);
  const keepDraft = async () => {
    try { player.pause(); sound.pause(); } catch { /* gone */ }
    try { await saveDraft(draftNow(), undefined, false); } catch (e: any) { Alert.alert(t(e?.message === 'draftsFull' ? 'draftsFull' : 'somethingWrong')); return; }
    router.back();
  };
  const leave = () => {
    if (!media.length) { router.back(); return; }
    setLeaving(true);
  };

  // The cover: one picked, or a still from the video (photos use their first one).
  const makePoster = async (): Promise<{ uri?: string; blob?: Blob | null; type: string } | null> => {
    try {
      if (cover) return { uri: cover, type: 'image/jpeg' };
      if (isPhoto) return null;
      if (Platform.OS === 'web') {
        const el = document.createElement('video');
        el.src = video!.uri; el.muted = true; el.playsInline = true; el.crossOrigin = 'anonymous';
        await new Promise<void>((done, fail) => { el.onloadeddata = () => done(); el.onerror = () => fail(new Error('x')); });
        el.currentTime = stillAt(trimFrom, edits.trimEnd ? trimTo : el.duration || 1);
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
    const lost = [edits.voice ? t('voiceOver') : '', video && edits.speed && edits.speed !== 1 ? t('speedWord') : '', photos.length > 10 ? t('photosPastTen') : ''].filter(Boolean);
    if (lost.length && !(await new Promise<boolean>((ok) => Alert.alert(t('storyWithout', { what: lost.join('، ') }), undefined, [{ text: t('cancel'), style: 'cancel', onPress: () => ok(false) }, { text: t('postStoryAnyway'), onPress: () => ok(true) }])))) return;
    setPosting(t('postingWave'));
    try {
      try { player.pause(); sound.pause(); } catch { /* gone */ }
      const poster = video ? await makePoster() : null; const page = Boolean(asArtist && artist); const l = account.listener;
      const list = (video ? [video] : photos.slice(0, 10)).map((m, i) => {
        const ext = m.type === 'photo' ? 'jpg' : /\.mov$/i.test(m.uri) ? 'mov' : 'mp4'; const long = m.type === 'video' && (trimTo - trimFrom > 60 || trimFrom > 0 || (edits.trimEnd && edits.trimEnd < m.duration));
        const trim = long ? { from: trimFrom, to: Math.min(trimTo, trimFrom + 60) } : undefined;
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
      const main = media[0];
      const ext = main.type === 'photo' ? 'jpg' : /\.mov$/i.test(main.uri) ? 'mov' : /\.webm$/i.test(main.uri) ? 'webm' : 'mp4';
      const type = main.type === 'photo' ? 'image/jpeg' : ext === 'mov' ? 'video/quicktime' : ext === 'webm' ? 'video/webm' : 'video/mp4';
      const extra = isPhoto ? photos.slice(1) : [];
      const poster = await makePoster();
      const list = asArtist && artist ? `artist:${artist.id}` : `person:${account.listener?.id}`;
      startUpload({
        draft: draftNow() as any, cover: poster?.uri || (isPhoto ? photos[0].uri : thumb || ''), token: account.token, list, ext, shareTo,
        shareText: (title || caption || '').slice(0, 120),
        main: { uri: main.uri, type }, extra: extra.map((m) => ({ uri: m.uri, type: 'image/jpeg' })), poster,
        body: {
          ...(stitch && video ? { stitch } : {}), alt: alt.trim(), title: title.trim(), caption: caption.trim(), location: location.trim(), trackId: track?.id || null, soundStart: start,
          soundVolume: track ? soundVol : 0, videoVolume: videoVol, duration: length, width: main.width, height: main.height,
          allowComments: comments, allowDownload: downloads, ai, asArtist, visibility, overlays, edits, replyTo: replyTo?.id, poll, people: tagged.map((p) => p.id), partners: visibility === 'everyone' ? partners.map((p) => p.id) : [],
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

  if (!media.length) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        {(
          <Press onPress={pick} style={{ paddingHorizontal: 22, height: 46, borderRadius: 23, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" style={{ color: '#fff' }}>{t('pickVideo')}</T>
          </Press>
        )}
        <View style={{ position: 'absolute', top: insets.top + 6, left: 12 }}><GlassIcon icon="close" onPress={() => router.back()} label={t('cancel')} /></View>
      </View>
    );
  }

  const shape = media[0];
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
                style={{ color: colors.text, fontFamily: font.bold, fontSize: 16.5, height: 46, paddingVertical: 0, borderBottomWidth: 0.5, borderBottomColor: colors.line, writingDirection: 'auto' } as any} />
              <TextInput ref={captionRef} value={caption} onChangeText={setCaption} placeholder={t('waveDescription')} placeholderTextColor={colors.faint} multiline maxLength={2200}
                style={{ minHeight: writing ? 280 : 118, paddingTop: 12, color: colors.text, fontFamily: font.medium, fontSize: 15.5, lineHeight: 22, textAlignVertical: 'top', writingDirection: 'auto' } as any} />
            </View>
            {isPhoto ? null : (
              <View style={{ width: 96, height: 128, borderRadius: 8, overflow: 'hidden', backgroundColor: '#111' }}>
                <Press onPress={() => setCovering(true)} style={{ flex: 1 }}>
                  {coverUri ? <Image source={{ uri: coverUri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    : thumb ? <Image source={thumb} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    : <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ width: '100%', height: '100%' }} contentFit="cover" nativeControls={false} />}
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
            {checked.busy ? <ActivityIndicator size="small" color={colors.muted} /> : <Icon name={checked.found.some((f) => f.stops) ? 'alert-circle' : checked.found.length ? 'warning' : 'checkmark-circle'} size={20} color={checked.found.some((f) => f.stops) ? '#fe2c55' : checked.found.length ? '#f5a623' : '#22b573'} />}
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
            {posting ? <ActivityIndicator color="#fff" /> : <Icon name="arrow-up-circle" size={20} color="#fff" />}
            <T weight="bold" size={16} numberOfLines={1} style={{ color: '#fff' }}>{posting || (publishAt ? t('scheduleWord') : t('post'))}</T>
          </Press>
        </View>
        {/* Off screen: the still used for the wave's cover. */}
        {thumb ? <View ref={thumbRef} collapsable={false} style={{ position: 'absolute', left: -2000, width: 360, height: Math.round(360 * (shape.height / Math.max(shape.width, 1))) }}><Image source={thumb} style={{ width: '100%', height: '100%' }} /></View> : null}

        {video ? <CoverPicker open={covering} uri={video.uri} player={player} from={trimFrom} to={trimTo} start={coverAt.current} ratio={shape.height / Math.max(shape.width, 1) || 16 / 9} onClose={() => setCovering(false)} onGallery={pickCover} onDone={(uri, at) => { coverAt.current = at; setCover(uri); }} /> : null}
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
          {[[t('allowComments'), comments, setComments], [t('waveDownloads'), downloads, setDownloads], [t('aiGenerated'), ai, setAi]].map(([label, on, set]: any) => (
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

  const tool = (icon: any, label: string, onPress: () => void, on = false, node?: React.ReactNode) => (
    <Press key={label} onPress={onPress} hitSlop={7} accessibilityLabel={label} style={{ width: 40, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      {node || <Icon name={icon} size={27} color={on ? colors.brandOver : '#fff'} />}
    </Press>
  );
  const togglePanel = (p: typeof panel) => setPanel((x) => (x === p ? '' : p));
  const chip = (label: string, on: boolean, onPress: () => void) => (
    <Press key={label} onPress={onPress} style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: on ? '#fff' : 'rgba(255,255,255,0.14)', justifyContent: 'center' }}>
      <T weight="bold" size={13} style={{ color: on ? '#000' : '#fff' }}>{label}</T>
    </Press>
  );
  const EMOJI = ['😂', '🔥', '❤️', '😍', '😎', '🥹', '👏', '💯', '✨', '🎶', '🎧', '🚗', '🌙', '⭐', '😭', '🙏', '👀', '💔', '🤍', '🇸🇦'];
  // The picture stands on a card with round corners; the buttons are on the black under it.
  const cardTop = insets.top; const cardH = screen.height - cardTop - insets.bottom - 74;
  const bare = dragging || trimming || previewing;
  const fit = fitFor(shape.width, shape.height, screen.width, cardH);
  const still = isPhoto ? photos[Math.min(slide, photos.length - 1)].uri : cover || (thumb?.uri ?? null);
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <View style={{ position: 'absolute', top: cardTop, left: 0, width: screen.width, height: cardH, borderRadius: 14, overflow: 'hidden', backgroundColor: '#0c0c0d' }}>
      {video
        ? <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit={fit} nativeControls={false} />
        : photos.length > 1 ? (
          // Several photos: swipe through them, like TikTok's editor.
          <ScrollView ref={photoPager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ position: 'absolute', top: 0, left: 0, width: screen.width, height: cardH }}
            onMomentumScrollEnd={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / screen.width))}>
            {photos.map((p, i) => <Pressable key={p.uri + i} onPress={() => (panel ? setPanel('') : setHeld((h) => !h))}><View style={{ width: screen.width, height: cardH, overflow: 'hidden' }}><MovingPhoto motion={edits.motion} on={playingNow && i === slide} show={i === slide} seconds={edits.pace || 6}><Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%' }} contentFit={fitFor(p.width, p.height, screen.width, cardH)} /></MovingPhoto></View></Pressable>)}
          </ScrollView>
        ) : <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}><MovingPhoto key={edits.motion || ''} motion={edits.motion} on={playingNow} seconds={6}><Image source={{ uri: photos[0].uri }} transition={250} style={{ width: '100%', height: '100%' }} contentFit={fit} /></MovingPhoto></View>}
      <FilterSwipe filter={edits.filter} width={screen.width} off={photos.length > 1 || Boolean(panel) || talking || previewing} onTap={() => setHeld((h) => !h)} onPick={(k) => setEdits((e) => ({ ...e, filter: k || undefined }))} />
      {edits.voice && !talking ? <WaveVoice key={edits.voice.uri} voice={edits.voice} on={playingNow} at={video ? at / (edits.speed || 1) : undefined} /> : null}
      {panel && !talking ? <Pressable onPress={() => setPanel('')} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        : previewing ? <Pressable onPress={() => setHeld((h) => !h)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
      {held ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={72} color="rgba(255,255,255,0.8)" /></View> : null}
      {/* Words and emoji: drag, pinch and turn them; a tap changes the words, the bin takes them off. */}
      {overlays.map((o, i) => (editing?.index === i || (following && !dragging && !showsAt(o, at)) ? null : (
        <Placed key={i} x={o.x} y={o.y} w={screen.width} h={cardH} scale={o.size / 30} rotate={o.rotate}
          move={{ top: cardTop, onDrag: setDragging, off: Boolean(panel) || trimming || previewing,
            onOver: (on) => { setOver(on); if (on && Platform.OS === 'ios') require('expo-haptics').selectionAsync().catch(() => {}); },
            onMove: (p) => setOverlays((l) => l.map((v, j) => (j === i ? { ...v, x: p.x, y: p.y, size: Math.round(p.scale * 30), rotate: p.rotate } : v))),
            onTap: () => { if (video) setWordsMenu(i); else if (o.style !== 'emoji') setEditing({ index: i, o }); },
            onDrop: () => setOverlays((l) => l.filter((_, j) => j !== i)) }}>
          {o.move && !dragging ? <MovingWords o={o} /> : <OverlayText o={o} />}
        </Placed>
      )))}
      {poll ? (
        <Placed x={poll.x} y={poll.y} w={screen.width} h={cardH} scale={1} move={{ top: cardTop, min: 1, max: 1, onDrag: setDragging, off: Boolean(panel) || trimming || previewing, onOver: setOver,
          onMove: (p) => setPoll((v) => (v ? { ...v, x: p.x, y: p.y } : v)), onTap: () => setPolling(true), onDrop: () => setPoll(null) }}>
          <PollCard poll={poll} width={Math.min(260, screen.width * 0.66)} />
        </Placed>
      ) : null}
      {stitch && video && !dragging && !panel ? <View pointerEvents="none" style={{ position: 'absolute', top: 66, left: 14, flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.5)' }}><Icon name="cut" size={14} color="#fff" /><T weight="bold" size={13} numberOfLines={1} style={{ color: '#fff', maxWidth: 220 }}>{t('stitchFrom', { name: stitch.name })}</T></View> : null}
      {replyTo && !dragging ? (
        <>
          <View pointerEvents="none"><ReplyCard reply={{ ...replyTo, waveId: 0 }} top={62} /></View>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={10} style={{ position: 'absolute', top: 54, left: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={13} color="#fff" /></Pressable>
        </>
      ) : null}
      {dragging ? <StoryBin over={over} w={screen.width} h={cardH} /> : null}
      </View>
      {previewing ? <View style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12 }}><GlassIcon icon="chevron-back" flip onPress={() => { setPreviewing(false); setStep('details'); }} label={t('back')} /></View> : null}
      {bare ? null : <>
      <View style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <GlassIcon icon="close" onPress={leave} label={t('cancel')} />
        <Press onPress={() => setPicker(true)} scaleTo={0.95} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '62%', paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <Icon name="musical-notes" size={15} color="#fff" />
          <T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{track ? `${track.title} · ${catalog.artistOf(track).name}` : t('addSound')}</T>
          {track ? <><View style={{ width: 1, height: 15, marginLeft: 5, backgroundColor: 'rgba(255,255,255,0.35)' }} /><Pressable onPress={() => setTrack(null)} hitSlop={10} accessibilityLabel={t('removeWord')} style={{ paddingLeft: 5 }}><Icon name="close" size={16} color="#fff" /></Pressable></> : null}
        </Press>
        <View style={{ width: 44 }} />
      </View>
      {/* Tools down the side, like TikTok */}
      <ScrollView showsVerticalScrollIndicator={false} style={{ position: 'absolute', top: insets.top + 62, right: 4, width: 60, maxHeight: screen.height - insets.top - insets.bottom - (isPhoto ? 210 : 150) }} contentContainerStyle={{ gap: 15, alignItems: 'center', paddingBottom: 10 }}>
        {tool('musical-notes-outline', t('soundTool'), () => setPicker(true))}
        {track ? tool('cut-outline', t('soundPart'), () => togglePanel('sound'), panel === 'sound' || start > 0) : null}
        {tool('', t('text'), () => setEditing({ index: -1, o: { ...NEW_WORDS } }), false, <T weight="bold" size={24} style={{ color: '#fff' }}>Aa</T>)}
        {tool('happy-outline', t('stickers'), () => togglePanel('stickers'), panel === 'stickers')}
        {tool('stats-chart-outline', t('pollWord'), () => { setPanel(''); setPolling(true); }, Boolean(poll))}
        {tool('color-filter-outline', t('filters'), () => togglePanel('filters'), panel === 'filters' || Boolean(edits.filter))}
        {video ? tool('speedometer-outline', t('speed'), () => togglePanel('speed'), panel === 'speed' || Boolean(edits.speed)) : null}
        {video ? tool('film-outline', t('trim'), () => { setHeld(false); togglePanel('trim'); }, Boolean(edits.trimEnd)) : null}
        {video ? tool('volume-high-outline', t('volume'), () => togglePanel('volume'), panel === 'volume') : null}
        {tool('mic-outline', t('voiceOver'), () => { setHeld(false); togglePanel('voice'); }, panel === 'voice' || Boolean(edits.voice))}
        {isPhoto ? tool('move-outline', t('photoMotion'), () => togglePanel('motion'), panel === 'motion' || Boolean(edits.motion)) : null}
        {isPhoto ? tool('crop-outline', t('crop'), () => { setPanel(''); setCropping(true); }) : null}
      </ScrollView>

      {/* The open tool's panel, above the buttons */}
      {panel ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 76, paddingVertical: 14, gap: 12, backgroundColor: 'rgba(0,0,0,0.72)' }}>
          {panel === 'volume' && video ? (
            <View style={{ paddingHorizontal: 16, gap: 12 }}>
              <Level label={t('originalVolume')} value={videoVol} onChange={setVideoVol} icon={<Icon name="videocam" size={18} color="#fff" />} />
              {track ? <Level label={t('soundVolume')} value={soundVol} onChange={setSoundVol} icon={<Cover uri={track.cover} size={22} radius={4} />} /> : null}
            </View>
          ) : panel === 'filters' ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>
              {FILTERS.map((f) => (
                <Press key={f.key || 'none'} onPress={() => setEdits((e) => ({ ...e, filter: f.key || undefined }))} style={{ alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 58, height: 76, borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: (edits.filter || '') === f.key ? colors.brandOver : 'transparent' }}>
                    {still ? <Image source={{ uri: still }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <View style={{ flex: 1, backgroundColor: '#333' }} />}
                    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: f.tint, ...(f.mode ? { mixBlendMode: f.mode } : {}) } as any} />
                  </View>
                  <T size={11} weight="bold" style={{ color: '#fff' }}>{t(f.word)}</T>
                </Press>
              ))}
            </ScrollView>
          ) : panel === 'motion' ? (
            <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
              {([['', 'motionStill'], ['zoom', 'motionIn'], ['out', 'motionOut'], ['drift', 'motionAcross']] as [any, any][]).map(([k, l]) => chip(t(l), (edits.motion || '') === k, () => setEdits((e) => ({ ...e, motion: k || undefined }))))}
            </View>
            {photos.length > 1 ? <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>{([[0, t('paceNormal')], [0.5, '0.5s'], [0.75, '0.75s'], [1, '1s'], [1.5, '1.5s'], [2.5, '2.5s']] as [number, string][]).map(([k, l]) => chip(l, (edits.pace || 0) === k, () => setEdits((e) => ({ ...e, pace: k || undefined }))))}</View> : null}
            </View>
          ) : panel === 'voice' ? (
            <VoicePanel length={Math.max(1, length)} at={video ? at / (edits.speed || 1) : 0} value={edits.voice} canPlace={Boolean(video)} onRecord={setTalking}
              onChange={(v) => { setEdits((e) => ({ ...e, voice: v })); if (v) { setSoundVol((x) => Math.min(x, 0.35)); setVideoVol((x) => Math.min(x, 0.5)); } }}
              onSeek={(s) => { try { if (video) { player.currentTime = trimFrom + s * (edits.speed || 1); setAt(s * (edits.speed || 1)); if (track?.audioUrl) sound.seekTo(start + s); } } catch { /* gone */ } }} />
          ) : panel === 'speed' ? (
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
              {[0.5, 0.75, 1, 1.5, 2].map((x) => chip(x + 'x', (edits.speed || 1) === x, () => setEdits((e) => { const n = { ...e, speed: x === 1 ? undefined : x }; return { ...n, voice: voiceWithin(n.voice, playedSeconds(video?.duration || 0, n)) }; })))}
            </View>
          ) : panel === 'sound' && track ? (
            <SoundTrim key={track.id} duration={Number(sound.duration) || 0} length={length} start={start} seed={track.id} onChange={setStart} onDone={() => setPanel('')} />
          ) : panel === 'timing' && words !== null && overlays[words] ? (
            <TextTiming length={span} from={overlays[words].from || 0} to={Math.min(span, overlays[words].to || span)} at={at} onChange={setTiming}
              onSeek={(s) => { try { player.currentTime = trimFrom + Math.min(s, span - 0.1); } catch { /* gone */ } setAt(s); }}
              onHold={(on) => { try { if (on) { player.pause(); sound.pause(); } else { player.play(); if (track?.audioUrl) { sound.seekTo(start + Math.max(0, player.currentTime - trimFrom) / (edits.speed || 1)); sound.play(); } } } catch { /* gone */ } }} onDone={() => { setPanel(''); setWords(null); }} />
          ) : panel === 'stickers' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, paddingHorizontal: 12 }}>
              {EMOJI.map((e) => (
                <Press key={e} onPress={() => { setOverlays((l) => [...l, { text: e, x: 0.5, y: 0.45, color: '#ffffff', style: 'emoji' as const, size: 64 }].slice(0, 10)); setPanel(''); }} style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
                  <T style={{ fontSize: 34 }}>{e}</T>
                </Press>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 10, flexDirection: 'row', gap: 8 }}>
        {/* Straight to your story, as it is here; the draft is in the way out. */}
        <Press onPress={toStory} disabled={Boolean(posting)} scaleTo={0.96} accessibilityLabel={t('yourStory')} style={{ flex: 1, height: 50, borderRadius: 25, backgroundColor: '#fff', flexDirection: dir, gap: 8, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: '#25c8d8', alignItems: 'center', justifyContent: 'center' }}><Avatar name={(asArtist && artist ? artist.name : account.listener?.name) || ''} uri={(asArtist && artist ? artist.avatar : account.listener?.avatar) || undefined} size={27} /></View>
          <T weight="bold" size={15} style={{ color: '#111' }}>{t('yourStory')}</T>
        </Press>
        <Press onPress={() => { setEditing(null); setPanel(''); setStep('details'); }} style={{ flex: 1, height: 50, borderRadius: 25, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={15} style={{ color: '#fff' }}>{t('next')}</T>
        </Press>
      </View>
      {isPhoto && !panel ? (
        <PhotoStrip away={stripOff} onAway={setStripOff} photos={photos.map((p) => p.uri)} current={slide} bottom={insets.bottom + 68} canAdd={photos.length < MAX_PHOTOS} onAdd={addPhotos}
          onGo={goPhoto} onDragging={() => {}}
          onMove={(from, to) => { setMedia((m) => { const a = [...m]; const [x] = a.splice(from, 1); a.splice(to, 0, x); return a; }); setTimeout(() => goPhoto(to), 50); }}
          onDelete={(i) => { setMedia((m) => m.filter((_, j) => j !== i)); const to = Math.max(0, Math.min(slide, photos.length - 2)); setTimeout(() => goPhoto(to), 50); }} />
      ) : null}
      <WaveCrop photos={cropping ? photos.map((p) => ({ uri: p.uri, width: p.width, height: p.height })) : null} start={Math.min(slide, photos.length - 1)} onCancel={() => setCropping(false)}
        onSave={(i, out) => { setMedia((m) => m.map((x, j) => (j === i ? { ...x, uri: out.uri, width: out.width, height: out.height } : x))); setCropping(false); setTimeout(() => goPhoto(i), 50); }} />
      </>}
      {trimming && video ? (
        <StoryTrim player={player} duration={video.duration} max={MAX_WAVE_SECONDS * (edits.speed || 1)} start={openTrim(trimFrom, trimTo, video.duration, MAX_WAVE_SECONDS * (edits.speed || 1))} top={screen.height - insets.bottom - 104}
          onBack={() => setPanel('')}
          onDone={(x) => {
            const all = x.from < 0.1 && x.to > video.duration - 0.1; const from = all ? 0 : Math.round(x.from * 10) / 10; const to = all ? video.duration : Math.round(x.to * 10) / 10;
            if (from !== trimFrom || to !== trimTo) setOverlays((l) => retime(l, from - trimFrom, to - from));
            setEdits((e) => { const n = { ...e, trimStart: all ? undefined : from, trimEnd: all ? undefined : to }; return { ...n, voice: voiceWithin(n.voice, playedSeconds(video.duration, n)) }; }); setPanel('');
          }} />
      ) : null}
      <MenuSheet open={wordsMenu !== null && Boolean(overlays[wordsMenu])} onClose={() => setWordsMenu(null)} items={wordsMenu === null || !overlays[wordsMenu] ? [] : [
        ...(overlays[wordsMenu].style !== 'emoji' ? [{ icon: 'text-outline', label: t('editWords'), onPress: () => setEditing({ index: wordsMenu, o: overlays[wordsMenu] }) }] : []),
        { icon: 'time-outline', label: t('textDuration'), on: Number(overlays[wordsMenu].to) > 0, onPress: () => { setHeld(false); setWords(wordsMenu); setPanel('timing'); } },
        { icon: 'trash-outline', label: t('delete'), danger: true, onPress: () => setOverlays((l) => l.filter((_, k) => k !== wordsMenu)) },
      ]} />
      <Sheet open={polling} onClose={() => setPolling(false)} title={t('pollWord')}>
        <PollMaker start={poll} onDone={(p) => { setPoll(p); setPolling(false); }} onRemove={() => { setPoll(null); setPolling(false); }} />
      </Sheet>
      <MenuSheet open={leaving} onClose={() => setLeaving(false)} title={t('leaveWave')} items={[
        { icon: 'document-outline', label: t('saveDraft'), onPress: keepDraft }, { icon: 'trash-outline', label: t('discard'), danger: true, onPress: () => router.back() },
      ]} />
      <SoundPicker open={picker} onClose={() => setPicker(false)} selected={track?.id} quiet playing={!held} onToggle={() => setHeld((h) => !h)} onPick={(x) => { if (x.id !== track?.id) { setTrack(x); setStart(0); setHeld(false); } }} />
      {editing ? (
        <StoryTextTool moves start={editing.o} k={1}
          onDone={(o) => {
            setOverlays((l) => (!o.text.trim() ? l.filter((_, j) => j !== editing.index) : editing.index < 0 ? [...l, o].slice(0, 10) : l.map((v, j) => (j === editing.index ? o : v))));
            setEditing(null);
          }} />
      ) : null}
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
