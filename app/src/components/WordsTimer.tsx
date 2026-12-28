// Timing a song's words: it plays, and a tap as each line starts puts its time on it.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { stopChatSong } from '../lib/chatSong';
import { clock, usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { backTo, before, linesOf, tapped, written, type Line } from '../lib/timeWords';
import { Icon, Press, T } from './ui';

type Props = { title: string; audio: string; text: string; onDone: (text: string) => Promise<boolean>; onClose: () => void };
export function WordsTimer({ open, ...props }: Props & { open: boolean }) {
  return <Modal visible={open} animationType="slide" onRequestClose={props.onClose}>{open ? <Timer {...props} /> : null}</Modal>;
}

function Timer({ title, audio, text, onDone, onClose }: Props) {
  const { t, colors, rtl } = useSettings(); const insets = useSafeAreaInsets(); const main = usePlayer();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const start = rtl ? 'right' as const : 'left' as const;
  const [lines, setLines] = useState<Line[]>(() => backTo(linesOf(text), 0));
  const [on, setOn] = useState(false); const [at, setAt] = useState(0); const [long, setLong] = useState(0); const [busy, setBusy] = useState(false);
  const song = useRef<AudioPlayer | null>(null); const list = useRef<ScrollViewInstance>(null); const tops = useRef<number[]>([]); const tall = useRef(0);
  const next = lines.findIndex((l) => l.at === null); const done = lines.length > 0 && next < 0; const begun = lines[0]?.at !== null;

  useEffect(() => {
    stopChatSong(); if (main.playing) main.toggle();
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    const p = createAudioPlayer({ uri: audio }, { updateInterval: 200 }); song.current = p;
    const sub = p.addListener('playbackStatusUpdate', (s: any) => { setAt(Number(s.currentTime) || 0); if (s.duration > 0) setLong(Number(s.duration)); setOn(Boolean(s.playing) && !s.didJustFinish); });
    return () => { sub.remove(); song.current = null; try { p.pause(); p.remove(); } catch { /* gone */ } };
  }, [audio]); // eslint-disable-line react-hooks/exhaustive-deps
  // The line to come stays in the middle.
  useEffect(() => { const i = next < 0 ? lines.length - 1 : next; list.current?.scrollTo({ y: Math.max(0, (tops.current[i] || 0) - tall.current / 2 + 30), animated: true }); }, [next]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = async (to?: number) => {
    const p = song.current; if (!p) return;
    const end = long > 0 && p.currentTime >= long - 0.3;
    if (to !== undefined || end) await p.seekTo(to ?? 0).catch(() => {});
    p.play(); setOn(true);
  };
  const toggle = () => { if (on) { song.current?.pause(); setOn(false); } else go(); };
  const tap = () => { if (!on) { go(); return; } if (next >= 0) { const now = song.current?.currentTime || 0; setLines((l) => tapped(l, next, now)); } };
  const back = (i: number) => { if (i < 0 || (next >= 0 && i > next)) return; const to = before(lines, i); setLines((l) => backTo(l, i)); go(i ? to : 0); };
  const leave = () => {
    if (!begun) { onClose(); return; }
    Alert.alert(t('discardAsk'), undefined, [{ text: t('cancel'), style: 'cancel' }, { text: t('discardWord'), onPress: onClose }]);
  };
  const save = async () => { if (!done || busy) return; song.current?.pause(); setBusy(true); const ok = await onDone(written(lines)); setBusy(false); if (ok) onClose(); };
  const round = { width: 52, height: 52, borderRadius: 26, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: colors.raised };

  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 8 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', height: 44, paddingHorizontal: 16, gap: 12 }}>
        <Press onPress={leave} hitSlop={10} style={{ minWidth: 56 }}><T size={16}>{t('cancel')}</T></Press>
        <T weight="bold" size={16} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{title}</T>
        <Press onPress={save} disabled={!done || busy} hitSlop={10} style={{ minWidth: 56, alignItems: rtl ? 'flex-start' : 'flex-end' }}>
          {busy ? <ActivityIndicator size="small" color={colors.text} /> : <T weight="bold" size={16} style={{ opacity: done ? 1 : 0.35 }}>{t('save')}</T>}
        </Press>
      </View>
      <ScrollView ref={list} onLayout={(e) => { tall.current = e.nativeEvent.layout.height; }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 20 }}>
        {lines.map((l, i) => (
          <Press key={i} onPress={() => back(i)} disabled={l.at === null} onLayout={(e: any) => { tops.current[i] = e.nativeEvent.layout.y; }} scaleTo={0.99}
            style={{ flexDirection: dir, alignItems: 'center', gap: 14, minHeight: 50, paddingVertical: 8 }}>
            <T size={13} muted style={{ width: 42, textAlign: start, fontVariant: ['tabular-nums'] } as any}>{l.at === null ? '' : clock(l.at)}</T>
            <T weight={i === next ? 'bold' : 'medium'} size={i === next ? 21 : 17} style={{ flex: 1, textAlign: start, writingDirection: 'auto', color: i === next ? colors.text : colors.muted } as any}>{l.text}</T>
          </Press>
        ))}
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 14, gap: 12, borderTopWidth: 1, borderTopColor: colors.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <T size={12} muted style={{ width: 38, fontVariant: ['tabular-nums'] } as any}>{clock(at)}</T>
          <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.line, overflow: 'hidden' }}><View style={{ width: `${long ? Math.min(100, (100 * at) / long) : 0}%`, height: 3, backgroundColor: colors.text }} /></View>
          <T size={12} muted style={{ width: 38, textAlign: 'right', fontVariant: ['tabular-nums'] } as any}>{clock(long)}</T>
        </View>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <Press onPress={toggle} accessibilityLabel={t(on ? 'pause' : 'play')} style={round}><Icon name={on ? 'pause' : 'play'} size={22} color={colors.text} /></Press>
          <Press onPress={() => back((next < 0 ? lines.length : next) - 1)} disabled={!begun} accessibilityLabel={t('undo')} style={[round, { opacity: begun ? 1 : 0.35 }]}><Icon name={rtl ? 'arrow-redo' : 'arrow-undo'} size={21} color={colors.text} /></Press>
          <Press onPress={done ? save : tap} disabled={busy} scaleTo={0.97} style={{ flex: 1, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.solid }}>
            <T weight="bold" size={17} style={{ color: colors.solidText }}>{t(done ? 'save' : on ? 'tapLine' : 'play')}</T>
          </Press>
        </View>
      </View>
    </View>
  );
}

/** Under the box the words are pasted in. */
export function TimeWords(props: Omit<Props, 'onClose'>) {
  const { t, colors, rtl } = useSettings(); const [open, setOpen] = useState(false);
  if (!props.audio || linesOf(props.text).length < 3) return null;
  return (
    <>
      <Press onPress={() => setOpen(true)} scaleTo={0.98} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.faint }}>
        <Icon name="timer-outline" size={19} color={colors.text} /><T weight="bold" size={15}>{t('timeWords')}</T>
      </Press>
      <WordsTimer open={open} {...props} onClose={() => setOpen(false)} />
    </>
  );
}
