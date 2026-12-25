// What's said in the video, written before it's posted: the sound is taken out of the file, sent on its own and comes
// back as lines with their times. Any line can be put right, taken out, or tapped to hear it.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { hearVideo } from '../lib/hearVideo';
import { useSettings } from '../lib/settings';
import { clock, type Said } from '../lib/waves';
import { MenuSheet } from './WaveSheets';
import { W } from './EditorSheets';
import { Icon, Press, T } from './ui';

const LANGS: [string, string][] = [['', ''], ['ar', 'العربية'], ['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['tr', 'Türkçe'], ['ur', 'اردو'], ['hi', 'हिन्दी'], ['id', 'Indonesia'], ['fa', 'فارسی'], ['de', 'Deutsch'], ['pt', 'Português'], ['ko', '한국어'], ['ja', '日本語']];

/** The line said at a moment (kept a little after its last word). */
export function lineAt(lines: Said[], at: number): Said | undefined {
  let line: Said | undefined; for (const l of lines) { if (l.f > at + 0.05) break; line = l; }
  return line && at <= line.t + 0.7 ? line : undefined;
}
/** How it looks on the picture. */
export function CaptionLine({ lines, at, bottom }: { lines: Said[]; at: number; bottom: number }) {
  const line = lineAt(lines, at); if (!line) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 60, right: 60, bottom, alignItems: 'center' }}><View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.62)' }}><T weight="bold" size={16} style={{ color: '#fff', textAlign: 'center', lineHeight: 24, writingDirection: 'auto' as any }}>{line.w}</T></View></View>;
}

