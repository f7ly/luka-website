// Your words over the camera, running up by themselves while you film. They're never in the video.
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import Storage, { readNow } from '../lib/storage';
import { W } from './EditorSheets';
import { Icon, Press, T } from './ui';

const KEY = 'luka.prompter';
const PACES = [18, 28, 42];
export function Prompter({ top, width, running, onClose }: { top: number; width: number; running: boolean; onClose: () => void }) {
  const { t, font } = useSettings();
  const [words, setWords] = useState(() => readNow(KEY) || ''); const [writing, setWriting] = useState(!words); const [pace, setPace] = useState(1);
  const list = useRef<any>(null); const y = useRef(0); const most = useRef(0);
  useEffect(() => {
    if (!running || writing) return; let last = Date.now(); let id = 0;
    const go = () => { const now = Date.now(); y.current = Math.min(most.current, y.current + ((now - last) / 1000) * PACES[pace]); last = now; list.current?.scrollTo({ y: y.current, animated: false }); id = requestAnimationFrame(go); };
    id = requestAnimationFrame(go); return () => cancelAnimationFrame(id);
  }, [running, writing, pace]);
  const keep = () => { setWriting(false); y.current = 0; Storage.setItem(KEY, words).catch(() => {}); if (!words.trim()) onClose(); };
  const look = { color: '#fff', fontFamily: font.bold, fontSize: 21, lineHeight: 33 };
  return (
    <Animated.View entering={FadeIn.duration(160)} style={{ position: 'absolute', top, left: 16, width, height: 230, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.55)', overflow: 'hidden' }}>
      {running ? null : (
        <View style={{ height: 42, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 16 }}>
          <Press onPress={onClose} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close" size={21} color="#fff" /></Press>
          <View style={{ flex: 1 }} />
          {writing ? null : <Press onPress={() => setPace((v) => (v + 1) % 3)} hitSlop={8} accessibilityLabel={t('speedWord')}><W size={14}>{['0.7x', '1x', '1.5x'][pace]}</W></Press>}
          <Press onPress={() => (writing ? keep() : setWriting(true))} hitSlop={10}><W size={15}>{t(writing ? 'done' : 'edit')}</W></Press>
        </View>
      )}
      {writing ? <TextInput autoFocus multiline value={words} onChangeText={(v) => setWords(v.slice(0, 3000))} placeholder={t('prompterHint')} placeholderTextColor="rgba(255,255,255,0.45)" style={[look, { flex: 1, paddingHorizontal: 14, paddingVertical: 0, textAlignVertical: 'top' }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]} />
        : <ScrollView ref={list} showsVerticalScrollIndicator={false} onContentSizeChange={(_w, h) => { most.current = Math.max(0, h - 120); }} onScroll={(e) => { if (!running) y.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={50} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 120 }}><T style={look}>{words}</T></ScrollView>}
    </Animated.View>
  );
}
