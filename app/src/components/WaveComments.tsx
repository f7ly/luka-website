// Comments on a wave, like TikTok: a sheet from the bottom with the count, the comments and a box
// to write. Yours (or any on your own wave) can be deleted with a long press.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { patchWave, type Wave, type WaveComment } from '../lib/waves';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export function WaveComments({ wave, onClose }: { wave: Wave | null; onClose: () => void }) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const path = wave ? `/api/app/w/waves/${wave.id}/comments` : '';
  const [list, setList] = useState<WaveComment[] | null>(null);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    if (!wave) return;
    setList(peek<{ comments: WaveComment[] }>(path, account.token)?.comments || null);
    api<{ comments: WaveComment[] }>(path, { token: account.token }).then((r) => setList(r.comments || [])).catch(() => setList((l) => l || []));
  }, [wave?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async () => {
    if (!wave) return;
    if (!account.token) { onClose(); router.push('/account'); return; }
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    try {
      const r = await api<{ comment: WaveComment }>(path, { method: 'POST', body: { body }, token: account.token });
      setList((l) => [r.comment, ...(l || [])]);
      patchWave(wave.id, { comments: wave.comments + 1 });
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); setDraft(body); }
  };
  const remove = (c: WaveComment) => {
    if (!wave || !(c.mine || wave.mine)) return;
    Alert.alert(t('deleteComment'), undefined, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => {
      setList((l) => (l || []).filter((x) => x.id !== c.id));
      patchWave(wave.id, { comments: Math.max(0, wave.comments - 1) });
      api(`/api/app/w/comments/${c.id}`, { method: 'DELETE', token: account.token }).catch(() => {});
    } }]);
  };
  return (
    <Modal visible={Boolean(wave)} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ height: '68%', backgroundColor: colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' }}>
        <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'center', paddingVertical: 14 }}>
          <T weight="bold" size={14}>{(wave?.comments || 0) + ' ' + t('commentsWord')}</T>
          <Press onPress={onClose} hitSlop={10} style={{ position: 'absolute', [rtl ? 'left' : 'right']: 14 }}><Icon name="close" size={22} /></Press>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, gap: 18, paddingBottom: 20 }}>
          {!list ? <ActivityIndicator color={colors.muted} style={{ marginTop: 20 }} /> : !list.length ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('beFirstComment')}</T> : list.map((c) => (
            <Press key={c.id} onLongPress={() => remove(c)} style={{ flexDirection: dir, gap: 10 }}>
              <Avatar name={c.person.name} uri={c.person.avatar || undefined} size={34} />
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
                  <T muted weight="bold" size={12}>{c.person.name}</T>
                  {c.person.verified ? <VerifiedBadge size={11} /> : null}
                </View>
                <T size={14} style={{ writingDirection: 'auto' as any }}>{c.body}</T>
                <T muted size={11}>{ago(c.at)}</T>
              </View>
            </Press>
          ))}
        </ScrollView>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 8, borderTopWidth: 0.5, borderTopColor: colors.line }}>
          <TextInput value={draft} onChangeText={setDraft} placeholder={t('addComment')} placeholderTextColor={colors.faint} maxLength={500} onSubmitEditing={send} returnKeyType="send"
            style={{ flex: 1, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 14, writingDirection: 'auto' } as any} />
          {draft.trim() ? <Press onPress={send} hitSlop={8}><Icon name="arrow-up-circle" size={34} color="#fe2c55" /></Press> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
