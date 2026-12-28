// Where a message is written: the camera, the words, photos, stickers, the rest and a voice note, all in one bar. While something
// is written, the send button takes the place of the four. The mic is held: slid sideways it's left, slid up it stays by itself.
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, TextInput, View, type TextInputProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { stopChatSong } from '../lib/chatSong';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { warmVoice } from '../lib/voiceClean';
import { VOICE } from '../lib/voiceTake';
import { useHush } from '../lib/voiceQuiet';
import { cameraReady } from '../lib/waveDraft';
import { clock } from '../lib/waves';
import { quietVoices } from './MessageParts';
import { Icon, Press, T } from './ui';
import { toast } from './WaveSheets';

const TALL = 52, LONGEST = 180, AWAY = 110, UP = 70, BARS = 26;
const buzz = () => { if (Platform.OS !== 'web') require('../lib/haptics').impactAsync(require('../lib/haptics').ImpactFeedbackStyle.Medium).catch(() => {}); };

export function ChatBar({ box, value, onChange, ready, editing, onSend, onCamera, onVoice, onTalk, onPhotos, onStickers, onMore }: { /** A voice note is being recorded, or was. */ onTalk?: (on: boolean) => void;
  box: React.RefObject<any>; value: string; onChange: TextInputProps['onChangeText']; /** There is something to send. */ ready: boolean; editing: boolean;
  onSend: () => void; onCamera: () => void; onVoice: (f: { uri: string; seconds: number }) => void; onPhotos: () => void; onStickers: () => void; onMore: () => void;
}) {
  const { t, rtl, colors, font } = useSettings(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const player = usePlayer(); const out = rtl ? 1 : -1;
  const recorder = useAudioRecorder({ ...VOICE, isMeteringEnabled: true });
  const [since, setSince] = useState<number | null>(null); const [locked, setLocked] = useState(false); const [seconds, setSeconds] = useState(0); const [levels, setLevels] = useState<number[]>([]);
  useHush(since !== null);
  const x = useSharedValue(0); const y = useSharedValue(0); const held = useSharedValue(0); const over = useSharedValue(false);
  /** What to do as soon as it has begun: the finger can be gone before the phone is ready to record. */ const then = useRef<'' | 'keep' | 'leave'>(''); const busy = useRef(false); const began = useRef<number | null>(null);
  const begin = async (lock: boolean) => {
    if (busy.current || began.current) return; busy.current = true; then.current = ''; setLocked(lock);
    try {
      const had = Date.now(); if (!(await requestRecordingPermissionsAsync()).granted) { toast(t('micAccess')); held.value = withTiming(0); return; }
      // The question came up in between: the finger isn't there any more.
      if (!lock && then.current && Date.now() - had > 400) { held.value = withTiming(0); return; }
      stopChatSong(); quietVoices(); if (player.playing) player.toggle(); warmVoice();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync(); recorder.record(); buzz(); began.current = Date.now(); setSeconds(0); setLevels([]); setSince(began.current);
    } catch (problem: any) { toast(problem?.message || t('somethingWrong')); held.value = withTiming(0); } finally { busy.current = false; }
    if (then.current) finish(then.current === 'keep');
  };
  const finish = async (keep: boolean) => {
    if (busy.current && !began.current) { then.current = keep ? 'keep' : 'leave'; return; }
    if (!began.current) return;
    const long = (Date.now() - began.current) / 1000; began.current = null; setSince(null); setLocked(false); held.value = withTiming(0, { duration: 140 }); x.value = withTiming(0); y.value = withTiming(0); if (!keep) buzz();
    try { await recorder.stop(); } catch { /* not recording */ }
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    if (keep && recorder.uri && long > 0.8) onVoice({ uri: recorder.uri, seconds: Math.min(LONGEST, Math.round(long * 10) / 10) });
  };
  const end = useRef(finish); end.current = finish; const start = useRef(begin); start.current = begin;
  const jsStart = (lock: boolean) => { start.current(lock); }; const jsEnd = (keep: boolean) => { end.current(keep); }; const jsLock = () => { buzz(); setLocked(true); };
  useEffect(() => {
    if (since === null) return;
    const every = setInterval(() => {
      const s = (Date.now() - since) / 1000; setSeconds(s); if (s >= LONGEST) end.current(true);
      let db: number | undefined; try { db = recorder.getStatus().metering; } catch { /* not told */ }
      setLevels((l) => [...l, db === undefined ? 0.16 : Math.max(0.1, Math.min(1, (db + 48) / 42))].slice(-BARS));
    }, 110);
    return () => clearInterval(every);
  }, [since]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving the chat while recording leaves the note.
  useEffect(() => () => { if (began.current) end.current(false); }, []);

  // Made once: remade while the finger is down (the time moves ten times a second), it would lose the finger.
  const hold = useMemo(() => { const pan = Gesture.Pan().activateAfterLongPress(170).shouldCancelWhenOutside(false)
    .onStart(() => { over.value = false; x.value = 0; y.value = 0; held.value = withTiming(1, { duration: 140 }); runOnJS(jsStart)(false); })
    .onUpdate((e) => {
      if (over.value) return;
      x.value = Math.max(0, e.translationX * out); y.value = Math.max(0, -e.translationY);
      if (x.value > AWAY) { over.value = true; held.value = withTiming(0, { duration: 140 }); runOnJS(jsEnd)(false); }
      else if (y.value > UP && y.value > x.value) { over.value = true; held.value = withTiming(0, { duration: 140 }); runOnJS(jsLock)(); }
    })
    .onFinalize((_e, ok) => { if (!over.value && held.value > 0) { over.value = true; held.value = withTiming(0, { duration: 140 }); runOnJS(jsEnd)(ok); } });
  const tap = Gesture.Tap().maxDuration(170).onEnd((_e, ok) => { if (ok) runOnJS(jsStart)(true); }); return Gesture.Race(pan, tap); }, [out]); // eslint-disable-line react-hooks/exhaustive-deps
  const big = useAnimatedStyle(() => ({ opacity: held.value, transform: [{ translateX: x.value * out * 0.6 }, { scale: 0.7 + 0.3 * held.value }] as const }));
  const lock = useAnimatedStyle(() => ({ opacity: held.value * interpolate(x.value, [0, AWAY * 0.7], [1, 0], 'clamp'), transform: [{ translateY: 10 * (1 - held.value) - y.value * 0.25 }] }));
  const slide = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [0, AWAY], [1, 0.2], 'clamp'), transform: [{ translateX: x.value * out * 0.5 }] }));
  const beat = useSharedValue(1); useEffect(() => { beat.value = since === null ? 1 : withRepeat(withTiming(0.25, { duration: 620 }), -1, true); }, [since]); // eslint-disable-line react-hooks/exhaustive-deps
  const dot = useAnimatedStyle(() => ({ opacity: beat.value }));
  const tool = (icon: any, label: string, on: () => void) => <Press key={label} onPress={on} scaleTo={0.86} hitSlop={{ top: 6, bottom: 6 }} accessibilityLabel={label} style={{ width: 38, height: 42, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={25} /></Press>;
  const round = { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.solid, alignItems: 'center' as const, justifyContent: 'center' as const }; const far = (n: number) => (rtl ? { left: n } : { right: n });
  const talking = since !== null; useEffect(() => { onTalk?.(talking); }, [talking]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View>
      <View style={{ flexDirection: dir, alignItems: 'flex-end', gap: 3, minHeight: TALL, borderRadius: TALL / 2, backgroundColor: colors.raised, padding: 5 }}>
        {talking ? (
          <View style={{ flex: 1, height: 42, flexDirection: dir, alignItems: 'center', gap: 11, paddingHorizontal: locked ? 4 : 12 }}>
            {locked ? <Press onPress={() => finish(false)} hitSlop={8} accessibilityLabel={t('delete')} style={{ width: 34, height: 42, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-trash" size={24} /></Press> : null}
            <Animated.View style={[{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.red }, dot]} />
            <T weight="semi" size={16} maxFontSizeMultiplier={1.2} style={{ fontVariant: ['tabular-nums'] }}>{clock(seconds)}</T>
            <View style={{ flex: 1, height: 28, flexDirection: dir, alignItems: 'center', gap: 2.5, overflow: 'hidden' }}>{levels.map((v, i) => <View key={i} style={{ width: 3, height: Math.max(3, 28 * v), borderRadius: 2, backgroundColor: colors.text }} />)}</View>
            {locked ? null : <Animated.View style={[{ flexDirection: dir, alignItems: 'center', gap: 3, marginHorizontal: 14 }, slide]}><Icon name="chevron-back" flip size={15} color={colors.muted} /><T muted size={14} maxFontSizeMultiplier={1.2}>{t('cancel')}</T></Animated.View>}
          </View>
        ) : (
          <>
            <Press onPress={onCamera} scaleTo={0.9} accessibilityLabel={t('cameraWord')} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}><Icon name={cameraReady ? 'camera-outline' : 'images-outline'} size={25} /></Press>
            <TextInput ref={box} value={value} onChangeText={onChange} placeholder={t('messageWord')} placeholderTextColor={colors.muted} multiline {...(Platform.OS === 'web' ? { rows: 1 } : {})} maxLength={1000}
              style={{ flex: 1, minHeight: 42, maxHeight: 132, paddingHorizontal: 3, paddingTop: 10, paddingBottom: 10, color: colors.text, ...font.regular, fontSize: 16.5, writingDirection: value ? 'auto' : rtl ? 'rtl' : 'ltr', textAlign: value ? 'auto' : rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
            {ready ? null : <>{tool('image-outline', t('photosWord'), onPhotos)}{tool('w-sticker', t('stickersWord'), onStickers)}{tool('w-plus', t('more'), onMore)}</>}
          </>
        )}
        {ready && !talking ? <Press onPress={onSend} hitSlop={8} accessibilityLabel={t('sendWord')} style={round}><Icon name={editing ? 'w-check-b' : 'w-send'} size={22} color={colors.solidText} /></Press>
          : talking && locked ? <Press onPress={() => finish(true)} hitSlop={8} accessibilityLabel={t('sendWord')} style={round}><Icon name="w-send" size={22} color={colors.solidText} /></Press>
          : <GestureDetector gesture={hold} touchAction="none"><View collapsable={false}>{/* A browser follows the finger past the edge only when the held view itself isn't called a button. */}<View accessible accessibilityRole="button" accessibilityLabel={t('voiceNoteWord')} onAccessibilityTap={() => begin(true)} style={round}><Icon name="w-mic" size={23} color={colors.solidText} /></View></View></GestureDetector>}
      </View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', ...far(5), bottom: TALL + 22, width: 42, height: 104, borderRadius: 21, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, paddingBottom: 11 }, lock]}><Icon name="w-lock" size={22} /><View style={{ opacity: 0.55 }}><Icon name="chevron-up" size={17} /></View></Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', ...far(-7), bottom: -12, width: 76, height: 76, borderRadius: 38, backgroundColor: colors.dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.12)', alignItems: 'center', justifyContent: 'center' }, big]}><View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-mic" size={29} color={colors.solidText} /></View></Animated.View>
    </View>
  );
}