export function CaptionsPanel({ top, files, start, at, total, playing, onPlay, onSeek, onLines, onDone, onClose }: { /** Where the panel begins, under the small picture. */ top: number; /** What it's made of, and where each begins. */ files: { uri: string; from: number; seconds: number }[]; start: Said[]; at: number; total: number; playing: boolean; onPlay: () => void; /** To a moment of the video's own file. */ onSeek: (src: number) => void; /** As they are now, for the picture. */ onLines: (lines: Said[]) => void; onDone: (lines: Said[]) => void; onClose: () => void }) {
  const { t, rtl, font } = useSettings(); const { token } = useAccount(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [lines, setLines] = useState<Said[]>(start); const [lang, setLang] = useState(''); const [pick, setPick] = useState(false); const [asking, setAsking] = useState(false);
  const [part, setPart] = useState(0); const [busy, setBusy] = useState(!start.length); const [said, setSaid] = useState('');
  // One file after another; one with nothing in it (or no sound) doesn't stop the rest.
  const trip = useRef(0); const stop = useRef<null | (() => void)>(null);
  const hear = (l: string) => {
    const mine = ++trip.current; stop.current?.(); setBusy(true); setSaid(''); setPart(0);
    const all = async () => {
      const got: Said[] = []; let wrong: any = null; let heard = 0;
      for (const [i, f] of files.entries()) {
        if (trip.current !== mine) return got;
        const job = hearVideo(f.uri, l, token, (p) => { if (trip.current === mine) setPart((v) => Math.max(v, (i + p) / files.length)); }); stop.current = job.stop;
        try { got.push(...(await job.done).filter((x) => x.f < f.seconds).map((x) => ({ ...x, f: x.f + f.from, t: Math.min(x.t, f.seconds) + f.from }))); heard++; } catch (e) { wrong = e; }
      }
      if (!heard && wrong) throw wrong; return got;
    };
    all().then((list) => { if (trip.current !== mine) return; setLines(list); setSaid(list.length ? '' : t('noTalkFound')); }).catch((e: any) => { if (trip.current === mine) setSaid(e?.message || t('somethingWrong')); }).finally(() => { if (trip.current === mine) { setBusy(false); setAsking(false); } });
  };
  useEffect(() => { if (!start.length) hear(''); return () => { trip.current++; stop.current?.(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onLines(lines); }, [lines]); // eslint-disable-line react-hooks/exhaustive-deps
  // While it's being written the number goes on slowly by itself, never to the end before it's there.
  useEffect(() => { if (!busy) return; const id = setInterval(() => setPart((v) => (v >= 0.25 && v < 0.94 ? v + (0.96 - v) * 0.035 : v)), 250); return () => clearInterval(id); }, [busy]);
  const leave = () => { if (busy) setAsking(true); else onClose(); };
  const word = LANGS.find((x) => x[0] === lang)?.[1] || t('detectLanguage');
  return (
    <>
      <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={{ position: 'absolute', top: top - 38, left: 0, right: 0, height: 36, justifyContent: 'center' }}>
        <T size={13} style={{ position: 'absolute', left: 16, color: '#8e8e92' }}><T size={13} style={{ color: '#fff' }}>{clock(at).padStart(5, '0')}</T>{'/' + clock(total).padStart(5, '0')}</T>
        <Press onPress={onPlay} hitSlop={12} accessibilityLabel={t(playing ? 'pause' : 'play')} style={{ alignSelf: 'center' }}><Icon name={playing ? 'pause' : 'play'} size={21} color="#fff" /></Press>
      </Animated.View>
      <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={{ position: 'absolute', top, left: 0, right: 0, bottom: 0, borderTopLeftRadius: 12, borderTopRightRadius: 12, backgroundColor: '#1f1f1f' }}>
        <View style={{ height: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15 }}>
          <Press onPress={() => setPick(true)} disabled={busy} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Icon name="language" size={19} color="#fff" /><W size={15}>{word}</W><Icon name="chevron-forward" size={15} color="#fff" /></Press>
          <View style={{ flex: 1 }} />
          <Press onPress={() => (busy ? setAsking(true) : onDone(lines.map((l) => ({ ...l, w: l.w.trim() })).filter((l) => l.w)))} hitSlop={12} accessibilityLabel={t('done')}><Icon name="checkmark" size={27} color="#fff" /></Press>
        </View>
        {busy ? (
          <View style={{ alignItems: 'center', gap: 8, marginTop: 104 }}><ActivityIndicator color="#fff" /><W size={15}>{t('hearingWords', { n: Math.round(part * 100) })}</W><T size={13} style={{ color: '#8e8e92' }}>{t(part < 0.27 ? 'detectingLanguage' : 'writingCaptions')}</T></View>
        ) : said || !lines.length ? (
          <View style={{ alignItems: 'center', gap: 16, marginTop: 96, paddingHorizontal: 30 }}><W size={15} lines={3} style={{ textAlign: 'center', lineHeight: 23 }}>{said || t('noTalkFound')}</W><Press onPress={() => hear(lang)} style={{ height: 40, paddingHorizontal: 22, borderRadius: 20, backgroundColor: '#3a3a3c', justifyContent: 'center' }}><W size={14.5}>{t('tryAgainWord')}</W></Press></View>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 60 }}>
            {lines.map((l, i) => { const on = lineAt(lines, at) === l; return (
              <View key={l.f + '-' + i} style={{ flexDirection: dir, alignItems: 'center', gap: 11, borderBottomWidth: 0.5, borderColor: 'rgba(255,255,255,0.09)' }}>
                <Pressable onPress={() => onSeek(l.f)} hitSlop={6}><T size={12.5} style={{ width: 38, textAlign: 'center', color: on ? '#fff' : '#8e8e92' }}>{clock(l.f)}</T></Pressable>
                <TextInput value={l.w} onFocus={() => onSeek(l.f)} onChangeText={(w) => setLines((all) => all.map((x, k) => (k === i ? { ...x, w } : x)))} maxLength={120} style={[{ flex: 1, height: 50, color: '#fff', fontFamily: on ? font.bold : font.medium, fontSize: 15.5, textAlign: rtl ? 'right' : 'left' }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]} />
                <Press onPress={() => setLines((all) => all.filter((_, k) => k !== i))} hitSlop={10} accessibilityLabel={t('delete')}><Icon name="close" size={19} color="#8e8e92" /></Press>
              </View>
            ); })}
          </ScrollView>
        )}
      </Animated.View>
      <Press onPress={leave} hitSlop={12} accessibilityLabel={t('back')} style={{ position: 'absolute', top: top - 353, left: 8, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" size={27} color="#fff" /></Press>
      {asking ? (
        <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 294, borderRadius: 14, overflow: 'hidden', backgroundColor: '#2c2c2e' }}>
            <View style={{ height: 56, alignItems: 'center', justifyContent: 'center' }}><W size={16}>{t('stopHearing')}</W></View>
            <View style={{ flexDirection: 'row', borderTopWidth: 0.5, borderColor: 'rgba(255,255,255,0.16)' }}>
              <Press onPress={() => setAsking(false)} style={{ flex: 1, height: 47, alignItems: 'center', justifyContent: 'center', borderRightWidth: 0.5, borderColor: 'rgba(255,255,255,0.16)' }}><W size={16}>{t('cancel')}</W></Press>
              <Press onPress={onClose} style={{ flex: 1, height: 47, alignItems: 'center', justifyContent: 'center' }}><W size={16}>{t('stopWord')}</W></Press>
            </View>
          </View>
        </Animated.View>
      ) : null}
      <MenuSheet open={pick} onClose={() => setPick(false)} title={t('language')} items={LANGS.map(([k, w]) => ({ icon: (k === lang ? 'checkmark' : 'language-outline') as any, label: w || t('detectLanguage'), onPress: () => { setLang(k); hear(k); } }))} />
    </>
  );
}
