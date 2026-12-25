// The parts of a chat that go with a message: the sheet a long press opens (emoji on top, then what you can do),
// a photo and its full view, a voice note with its bars, the line it answers, and the swipe that answers it.
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog } from '../lib/catalog';
import { stopChatSong } from '../lib/chatSong';
import { arrive, settle } from '../lib/motion';
import { useSettings } from '../lib/settings';
import type { Msg } from '../lib/social';
import { clock } from '../lib/waves';
import { MenuSheet, type MenuItem } from './WaveSheets';
import { Glass, Icon, Press, T } from './ui';

export const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '🔥', '👍'];
const tick = () => { if (Platform.OS !== 'web') require('expo-haptics').impactAsync(require('expo-haptics').ImpactFeedbackStyle.Light).catch(() => {}); };

/** A long press: emoji over the menu. */
export function MessageMenu({ message, onClose, onReact, items }: { message: Msg | null; onClose: () => void; /** Left out: no emoji row. */ onReact?: (emoji: string) => void; items: MenuItem[] }) {
  const { colors } = useSettings();
  const mine = message?.reactions?.find((r) => r.mine)?.emoji;
  const [kept, setKept] = useState(items);
  useEffect(() => { if (message) setKept(items); }, [message]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <MenuSheet open={Boolean(message)} onClose={onClose} items={message ? items : kept} header={!onReact ? undefined :
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 8 }}>
        {QUICK_REACTIONS.map((e, i) => (
          <Animated.View key={e} entering={arrive(i)}><Press haptic scaleTo={0.8} onPress={() => { onReact(e); onClose(); }} style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: mine === e ? colors.raised : 'transparent' }}><T style={{ fontSize: 30, lineHeight: 38 }}>{e}</T></Press></Animated.View>
        ))}
      </View>
    } />
  );
}

/** Pulled sideways toward the middle, a message is answered; two taps leave a heart. */
export function SwipeToReply({ mine, onReply, onHeart, children, off }: { mine: boolean; onReply: () => void; onHeart: () => void; children: ReactNode; off?: boolean }) {
  const x = useSharedValue(0); const told = useSharedValue(false);
  const side = mine ? -1 : 1;
  const pan = Gesture.Pan().enabled(!off).activeOffsetX(mine ? [-14, 1000] : [-1000, 14]).failOffsetY([-10, 10])
    .onUpdate((e) => { const v = Math.max(0, e.translationX * side); x.value = side * Math.min(72, v * 0.7); const far = v > 74; if (far !== told.value) { told.value = far; if (far) runOnJS(tick)(); } })
    .onEnd(() => { if (told.value) runOnJS(onReply)(); told.value = false; x.value = withSpring(0, settle); });
  const twice = Gesture.Tap().enabled(!off).numberOfTaps(2).onEnd((_e, ok) => { if (ok) runOnJS(onHeart)(); });
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const arrow = useAnimatedStyle(() => ({ opacity: interpolate(Math.abs(x.value), [16, 52], [0, 1], 'clamp'), transform: [{ scale: interpolate(Math.abs(x.value), [16, 52], [0.5, 1], 'clamp') }] }));
  return (
    <View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', [mine ? 'right' : 'left']: 8 } as any, arrow]}><Icon name="arrow-undo" size={20} /></Animated.View>
      <GestureDetector gesture={Gesture.Simultaneous(pan, twice)} touchAction="pan-y"><Animated.View collapsable={false} style={move}>{children}</Animated.View></GestureDetector>
    </View>
  );
}

/** What a message answers: a thin line and its words. */
export function Quote({ to, dark, onPress }: { to: NonNullable<Msg['replyTo']>; /** On your own bubble. */ dark?: boolean; onPress?: () => void }) {
  const { t, colors, rtl } = useSettings();
  const catalog = useCatalog();
  const ink = dark ? colors.mineText : colors.text;
  const line = to.gone ? t('messageGone') : to.body || (to.media === 'photo' ? '📷 ' + t('photoOne') : to.media === 'video' ? '🎥 ' + t('videoOne') : to.media === 'poll' ? '📊 ' + t('pollWord') : to.media === 'sticker' ? '🌟 ' + t('stickerWord') : to.media === 'voice' ? '🎤 ' + t('voiceNoteWord') : to.trackId ? '🎵 ' + (catalog.byId(to.trackId)?.title || '') : '');
  return (
    <Press onPress={onPress} disabled={!onPress || to.gone} style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 8, opacity: 0.75, maxWidth: 240 }}>
      <View style={{ width: 3, borderRadius: 2, backgroundColor: ink, opacity: 0.6 }} />
      <View style={{ flexShrink: 1 }}>
        <T weight="bold" size={11} style={{ color: ink }}>{to.mine ? t('youWord') : t('replyWord')}</T>
        <T size={13} numberOfLines={2} style={{ color: ink, fontStyle: to.gone ? 'italic' : 'normal', writingDirection: 'auto' as any }}>{/\/wave\?id=\d+\s*$/.test(line) ? '🎬 ' + t('sentAWave') : line}</T>
      </View>
    </Press>
  );
}

