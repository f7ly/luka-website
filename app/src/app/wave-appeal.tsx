// A wave that was taken down: why, and saying it was a mistake (once). Then where that got to.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { toast, ToastHost } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { whyOf } from '../lib/systemNotes';
import { ink } from '../lib/themes';

type About = { can: boolean; state: '' | 'waiting' | 'accepted' | 'refused'; words: string; cover: string; why: string; match?: number };
export default function WaveAppeal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, font, rtl } = useSettings(); const { token } = useAccount(); const insets = useSafeAreaInsets();
  const [a, setA] = useState<About | null>(null); const [gone, setGone] = useState(false); const [words, setWords] = useState(''); const [busy, setBusy] = useState(false);
  const path = `/api/app/w/waves/${Number(id) || 0}/appeal`; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  useEffect(() => { api<About>(path, { token }).then((r) => (r.why === 'rights' && r.match ? router.replace({ pathname: '/sound-dispute', params: { id: String(r.match) } }) : setA(r))).catch(() => setGone(true)); }, [path, token]);
  const send = async () => { setBusy(true); try { await api(path, { method: 'POST', body: { words: words.trim() }, token }); setA((x) => (x ? { ...x, state: 'waiting', words: words.trim() } : x)); } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); } };
  const state = a?.state; const why = a ? whyOf({ why: a.why }, t) : '';
  const look = state === 'waiting' ? ['hourglass', '#f08c2e', 'appealWaiting', 'appealWaitingSaid'] : state === 'accepted' || (a && !a.can && !state) ? ['checkmark-circle', '#2fa36b', 'appealYes', 'appealYesSaid'] : state === 'refused' ? ['close-circle', colors.red, 'appealNoWord', 'sysSaid_appealNo'] : null;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 8, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('appealTitle')}</T><View style={{ width: 44 }} />
      </View>
      {gone ? <T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('waveGone')}</T> : !a ? <ActivityIndicator color={colors.muted} style={{ marginTop: 50 }} /> : (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: insets.bottom + 24 }}>
          <Press onPress={() => router.push({ pathname: '/wave', params: { id: String(id) } })} style={{ alignSelf: 'center', width: 116, height: 156, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>{a.cover ? <Image source={{ uri: a.cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" /> : null}<Icon name="play" size={28} color="#fff" /></Press>
          {why ? <T weight="bold" size={14.5} style={{ textAlign: 'center', color: colors.red }}>{t('reasonIs', { why })}</T> : null}
          {look ? (
            <View style={{ alignItems: 'center', gap: 9, paddingTop: 8 }}><Icon name={look[0] as any} size={46} color={ink(colors, look[1])} /><T weight="bold" size={19} style={{ textAlign: 'center' }}>{t(look[2] as any)}</T><T muted size={14.5} style={{ textAlign: 'center', lineHeight: 21 }}>{t(look[3] as any)}</T>{a.words ? <View style={{ alignSelf: 'stretch', marginTop: 8, padding: 14, borderRadius: 14, backgroundColor: colors.raised }}><T size={14.5} style={[side, { lineHeight: 21 }]}>{a.words}</T></View> : null}</View>
          ) : (
            <>
              <T size={14.5} style={[side, { lineHeight: 22 }]}>{t('appealSaid')}</T>
              <TextInput value={words} onChangeText={setWords} multiline maxLength={500} placeholder={t('appealHint')} placeholderTextColor={colors.faint} style={{ minHeight: 120, borderRadius: 14, padding: 14, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 15.5, textAlignVertical: 'top', ...side, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
              <Press onPress={send} disabled={busy} scaleTo={0.97} style={{ height: 50, borderRadius: 25, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color={colors.brandText} /> : <T weight="bold" size={16} style={{ color: colors.brandText }}>{t('appealSend')}</T>}</Press>
            </>
          )}
        </ScrollView>
      )}
      <ToastHost />
    </KeyboardAvoidingView>
  );
}
