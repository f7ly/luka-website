// Every comment on your waves in one place: the ones you haven't answered first, with a like and a reply right here.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { smallPicture } from '../lib/coverSize';
import { goBack } from '../lib/goBack';
import { Pop } from '../components/Moving';
import { RowScroll, toast } from '../components/WaveSheets';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { LoadFailed } from '../components/LoadFailed';
import { isDrop } from '../lib/net';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { arrive } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { LIKED } from '../lib/theme';
import { ago } from '../lib/social';
import { plain } from '../lib/wavesDb';
import { useFresh } from '../lib/fresh';

type C = { id: number; waveId: number; parentId: number | null; body: string; media: string; at: string; likes: number; liked: boolean; answered: boolean; cover: string; person: { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean } };
const PATH = '/api/app/w/comments-inbox';
export default function CommentsInbox() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<C[] | null>(peek<{ comments: C[] }>(PATH, account.token)?.comments || null);
  const [filter, setFilter] = useState<'open' | 'all' | 'asks'>('open');
  const [to, setTo] = useState<C | null>(null);
  const [draft, setDraft] = useState(''); const [busy, setBusy] = useState(false); const [again, setAgain] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = () => api<{ comments: C[] }>(PATH, { token: account.token }).then((r) => { setFailed(false); setList(r.comments); }).catch(() => setFailed(true));
  useFresh(load, { mine: false });
  useEffect(() => { load(); }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  // A question: ends with a question mark, or starts like one.
  const asks = (c: C) => /[?؟]/.test(c.body) || /^(وش|ايش|كيف|متى|وين|كم|ليش|هل|من وين|what|how|when|where|why|who)\b/i.test(plain(c.body)) || /^(وش|ايش|كيف|متى|وين|كم|ليش|هل) /.test(plain(c.body));
  const shown = (list || []).filter((c) => filter === 'all' || (filter === 'open' ? !c.answered : asks(c) && !c.answered));
  const like = (c: C) => { const on = !c.liked; setList((l) => (l || []).map((x) => (x.id === c.id ? { ...x, liked: on, likes: Math.max(0, x.likes + (on ? 1 : -1)) } : x))); api(`/api/app/w/comments/${c.id}/like`, { method: on ? 'POST' : 'DELETE', token: account.token }).catch((e: any) => { setList((l) => (l || []).map((x) => (x.id === c.id && x.liked === on ? { ...x, liked: c.liked, likes: c.likes } : x))); toast(isDrop(e) ? t('loadFailed') : e?.message || t('somethingWrong')); }); };
  const send = async () => {
    const body = draft.trim(); if (!body || !to || busy) return;
    setBusy(true);
    try {
      await api(`/api/app/w/waves/${to.waveId}/comments`, { method: 'POST', body: { body: to.parentId ? `@${to.person.username || to.person.name} ${body}` : body, parentId: to.parentId || to.id }, token: account.token });
      setList((l) => (l || []).map((x) => (x.id === to.id ? { ...x, answered: true } : x))); setTo(null); setDraft(''); toast(t('replySent'));
    } catch (e: any) { toast(e?.message || t('somethingWrong')); }
    setBusy(false);
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('commentsInbox')}</T><View style={{ width: 44 }} />
      </View>
      <RowScroll style={{ flexGrow: 0, marginVertical: 10 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 8, flexDirection: dir }}>
        {([['open', 'notAnswered'], ['asks', 'questionsWord'], ['all', 'allActivity']] as [typeof filter, any][]).map(([k, l]) => <Press key={k} onPress={() => setFilter(k)} style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: filter === k ? colors.solid : colors.raised, justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: filter === k ? colors.solidText : colors.text }}>{t(l)}</T></Press>)}
      </RowScroll>
      {!list && failed ? <LoadFailed again={load} /> : !list ? <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} /> : (
        <FlatList showsVerticalScrollIndicator={false} data={shown} keyExtractor={(c) => String(c.id)} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" refreshing={again} onRefresh={() => { setAgain(true); load().finally(() => setAgain(false)); }} contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}
          ListEmptyComponent={<T muted style={{ textAlign: 'center', marginTop: 50, paddingHorizontal: 30 }}>{t(filter === 'all' ? 'noCommentsYet' : 'allAnswered')}</T>}
          renderItem={({ item: c, index }) => (
            <Animated.View entering={arrive(index)}>
              <Press onPress={() => router.push({ pathname: '/wave', params: { id: String(c.waveId), comment: String(c.id) } })} scaleTo={0.99} style={{ flexDirection: dir, gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: to?.id === c.id ? colors.surface : 'transparent' }}>
                <Press onPress={() => router.push({ pathname: '/wave-profile', params: c.person.artistId ? { kind: 'artist', id: String(c.person.artistId) } : { kind: 'person', id: String(c.person.id) } })}><Avatar name={c.person.name} uri={c.person.avatar || undefined} size={42} /></Press>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T muted weight="bold" size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{c.person.name}</T>{c.person.verified ? <VerifiedBadge of={c.person} tone={c.person.verified} size={12} owner={c.person.owner} /> : null}<T muted size={12}>· {ago(c.at)}</T></View>
                  <T size={15} numberOfLines={4} style={{ textAlign: rtl ? 'right' : 'left' }}>{c.body || t(c.media === 'voice' ? 'voiceNoteWord' : c.media === 'sticker' ? 'stickerWord' : 'photoWord')}</T>
                  <View style={{ flexDirection: dir, alignItems: 'center', gap: 18, marginTop: 2 }}>
                    <Press onPress={() => like(c)} hitSlop={8} style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><Pop on={c.liked}><Icon name={c.liked ? 'heart' : 'heart-outline'} size={18} color={c.liked ? LIKED : colors.muted} /></Pop>{c.likes ? <T muted size={12}>{c.likes}</T> : null}</Press>
                    <Press onPress={() => setTo(c)} hitSlop={8}><T muted weight="bold" size={13}>{t('reply')}</T></Press>
                    {c.answered ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 3 }}><Icon name="checkmark-done" size={15} color="#20b46a" /><T size={12} style={{ color: '#20b46a' }}>{t('answeredWord')}</T></View> : null}
                  </View>
                </View>
                {c.cover ? <Image source={smallPicture(c.cover)} style={{ width: 44, height: 58, borderRadius: 4 }} contentFit="cover" /> : null}
              </Press>
            </Animated.View>
          )} />
      )}
      {to ? (
        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 8, borderTopWidth: 0.5, borderTopColor: colors.line, gap: 6 }}>
          <View style={{ flexDirection: dir, alignItems: 'center' }}><T muted size={12} numberOfLines={1} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{t('replyToComment', { name: to.person.name })}</T><Press onPress={() => { setTo(null); setDraft(''); }} hitSlop={10}><Icon name="close" size={17} color={colors.muted} /></Press></View>
          <View style={{ flexDirection: dir, alignItems: 'flex-end', gap: 8 }}>
            <TextInput autoFocus multiline maxLength={500} value={draft} onChangeText={setDraft} placeholder={t('addComment')} placeholderTextColor={colors.faint} style={{ flex: 1, minWidth: 0, minHeight: 42, maxHeight: 110, borderRadius: 21, paddingHorizontal: 16, paddingVertical: 11, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
            <Press onPress={send} disabled={!draft.trim() || busy} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: draft.trim() ? colors.brand : colors.raised, alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color={colors.brandText} /> : <Icon name="arrow-up" size={20} color={draft.trim() ? colors.brandText : colors.muted} />}</Press>
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