/** Emoji left on a message, over its corner. */
export function Reactions({ list, mine }: { list: { emoji: string; mine: boolean }[]; mine: boolean }) {
  const { colors } = useSettings();
  const s = useSharedValue(1);
  const met = useRef(false);
  const key = list.map((r) => r.emoji).join('');
  // A small nudge when one is added; still when the chat opens.
  useEffect(() => { if (!met.current) { met.current = true; return; } s.value = 0.8; s.value = withTiming(1, { duration: 140 }); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  if (!list.length) return null;
  const kinds = [...new Set(list.map((r) => r.emoji))];
  return (
    <Animated.View style={[{ alignSelf: mine ? 'flex-end' : 'flex-start', marginTop: -10, marginHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 7, height: 24, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.bg }, style]}>
      {kinds.map((e) => <T key={e} style={{ fontSize: 13, lineHeight: 18 }}>{e}</T>)}
      {list.length > kinds.length ? <T muted weight="bold" size={11}>{list.length}</T> : null}
    </Animated.View>
  );
}

/** Over the box while a message is being changed. */
export function EditingBar({ body, onCancel }: { body: string; onCancel: () => void }) {
  const { t, colors, rtl } = useSettings();
  return (
    <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6 }}>
      <Icon name="pencil" size={17} color={colors.muted} />
      <View style={{ flex: 1 }}><T weight="bold" size={12} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('editingMessage')}</T><T muted size={13} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{body}</T></View>
      <Press onPress={onCancel} hitSlop={10} accessibilityLabel={t('cancel')}><Icon name="close" size={20} color={colors.muted} /></Press>
    </View>
  );
}

/** Your own words can be changed for an hour. */
export const canEdit = (m: Msg) => m.mine && m.id > 0 && Boolean(m.body) && !m.media && !m.story && !/\/wave\?id=\d+\s*$/.test(m.body) && Date.now() - Date.parse(m.at) < 60 * 60e3;

/** What a long press offers, the same in a chat of two and in a group. */
export function messageItems(m: Msg, t: (k: any, v?: any) => string, on: { answer: () => void; edit: () => void; forward: () => void; hide: () => void; takeBack: () => void; copied: () => void; /** Kept with your starred ones, or not any more. */ star?: () => void; /** Who has read it (a group's). */ readers?: () => void; /** Words in another language. */ translate?: () => void; /** A sticker kept with yours. */ keep?: () => void }): MenuItem[] {
  return [
    { icon: 'arrow-undo-outline', label: t('reply'), onPress: on.answer },
    ...(canEdit(m) ? [{ icon: 'pencil-outline', label: t('editMessage'), onPress: on.edit }] : []),
    ...(m.body ? [{ icon: 'copy-outline', label: t('copy'), onPress: () => { require('expo-clipboard').setStringAsync(m.body).catch(() => {}); on.copied(); } }] : []),
    ...(m.body && on.translate ? [{ icon: 'language-outline', label: t('translateWord'), onPress: on.translate }] : []),
    ...(m.media?.kind === 'sticker' && m.media.path && on.keep ? [{ icon: 'happy-outline', label: t('addToStickers'), onPress: on.keep }] : []),
    ...(on.star ? [{ icon: m.starred ? 'star' : 'star-outline', label: t(m.starred ? 'unstarWord' : 'starWord'), onPress: on.star }] : []),
    ...(on.readers ? [{ icon: 'eye-outline', label: t('whoRead'), onPress: on.readers }] : []),
    ...(m.story || m.media?.once || m.media?.kind === 'poll' ? [] : [{ icon: 'arrow-redo-outline', label: t('forwardWord'), onPress: on.forward }]),
    { icon: 'trash-outline', label: t('deleteForMe'), onPress: on.hide },
    ...(m.mine ? [{ icon: 'arrow-back-circle-outline', label: t('unsend'), hint: t('unsendHint'), danger: true, onPress: on.takeBack }] : []),
  ] as MenuItem[];
}

