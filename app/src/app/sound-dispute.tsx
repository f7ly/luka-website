// The song heard in one of your own clips: what was done about it, and saying it's wrong (once). Then where that got to.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { smallPicture } from '../lib/coverSize';
import { PageHead } from '../components/kit';
import { None, Pill, Plate, Row } from '../components/panel/parts';
import { Icon, T } from '../components/ui';
import { toast, ToastHost } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { goBack } from '../lib/goBack';
import { useSettings } from '../lib/settings';
import { ink } from '../lib/themes';

type About = { kind: 'wave' | 'story'; item: number; did: 'linked' | 'muted' | 'blocked' | 'dismissed'; song: { id: number; title: string; artist: string; art: string } | null; cover: string; dispute: '' | 'waiting' | 'accepted' | 'refused'; words: string; can: boolean };
const DID = { linked: 'sdLinked', muted: 'sdMuted', blocked: 'sdBlocked', dismissed: 'sdDismissed' } as const;
export default function SoundDispute() {
  const { id } = useLocalSearchParams<{ id: string }>(); const { t, colors, font, rtl } = useSettings(); const { token } = useAccount(); const insets = useSafeAreaInsets();
  const [a, setA] = useState<About | null>(null); const [gone, setGone] = useState(false); const [words, setWords] = useState(''); const [busy, setBusy] = useState(false);
  const path = `/api/app/w/sound-matches/${Number(id) || 0}`; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  useEffect(() => { api<About>(path, { token, keep: false }).then(setA).catch(() => setGone(true)); }, [path, token]);
  const send = async () => { setBusy(true); try { await api(path, { method: 'POST', body: { words: words.trim() }, token, keep: false }); setA((x) => (x ? { ...x, dispute: 'waiting', can: false, words: words.trim() } : x)); } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); } };
  const look = a?.dispute === 'waiting' ? ['hourglass', '#f08c2e', 'appealWaiting', 'appealWaitingSaid'] : a?.dispute === 'accepted' ? ['checkmark-circle', '#2fa36b', 'sys_soundYes', 'sysSaid_soundYes'] : a?.dispute === 'refused' ? ['close-circle', colors.muted, 'sys_soundNo', 'sysSaid_soundNo'] : null;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={t('sdTitle')} onBack={() => goBack()} />
      {gone ? <None word={t('waveGone')} /> : !a ? <None load /> : (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: insets.bottom + 24 }}>
          {a.cover ? <Image source={smallPicture(a.cover)} style={{ alignSelf: 'center', width: 116, height: 156, borderRadius: 12, backgroundColor: colors.raised }} contentFit="cover" /> : null}
          <T size={15.5} style={{ textAlign: 'center' }}>{t(DID[a.did])}</T>
          {a.song ? <Plate><Row art={a.song.art} title={a.song.title} under={a.song.artist} onPress={() => router.push(`/track/${a.song!.id}`)} /></Plate> : null}
          {look ? (
            <View style={{ alignItems: 'center', gap: 9, paddingTop: 8 }}><Icon name={look[0] as any} size={46} color={ink(colors, look[1])} /><T weight="bold" size={19} style={{ textAlign: 'center' }}>{t(look[2] as any)}</T><T muted size={14.5} style={{ textAlign: 'center', lineHeight: 21 }}>{t(look[3] as any)}</T>{a.words ? <View style={{ alignSelf: 'stretch', marginTop: 8, padding: 14, borderRadius: 14, backgroundColor: colors.raised }}><T size={14.5} style={[side, { lineHeight: 21 }]}>{a.words}</T></View> : null}</View>
          ) : a.can ? (
            <>
              <TextInput value={words} onChangeText={setWords} multiline maxLength={500} placeholder={t('sdHint')} placeholderTextColor={colors.faint} accessibilityLabel={t('sdHint')} style={{ minHeight: 120, borderRadius: 14, padding: 14, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 16, textAlignVertical: 'top', ...side, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
              <Pill tall={50} busy={busy} label={t('appealSend')} onPress={send} />
            </>
          ) : null}
        </ScrollView>
      )}
      <ToastHost />
    </KeyboardAvoidingView>
  );
}
