// A voice recorded over a wave, like TikTok's voiceover: the panel that records it while the wave plays (its own
// sound off, so only you are heard), and the player that keeps it in step with the wave when it's watched.
import { useQuietAway } from '../lib/awake';
import { requestRecordingPermissionsAsync, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { clock } from '../lib/waves';
import type { Edits } from './WaveLook';
import { toast } from './WaveSheets';
import { Icon, Press, T } from './ui';

export type Voice = NonNullable<Edits['voice']>;
/** Your voice changed: played slower and lower, or faster and higher. */
export const EFFECTS: Record<string, number> = { deep: 0.82, giant: 0.66, high: 1.28, tiny: 1.6 };

/** Plays the voice in step: `at` is where the wave is (seconds); photos have no clock of their own, so it keeps one. */
export function WaveVoice({ voice, on, at }: { voice: Voice; on: boolean; at?: number }) {
  const player = useAudioPlayer({ uri: voice.uri || voice.url || '' });
  const own = useRef(0); const rate = EFFECTS[voice.effect || ''] || 1;
  useQuietAway(player);
  useEffect(() => { try { (player as any).shouldCorrectPitch = rate === 1; (player as any).setPlaybackRate?.(rate); } catch { /* older player */ } }, [player, rate]);
  const step = (now: number) => {
    try {
      const v = (now - voice.from) * rate;
      if (on && v >= 0 && v < voice.seconds - 0.05) {
        player.volume = voice.volume;
        if (!player.playing) { player.seekTo(v); player.play(); if (rate !== 1) (player as any).setPlaybackRate?.(rate); } else if (Math.abs((player.currentTime || 0) - v) > 0.45) player.seekTo(v);
      } else if (player.playing) player.pause();
    } catch { /* the player is going away */ }
  };
  useEffect(() => { if (at !== undefined) step(at); }, [at, on, voice.volume]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (at !== undefined) return;
    if (!on) { step(own.current); return; }
    const id = setInterval(() => { own.current += 0.25; step(own.current); }, 250);
    return () => clearInterval(id);
  }, [on, at === undefined]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export function VoicePanel({ length, at, value, onChange, onRecord, onSeek, canPlace }: {
  length: number; /** Where the wave is now. */ at: number; value?: Voice; onChange: (v: Voice | undefined) => void;
  /** The wave goes quiet and plays while recording. */ onRecord: (on: boolean) => void; onSeek: (s: number) => void; /** A video: it can start anywhere in it. */ canPlace: boolean;
}) {
  const { t, rtl, colors } = useSettings();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [since, setSince] = useState<number | null>(null);
  const [sec, setSec] = useState(0);
  const from = useRef(0); const going = useRef(false); const width = useRef(1);
  const beat = useSharedValue(1);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: beat.value }], opacity: 1.6 - beat.value }));
  const start = async () => {
    if (going.current) return; going.current = true;
    try {
      if (!(await requestRecordingPermissionsAsync()).granted) { toast(t('micAccess')); going.current = false; return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      from.current = canPlace && at < length - 1 ? Math.round(at * 10) / 10 : 0;
      onChange(undefined); onSeek(from.current); onRecord(true);
      recorder.record(); setSec(0); setSince(Date.now());
      beat.value = withRepeat(withSequence(withTiming(1.35, { duration: 700 }), withTiming(1, { duration: 700 })), -1);
    } catch (e: any) { toast(e?.message || t('somethingWrong')); onRecord(false); setSince(null); going.current = false; }
  };
  const stop = async (keep = true) => {
    if (since === null) return;
    const seconds = Math.min(length - from.current, (Date.now() - since) / 1000);
    setSince(null); beat.value = withTiming(1); going.current = false;
    try { await recorder.stop(); } catch { /* already */ }
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    onRecord(false);
    if (keep && recorder.uri && seconds > 0.6) { onChange({ uri: recorder.uri, from: from.current, seconds: Math.round(seconds * 10) / 10, volume: 1 }); onSeek(from.current); }
  };
  const latest = useRef(stop); latest.current = stop;
  useEffect(() => { if (since === null) return; const id = setInterval(() => { const s = (Date.now() - since) / 1000; setSec(s); if (s >= length - from.current) latest.current(); }, 100); return () => clearInterval(id); }, [since, length]);
  useEffect(() => () => { latest.current(false); }, []);
  const part = (s: number) => `${Math.max(0, Math.min(1, s / Math.max(0.1, length))) * 100}%` as any;
  const recording = since !== null;
  const shown = recording ? { from: from.current, seconds: sec } : value;
  return (
    <View style={{ paddingHorizontal: 16, gap: 12, alignItems: 'center' }}>
      <View onLayout={(e) => { width.current = e.nativeEvent.layout.width || 1; }} style={{ alignSelf: 'stretch', height: 34, justifyContent: 'center' }}
        onStartShouldSetResponder={() => canPlace && !recording} onMoveShouldSetResponder={() => canPlace && !recording}
        onResponderGrant={(e) => onSeek((e.nativeEvent.locationX / width.current) * length)} onResponderMove={(e) => onSeek(Math.max(0, Math.min(1, e.nativeEvent.locationX / width.current)) * length)}>
        <View pointerEvents="none" style={{ height: 22, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
          {shown ? <View style={{ position: 'absolute', top: 0, bottom: 0, left: part(shown.from), width: part(shown.seconds), backgroundColor: colors.over }} /> : null}
        </View>
        {canPlace ? <View pointerEvents="none" style={{ position: 'absolute', left: part(recording ? from.current + sec : at), marginLeft: -1.5, width: 3, height: 34, borderRadius: 2, backgroundColor: '#fff' }} /> : null}
      </View>
      <T size={13} style={{ color: 'rgba(255,255,255,0.85)', textAlign: 'center' }}>{recording ? clock(sec) + ' / ' + clock(length - from.current) : value ? t('voiceAdded', { n: clock(value.seconds) }) : t(canPlace ? 'voiceHint' : 'voiceHintPhotos')}</T>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 34 }}>
        <View style={{ width: 44 }} />
        <Press onPress={() => (recording ? stop() : start())} haptic accessibilityLabel={t('voiceOver')} style={{ width: 66, height: 66, alignItems: 'center', justifyContent: 'center' }}>
          {recording ? <Animated.View style={[{ position: 'absolute', width: 62, height: 62, borderRadius: 31, backgroundColor: colors.over }, ring]} /> : null}
          <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.over, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Icon name={recording ? 'stop' : 'mic'} size={26} color={colors.overText} /></View>
        </Press>
        {value && !recording ? <Press onPress={() => onChange(undefined)} hitSlop={8} accessibilityLabel={t('delete')} style={{ width: 44, alignItems: 'center' }}><Icon name="trash-outline" size={24} color="#fff" /></Press> : <View style={{ width: 44 }} />}
      </View>
      {value && !recording ? <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 7 }}>{([['', 'voiceNormal'], ['deep', 'voiceDeep'], ['giant', 'voiceGiant'], ['high', 'voiceHigh'], ['tiny', 'voiceTiny']] as [any, any][]).map(([k, l]) => { const on = (value.effect || '') === k; return <Press key={k} onPress={() => { onChange({ ...value, effect: k || undefined }); onSeek(value.from); }} style={{ height: 32, paddingHorizontal: 13, borderRadius: 16, backgroundColor: on ? '#fff' : 'rgba(255,255,255,0.18)', justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: on ? '#000' : '#fff' }}>{t(l)}</T></Press>; })}</View> : null}
    </View>
  );
}