export function PhotoBubble({ url, w, h, onOpen, onLong }: { url: string; w: number; h: number; onOpen: () => void; onLong: () => void }) {
  const { colors } = useSettings();
  const ratio = w && h ? Math.max(0.6, Math.min(1.8, h / w)) : 1.25;
  return (
    <Press onPress={onOpen} onLongPress={onLong} delayLongPress={350} scaleTo={0.98}>
      <Image source={{ uri: url }} style={{ width: 220, height: 220 * ratio, borderRadius: 16, backgroundColor: colors.raised }} contentFit="cover" transition={160} cachePolicy="memory-disk" />
    </Press>
  );
}

/** A video in a chat: its first picture with how long it is; a tap plays it big. */
export function VideoBubble({ m, onOpen, onLong }: { m: { url: string; poster?: string; w: number; h: number; seconds: number }; onOpen: () => void; onLong: () => void }) {
  const { colors, t } = useSettings(); const ratio = m.w && m.h ? Math.max(0.56, Math.min(1.7, m.h / m.w)) : 1.3;
  return (
    <Press onPress={onOpen} onLongPress={onLong} delayLongPress={350} scaleTo={0.98} accessibilityLabel={t('videoOne')} style={{ width: 220, height: 220 * ratio, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
      {m.poster ? <Image source={{ uri: m.poster }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" cachePolicy="memory-disk" /> : null}
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={26} color="#fff" /></View>
      {m.seconds ? <View style={{ position: 'absolute', right: 8, bottom: 8, paddingHorizontal: 7, height: 21, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center' }}><T weight="bold" size={11.5} style={{ color: '#fff' }}>{Math.floor(m.seconds / 60)}:{String(Math.round(m.seconds) % 60).padStart(2, '0')}</T></View> : null}
    </Press>
  );
}
export function FilmView({ url, onClose }: { url: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  if (!url) return null;
  return <Modal visible transparent={false} animationType="fade" onRequestClose={onClose}><View style={{ flex: 1, backgroundColor: '#000' }}><ChatFilm url={url} /><Press onPress={onClose} hitSlop={12} style={{ position: 'absolute', top: insets.top + 10, right: 16 }}><Icon name="close" size={30} color="#fff" /></Press></View></Modal>;
}
function ChatFilm({ url }: { url: string }) { const player = useVideoPlayer(url, (p) => { p.play(); }); return <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />; }

/** A photo on its own: pinch to look closer, pull it down to close. */
export function PhotoView({ url, onClose }: { url: string | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const y = useSharedValue(0); const x = useSharedValue(0); const k = useSharedValue(1); const from = useSharedValue(1); const fx = useSharedValue(0); const fy = useSharedValue(0);
  useEffect(() => { if (url) { y.value = 0; x.value = 0; k.value = 1; } }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  const pinch = Gesture.Pinch().onStart(() => { from.value = k.value; }).onUpdate((e) => { k.value = Math.max(0.8, Math.min(5, from.value * e.scale)); }).onEnd(() => { if (k.value < 1.05) { k.value = withSpring(1, settle); x.value = withSpring(0, settle); y.value = withSpring(0, settle); } });
  const pan = Gesture.Pan().onStart(() => { fx.value = x.value; fy.value = y.value; })
    .onUpdate((e) => { if (k.value > 1.05) { x.value = fx.value + e.translationX; y.value = fy.value + e.translationY; } else y.value = e.translationY; })
    .onEnd((e) => { if (k.value > 1.05) return; if (Math.abs(e.translationY) > 120 || Math.abs(e.velocityY) > 900) { y.value = withTiming(Math.sign(e.translationY || 1) * height, { duration: 180 }, () => { runOnJS(onClose)(); }); } else y.value = withSpring(0, settle); });
  const twice = Gesture.Tap().numberOfTaps(2).onEnd(() => { if (k.value > 1.05) { k.value = withSpring(1, settle); x.value = withSpring(0, settle); y.value = withSpring(0, settle); } else k.value = withSpring(2.4, settle); });
  const photo = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: k.value }] as const }));
  const back = useAnimatedStyle(() => ({ opacity: k.value > 1.05 ? 1 : interpolate(Math.abs(y.value), [0, 320], [1, 0.2], 'clamp') }));
  if (!url) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }, back]} />
        <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, twice)}><Animated.View collapsable={false} style={[{ flex: 1, justifyContent: 'center' }, photo]}><Image source={{ uri: url }} style={{ width, height: height * 0.86 }} contentFit="contain" cachePolicy="memory-disk" /></Animated.View></GestureDetector>
        <Press onPress={onClose} hitSlop={12} style={{ position: 'absolute', top: insets.top + 10, right: 16 }}><Icon name="close" size={30} color="#fff" /></Press>
      </GestureHandlerRootView>
    </Modal>
  );
}

