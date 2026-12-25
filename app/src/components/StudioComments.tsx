// LuKa Studio › the comments on all your songs in one place: answer, heart, remove, or go to the song.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, TextInput, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ink } from '../lib/themes';
import { ago } from '../lib/social';
import { useFresh } from '../lib/fresh';
import { Chips } from './StudioNumbers';
import { Avatar, Icon, Press, T } from './ui';

export type SongComment = { id: number; body: string; at: number | null; created: string; reply: string; hearted: boolean; fresh: boolean; person: { id: number; name: string; username: string; avatar: string } | null; song: { id: number; title: string; cover: string } };
const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

export function StudioComments({ few, onAll }: { /** Only the newest few (on the first page). */ few?: number; onAll?: () => void }) {
  const { t, colors, font, rtl } = useSettings(); const { token } = useAccount();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const [only, setOnly] = useState<'all' | 'waiting'>('all'); const at = '/api/app/x/studio/comments?only=' + only;
  const [list, setList] = useState<SongComment[] | null>(() => peek<{ comments: SongComment[] }>(at, token)?.comments || null);
  const [more, setMore] = useState(false); const [writing, setWriting] = useState<number | null>(null); const [words, setWords] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback((before = 0) => api<{ comments: SongComment[]; more: boolean }>(at + (before ? '&before=' + before : ''), { token }).then((r) => { setList((l) => (before ? [...(l || []), ...r.comments] : r.comments)); setMore(r.more); }).catch(() => setList((l) => l || [])), [at, token]);
  // Only the first page, so what was opened further down stays.
  useFresh(() => { if ((list?.length || 0) <= 40) load(); }, { every: 20 });
  useEffect(() => { setList(peek<{ comments: SongComment[] }>(at, token)?.comments || null); load(); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  const put = (id: number, patch: Partial<SongComment>) => setList((l) => (l || []).map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const heart = (c: SongComment) => { put(c.id, { hearted: !c.hearted }); api(`/api/app/x/studio/comments/${c.id}`, { method: 'PATCH', body: { heart: !c.hearted }, token }).catch(() => put(c.id, { hearted: c.hearted })); };
  const answer = async (c: SongComment) => {
    setBusy(true);
    try { await api(`/api/app/x/studio/comments/${c.id}`, { method: 'PATCH', body: { reply: words.trim() }, token }); put(c.id, { reply: words.trim() }); setWriting(null); setWords(''); }
    catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  const remove = (c: SongComment) => Alert.alert(t('deleteComment'), c.body, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => { const was = list; setList((l) => (l || []).filter((x) => x.id !== c.id)); api(`/api/app/s/comments/c/${c.id}`, { method: 'DELETE', token }).catch(() => setList(was)); } }]);
  if (few && !list?.length) return null;
  return (
    <View style={{ gap: 16 }}>
      {few ? (
        <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center' }}><T weight="bold" size={20}>{t('newestComments')}</T><Press onPress={onAll} hitSlop={8}><T weight="bold" size={14} style={{ color: colors.muted }}>{t('seeAllShort')}</T></Press></View>
      ) : <Chips items={[['all', t('all')], ['waiting', t('notAnswered')]]} value={only} onPick={setOnly} />}
      {!list ? <ActivityIndicator color={colors.muted} /> : !list.length ? <T muted size={15} style={{ textAlign: 'center', marginTop: 24 }}>{t(only === 'waiting' ? 'allAnswered' : 'noCommentsOnSongs')}</T> : null}
      {(few ? (list || []).slice(0, few) : list || []).map((c) => (
        <View key={c.id} style={{ flexDirection: dir, gap: 11 }}>
          <Press onPress={() => c.person && router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(c.person.id) } })} scaleTo={0.94}><Avatar name={c.person?.name || '?'} uri={c.person?.avatar || undefined} size={38} /></Press>
          <View style={{ flex: 1, gap: 5 }}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>
              <T weight="bold" size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{c.person?.name || '?'}</T><T muted size={12}>{ago(c.created)}</T>
              {c.fresh ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#e5484d' }} /> : null}
            </View>
            <T size={15} style={[side, { writingDirection: 'auto' as any }]}>{c.body}</T>
            <Press onPress={() => router.push(`/track/${c.song.id}` as any)} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>
              <Image source={{ uri: c.song.cover }} style={{ width: 18, height: 18, borderRadius: 3, backgroundColor: colors.raised }} /><T muted size={12} numberOfLines={1} style={{ flexShrink: 1 }}>{c.song.title}{c.at != null ? ' · ' + clock(c.at) : ''}</T>
            </Press>
            {c.reply ? <View style={{ borderRadius: 12, backgroundColor: colors.raised, padding: 10, gap: 2, marginTop: 2 }}><T muted size={11} style={side}>{t('yourAnswer')}</T><T size={14} style={[side, { writingDirection: 'auto' as any }]}>{c.reply}</T></View> : null}
            {writing === c.id ? (
              <View style={{ flexDirection: dir, gap: 8, alignItems: 'flex-end' }}>
                <TextInput value={words} onChangeText={setWords} autoFocus multiline maxLength={500} placeholder={t('replyToComment', { name: c.person?.name || '' })} placeholderTextColor={colors.muted} style={[{ flex: 1, minHeight: 40, maxHeight: 120, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 14 }, side]} />
                {busy ? <ActivityIndicator color={colors.muted} style={{ marginBottom: 10 }} /> : <Press onPress={() => answer(c)} disabled={!words.trim() && !c.reply} hitSlop={8} accessibilityLabel={t('send')} style={{ marginBottom: 5 }}><Icon name="arrow-up-circle" size={31} color={words.trim() || c.reply ? colors.text : colors.faint} /></Press>}
              </View>
            ) : null}
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 20, marginTop: 1 }}>
              <Press onPress={() => heart(c)} hitSlop={10} accessibilityLabel={t('heartIt')}><Icon name={c.hearted ? 'heart' : 'heart-outline'} size={19} color={c.hearted ? ink(colors, '#e5484d') : colors.muted} /></Press>
              <Press onPress={() => { setWriting(writing === c.id ? null : c.id); setWords(c.reply); }} hitSlop={10}><T weight="bold" size={13} style={{ color: colors.muted }}>{t(writing === c.id ? 'cancel' : c.reply ? 'editAnswer' : 'reply')}</T></Press>
              {few ? null : <Press onPress={() => remove(c)} hitSlop={10}><T weight="bold" size={13} style={{ color: colors.muted }}>{t('delete')}</T></Press>}
            </View>
          </View>
        </View>
      ))}
      {!few && more && list?.length ? <Press onPress={() => load(list[list.length - 1].id)} style={{ alignSelf: 'center', height: 40, paddingHorizontal: 22, borderRadius: 20, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={14}>{t('seeMore')}</T></Press> : null}
    </View>
  );
}
