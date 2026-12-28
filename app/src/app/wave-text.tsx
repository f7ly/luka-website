// A wave of words only: they're written on a plain card first, then get their colours and letters, and go on to the
// editor as a picture.
import { ClockOver } from '../lib/clock';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { toast, ToastHost } from '../components/WaveSheets';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { useSettings } from '../lib/settings';
import { shotOf } from '../lib/shot';
import { handOver } from '../lib/waveDraft';

const BACKS: [string, string, string][] = [['#111113', '#111113', '#ffffff'], ['#ffffff', '#f1f1f3', '#111113'], ['#ff2d63', '#ff7a45', '#ffffff'], ['#3b1d8f', '#c2399b', '#ffffff'], ['#0a4bd6', '#19b7c9', '#ffffff'], ['#0d3b2e', '#2f9e6e', '#ffffff'], ['#ffd23f', '#ff9f1c', '#231500'], ['#2b2d42', '#8d99ae', '#ffffff']];
const MOST = 280;
export default function WaveText() {
  const params = useLocalSearchParams<Record<string, string>>(); const { t, font, colors, rtl } = useSettings(); const insets = useSafeAreaInsets(); const screen = useWindowDimensions();
  const [words, setWords] = useState(''); const [back, setBack] = useState(2); const [align, setAlign] = useState<'center' | 'left' | 'right'>('center'); const [heavy, setHeavy] = useState(true); const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(true);
  const card = useRef<any>(null);
  const height = Math.min(screen.height - insets.top - insets.bottom - 176, (screen.width - 24) * 16 / 9); const width = height * 9 / 16;
  const n = words.trim().length; const size = Math.round((n < 24 ? 0.125 : n < 60 ? 0.098 : n < 120 ? 0.076 : n < 200 ? 0.062 : 0.053) * width);
  const [a, b, ink] = BACKS[back];
  const next = async () => {
    if (!n || busy) return; setBusy(true); Keyboard.dismiss();
    try {
      // The caret and the keyboard are gone by then.
      await new Promise((ok) => setTimeout(ok, 350));
      const uri = await shotOf(card.current, 1080, 1920);
      handOver([{ uri, type: 'photo', width: 1080, height: 1920, duration: 0 }]);
      router.replace({ pathname: '/wave-post', params: { ...params, alt: words.trim() } });
    } catch (e: any) { toast(e?.message || t('somethingWrong')); setBusy(false); }
  };
  if (writing) return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: '#efeff1', paddingTop: insets.top + 13 }}><ClockOver dark={false} />
      <Press onPress={() => goBack()} hitSlop={12} accessibilityLabel={t('back')} style={{ width: 44, height: 44, marginHorizontal: 7, alignSelf: rtl ? 'flex-end' : 'flex-start', alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" flip size={26} color="#111" /></Press>
      <T weight="bold" size={18} style={{ color: '#111', marginTop: 16, marginHorizontal: 24, textAlign: rtl ? 'right' : 'left', textTransform: 'uppercase' }}>{t('textImageTitle')}</T>
      <View style={{ flex: 1, maxHeight: 462, marginTop: 18, marginHorizontal: 24, marginBottom: Math.max(insets.bottom, 12), borderRadius: 16, backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 3 } }}>
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 34, paddingBottom: 40 }}>
          <TextInput autoFocus multiline value={words} onChangeText={(v) => setWords(v.slice(0, MOST))} maxLength={MOST} placeholder={t('textImageHint')} placeholderTextColor="#b5b5ba" selectionColor="#111" accessibilityLabel={t('writeHere')}
            style={{ color: '#111', ...font.medium, fontSize: 18.5, lineHeight: 28, maxHeight: '100%', textAlign: rtl ? 'right' : 'left', paddingVertical: 0, ...(Platform.OS === 'web' ? { outlineStyle: 'none', height: 28 * Math.max(3, Math.ceil(words.length / 26)) } : {}) } as any} />
        </View>
        <Press onPress={() => { Keyboard.dismiss(); setWriting(false); }} disabled={!n} scaleTo={0.96} accessibilityLabel={t('next')} style={{ position: 'absolute', right: 19, bottom: 17, width: 116, height: 40, borderRadius: 20, backgroundColor: colors.over, opacity: n ? 1 : 0.4, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: colors.overText }}>{t('next')}</T></Press>
      </View>
    </KeyboardAvoidingView>
  );
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', paddingHorizontal: 12, height: 46 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => setWriting(true)} label={t('back')} /><View style={{ flex: 1 }} />
        <Press onPress={() => setHeavy((v) => !v)} hitSlop={8} accessibilityLabel={t('textStyleWord')} style={{ width: 44, alignItems: 'center' }}><T weight={heavy ? 'bold' : 'regular'} size={21} style={{ color: '#fff' }}>Aa</T></Press>
        <Press onPress={() => setAlign((v) => (v === 'center' ? 'right' : v === 'right' ? 'left' : 'center'))} hitSlop={8} accessibilityLabel={t('alignWord')} style={{ width: 44, alignItems: 'center' }}><Icon name={align === 'center' ? 'reorder-three' : align === 'left' ? 'chevron-back' : 'chevron-forward'} size={26} color="#fff" /></Press>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <View style={{ borderRadius: 14, overflow: 'hidden' }}>
          <View ref={card} collapsable={false} style={{ width, height }}>
            <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, justifyContent: 'center', paddingHorizontal: width * 0.09 }}>
              {busy ? <T maxFontSizeMultiplier={1} weight={heavy ? 'bold' : 'medium'} size={size} style={{ color: ink, textAlign: align, lineHeight: size * 1.42 }}>{words.trim()}</T>
                : <TextInput multiline scrollEnabled={false} value={words} onChangeText={(v) => setWords(v.slice(0, MOST))} maxLength={MOST} placeholder={t('writeHere')} placeholderTextColor={ink + '88'} selectionColor={ink} allowFontScaling={false} accessibilityLabel={t('writeHere')}
                  style={{ color: ink, ...(heavy ? font.bold : font.medium), fontSize: size, lineHeight: size * 1.42, textAlign: align, paddingVertical: 0, ...(Platform.OS === 'web' ? { outlineStyle: 'none', height: Math.max(size * 1.5, Math.ceil(words.length / 16) * size * 1.42) } : {}) } as any} />}
            </LinearGradient>
          </View>
        </View>
      </View>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingVertical: 12, flexGrow: 1, justifyContent: 'center' }}>
        {BACKS.map(([x, y], i) => <Press key={i} onPress={() => setBack(i)} accessibilityLabel={t('backgroundWord') + ' ' + (i + 1)} style={{ width: 34, height: 34, borderRadius: 17, padding: 3, borderWidth: 2, borderColor: i === back ? '#fff' : 'transparent' }}><LinearGradient colors={[x, y]} style={{ flex: 1, borderRadius: 14, borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.4)' }} /></Press>)}
      </ScrollView>
      <Press onPress={next} disabled={!n || busy} scaleTo={0.97} style={{ marginHorizontal: 16, marginBottom: insets.bottom + 10, height: 48, borderRadius: 24, backgroundColor: n ? colors.over : 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color={colors.overText} /> : <T weight="bold" size={16} style={{ color: colors.overText }}>{t('next')}</T>}</Press>
      <ToastHost />
    </KeyboardAvoidingView>
  );
}