// One voice note at a time in the whole chat; each gets its player the first time it's played.
let quietOther: (() => void) | null = null;
type VoiceProps = { url: string; seconds: number; seed: number; mine: boolean };
export function VoiceBubble(props: VoiceProps) {
  const [on, setOn] = useState(false);
  return on ? <PlayingVoice {...props} /> : <VoiceLook {...props} playing={false} part={0} left={props.seconds} onPlay={() => setOn(true)} />;
}
function VoiceLook({ seed, mine, playing, part, left, speed, onPlay, onSpeed }: Pick<VoiceProps, 'seed' | 'mine'> & { playing: boolean; part: number; left: number; speed?: number; onPlay: () => void; onSpeed?: () => void }) {
  const { colors } = useSettings();
  const ink = mine ? colors.mineText : colors.text;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 190 }}>
      <Press onPress={onPlay} hitSlop={8}><Icon name={playing ? 'pause' : 'play'} size={24} color={ink} /></Press>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, flex: 1 }}>
        {Array.from({ length: 26 }, (_, i) => <View key={i} style={{ width: 2.5, height: 5 + ((i * 7 + seed * 5) % 17), borderRadius: 2, backgroundColor: ink, opacity: part > i / 26 ? 1 : 0.35 }} />)}
      </View>
      {onSpeed ? <Press onPress={onSpeed} hitSlop={8}><T weight="bold" size={12} style={{ color: ink }}>{speed}x</T></Press> : null}
      <T size={12} style={{ color: ink, opacity: 0.7 }}>{clock(left)}</T>
    </View>
  );
}
function PlayingVoice({ url, seconds, seed, mine }: VoiceProps) {
  const player = useAudioPlayer({ uri: url });
  const status = useAudioPlayerStatus(player);
  const [open, setOpen] = useState(true); const [fast, setFast] = useState(1);
  const stop = () => { try { player.pause(); } catch { /* gone */ } setOpen(false); };
  const stopRef = useRef(stop); stopRef.current = stop;
  const quiet = useRef(() => stopRef.current()).current;
  const start = () => { stopChatSong(); try { if (quietOther && quietOther !== quiet) quietOther(); quietOther = quiet; (player as any).setPlaybackRate?.(fast); player.play(); setOpen(true); } catch { /* gone */ } };
  useEffect(() => { start(); return () => { if (quietOther === quiet) quietOther = null; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (status.didJustFinish) { stop(); try { player.seekTo(0); } catch { /* gone */ } } }, [status.didJustFinish]); // eslint-disable-line react-hooks/exhaustive-deps
  const speed = () => { const n = fast === 1 ? 1.5 : fast === 1.5 ? 2 : 1; setFast(n); try { (player as any).setPlaybackRate?.(n); } catch { /* gone */ } };
  return <VoiceLook seed={seed} mine={mine} playing={Boolean(status.playing)} part={seconds ? Math.min(1, (status.currentTime || 0) / seconds) : 0} left={open ? Math.max(0, seconds - (status.currentTime || 0)) : seconds} speed={fast} onSpeed={open ? speed : undefined} onPlay={() => (status.playing ? stop() : start())} />;
}

/** Recording a voice note, in place of the box to write in. */
export function RecordingBar({ seconds, onCancel, onSend }: { seconds: number; onCancel: () => void; onSend: () => void }) {
  const { t, colors } = useSettings();
  const on = useSharedValue(1);
  useEffect(() => { on.value = withTiming(Math.floor(seconds * 2) % 2 ? 0.25 : 1, { duration: 300 }); }, [Math.floor(seconds * 2)]); // eslint-disable-line react-hooks/exhaustive-deps
  const dot = useAnimatedStyle(() => ({ opacity: on.value }));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 44 }}>
      <Press onPress={onCancel} hitSlop={8} accessibilityLabel={t('delete')}><Icon name="trash-outline" size={24} color={colors.red} /></Press>
      <Glass radius={22} style={{ flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
        <Animated.View style={[{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand }, dot]} />
        <T weight="bold" size={15}>{clock(seconds)}</T><T muted size={13} style={{ flex: 1 }}>{t('recordingWord')}</T>
      </Glass>
      <Press onPress={onSend} hitSlop={8} accessibilityLabel={t('sendWord')}><Icon name="arrow-up-circle" size={42} /></Press>
    </View>
  );
}
