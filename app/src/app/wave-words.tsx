// What's said in your wave: written by itself when you talk in it. Put any line right, take one out, and choose
// whether everyone sees it on the video.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { Switch } from '../components/Switch';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast, ToastHost } from '../components/WaveSheets';
import { GlassIcon, GlassText, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { clock, oneWave, patchWave, stashedWave, type Said, type Wave } from '../lib/waves';

export default function WaveWords() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { t, colors, font, rtl } = useSettings(); const { token } = useAccount(); const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const [wave, setWave] = useState<Wave | null>(() => stashedWave(id)); const [lines, setLines] = useState<Said[]>(() => stashedWave(id)?.words || []);
  const [show, setShow] = useState(Boolean(stashedWave(id)?.wordsShow)); const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { oneWave(id, token).then((r) => { setWave(r.wave); if (!dirty) { setLines(r.wave.words || []); setShow(Boolean(r.wave.wordsShow)); } }).catch((e: any) => { if (!stashedWave(id)) { toast(e?.message || t('somethingWrong')); router.back(); } }); }, [id, token]); // eslint-disable-line react-hooks/exhaustive-deps
  const turn = (on: boolean) => { setShow(on); patchWave(id, { wordsShow: on }); api(`/api/app/w/waves/${id}`, { method: 'PATCH', body: { wordsShow: on }, token }).catch((e: any) => { setShow(!on); patchWave(id, { wordsShow: !on }); toast(e?.message || t('somethingWrong')); }); };
  const save = async () => {
    setBusy(true); const words = lines.filter((l) => l.w.trim());
    try { await api(`/api/app/w/waves/${id}`, { method: 'PATCH', body: { words }, token }); patchWave(id, { words }); setDirty(false); router.back(); }
    catch (e: any) { toast(e?.message || t('somethingWrong')); } setBusy(false);
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={17}>{t('waveWords')}</T>
        {dirty ? <GlassText label={t('save')} onPress={save} busy={busy} /> : <View style={{ width: 44 }} />}
      </View>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 40 }}>
        {!wave ? <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} /> : !lines.length ? (
          <View style={{ alignItems: 'center', gap: 12, marginTop: 60, paddingHorizontal: 24 }}><Icon name="chatbox-ellipses-outline" size={44} color={colors.muted} /><T muted size={15} style={{ textAlign: 'center', lineHeight: 23 }}>{t('noWaveWords')}</T></View>
        ) : (
          <>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, backgroundColor: colors.raised, marginBottom: 6 }}>
              <View style={{ flex: 1, gap: 3 }}><T weight="bold" size={15} style={side}>{t('wordsForAll')}</T><T muted size={13} style={side}>{t('wordsForAllHint')}</T></View>
              <Switch value={show} onValueChange={turn} />
            </View>
            {lines.map((l, i) => (
              <View key={l.f + '-' + i} style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
                <T muted size={12} style={{ width: 36, textAlign: 'center' }}>{clock(l.f)}</T>
                <TextInput value={l.w} onChangeText={(w) => { setLines(lines.map((x, k) => (k === i ? { ...x, w } : x))); setDirty(true); }} maxLength={120} style={[{ flex: 1, minHeight: 44, borderRadius: 12, paddingHorizontal: 12, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 15 }, side]} />
                <Press onPress={() => { setLines(lines.filter((_, k) => k !== i)); setDirty(true); }} hitSlop={8} accessibilityLabel={t('delete')}><Icon name="close-circle" size={20} color={colors.muted} /></Press>
              </View>
            ))}
          </>
        )}
      </ScrollView>
      <ToastHost />
    </KeyboardAvoidingView>
  );
}
