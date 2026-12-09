// Comments on a wave, like TikTok: a sheet from the bottom (drag it down to close) with the count,
// the comments (most liked first) and their replies, a heart on each with its likes, "Reply", and
// "Liked by creator" when the wave's maker liked it. The box to write stays right above the keyboard.
// Long press your own comment (or any on your own wave) to delete it.
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Modal, PanResponder, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { patchWave, short, withChanges, type Wave } from '../lib/waves';
import { RichText } from './RichText';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

type C = {
  id: number; body: string; at: string; mine: boolean; creator: boolean; likes: number; liked: boolean; creatorLiked: boolean; disliked?: boolean;
  parentId: number | null; replies?: C[]; person: { id: number; name: string; username: string; avatar: string; verified: boolean };
};

export function WaveComments({ wave: opened, onClose }: { wave: Wave | null; onClose: () => void }) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const wave = opened ? withChanges(opened) : null;
  const path = wave ? `/api/app/w/waves/${wave.id}/comments` : '';
  const [list, setList] = useState<C[] | null>(null);
  const [maker, setMaker] = useState<{ name: string; avatar: string } | null>(null);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<C | null>(null);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [kb, setKb] = useState(0);
  const input = useRef<any>(null);
  const sheetH = Math.round(height * 0.7);
  const y = useSharedValue(sheetH);
  const [shown, setShown] = useState(false);

  const finish = () => { setShown(false); setReplyTo(null); setDraft(''); onClose(); };
  const close = () => {
    Keyboard.dismiss();
    y.value = withTiming(sheetH, { duration: 240, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(finish)(); });
  };
  useEffect(() => {
    if (opened) { setShown(true); y.value = sheetH; y.value = withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) }); }
  }, [opened?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeRef = useRef(close);
  closeRef.current = close;
  const drag = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => { y.value = Math.max(0, g.dy); },
    onPanResponderRelease: (_, g) => { if (g.dy > 110 || g.vy > 0.9) closeRef.current(); else y.value = withTiming(0, { duration: 200 }); },
  })).current;
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setKb(e.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => {
    if (!opened) return;
    setOpen({});
    setList(peek<{ comments: C[] }>(path, account.token)?.comments || null);
    api<{ comments: C[]; creator?: { name: string; avatar: string } }>(path, { token: account.token }).then((r) => { setList(r.comments || []); setMaker(r.creator || null); }).catch(() => setList((l) => l || []));
  }, [opened?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = (list || []).reduce((n, c) => n + 1 + (c.replies?.length || 0), 0);
  const count = list ? total : wave?.comments || 0;
  const update = (fn: (c: C) => C) => setList((l) => (l || []).map((c) => ({ ...fn(c), replies: (c.replies || []).map(fn) })));

  const send = async () => {
    if (!wave) return;
    if (!account.token) { close(); router.push('/account'); return; }
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    const parent = replyTo ? (replyTo.parentId || replyTo.id) : null;
    const text = replyTo && replyTo.parentId ? `@${replyTo.person.username || replyTo.person.name} ${body}` : body;
    setReplyTo(null);
    try {
      const r = await api<{ comment: C }>(path, { method: 'POST', body: { body: text, parentId: parent }, token: account.token });
      if (parent) { setList((l) => (l || []).map((c) => (c.id === parent ? { ...c, replies: [...(c.replies || []), r.comment] } : c))); setOpen((o) => ({ ...o, [parent]: true })); }
      else setList((l) => [{ ...r.comment, replies: [] }, ...(l || [])]);
      patchWave(wave.id, { comments: (wave.comments || 0) + 1 });
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); setDraft(body); }
  };
  const like = (c: C) => {
    if (!account.token) { close(); router.push('/account'); return; }
    const on = !c.liked;
    update((x) => (x.id === c.id ? { ...x, liked: on, disliked: on ? false : x.disliked, likes: Math.max(0, x.likes + (on ? 1 : -1)), creatorLiked: wave?.mine ? on : x.creatorLiked } : x));
    if (on && c.disliked) api(`/api/app/w/comments/${c.id}/dislike`, { method: 'DELETE', token: account.token }).catch(() => {});
    api(`/api/app/w/comments/${c.id}/like`, { method: on ? 'POST' : 'DELETE', token: account.token }).catch(() => {});
  };
  const dislike = (c: C) => {
    if (!account.token) { close(); router.push('/account'); return; }
    const on = !c.disliked;
    update((x) => (x.id === c.id ? { ...x, disliked: on, ...(on && x.liked ? { liked: false, likes: Math.max(0, x.likes - 1) } : {}) } : x));
    if (on && c.liked) api(`/api/app/w/comments/${c.id}/like`, { method: 'DELETE', token: account.token }).catch(() => {});
    api(`/api/app/w/comments/${c.id}/dislike`, { method: on ? 'POST' : 'DELETE', token: account.token }).catch(() => {});
  };
  const remove = (c: C) => {
    if (!wave || !(c.mine || wave.mine)) return;
    Alert.alert(t('deleteComment'), undefined, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => {
      const gone = 1 + (c.parentId ? 0 : (c.replies?.length || 0));
      setList((l) => (l || []).filter((x) => x.id !== c.id).map((x) => ({ ...x, replies: (x.replies || []).filter((r) => r.id !== c.id) })));
      patchWave(wave.id, { comments: Math.max(0, (wave.comments || 0) - gone) });
      api(`/api/app/w/comments/${c.id}`, { method: 'DELETE', token: account.token }).catch(() => {});
    } }]);
  };
  const startReply = (c: C) => { setReplyTo(c); setTimeout(() => input.current?.focus(), 50); };

  const row = (c: C, small = false) => (
    <Pressable key={c.id} onLongPress={() => remove(c)} delayLongPress={350} style={{ flexDirection: dir, gap: 10, paddingVertical: 7 }}>
      <Press onPress={() => { close(); router.push({ pathname: '/wave-profile', params: (c.person as any).artistId ? { kind: 'artist', id: String((c.person as any).artistId) } : { kind: 'person', id: String(c.person.id) } }); }}>
        <Avatar name={c.person.name} uri={c.person.avatar || undefined} size={small ? 26 : 34} />
      </Press>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
          <T muted weight="bold" size={12} numberOfLines={1} style={{ flexShrink: 1 }}>{c.person.name}</T>
          {c.person.verified ? <VerifiedBadge size={11} owner={(c.person as any).owner} /> : null}
          {c.creator ? <T size={12} style={{ color: '#4da3e6' }}>· {t('creator')}</T> : null}
        </View>
        <RichText text={c.body} size={14} />
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 14, marginTop: 4 }}>
          <T muted size={12}>{ago(c.at)}</T>
          <Press onPress={() => startReply(c)} hitSlop={8}><T muted weight="bold" size={12}>{t('reply')}</T></Press>
          {/* The creator liked it: their picture with a small red heart. */}
          {c.creatorLiked && !c.creator ? (
            <View>
              <Avatar name={maker?.name || ''} uri={maker?.avatar || undefined} size={20} />
              <View style={{ position: 'absolute', right: -5, bottom: -3, width: 13, height: 13, borderRadius: 7, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="heart" size={10} color="#fe2c55" />
              </View>
            </View>
          ) : null}
          <View style={{ flex: 1 }} />
          <Press onPress={() => like(c)} hitSlop={8} style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
            <Icon name={c.liked ? 'heart' : 'heart-outline'} size={17} color={c.liked ? '#fe2c55' : colors.muted} />
            {c.likes ? <T muted size={12}>{short(c.likes)}</T> : null}
          </Press>
          <Press onPress={() => dislike(c)} hitSlop={8}>
            <Icon name={c.disliked ? 'thumbs-down' : 'thumbs-down-outline'} size={16} color={colors.muted} />
          </Press>
        </View>
      </View>
    </Pressable>
  );

  const barH = 56;
  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={close}>
      <Pressable style={{ flex: 1 }} onPress={close} />
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: sheetH, backgroundColor: colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' }, sheet]}>
        <View {...drag.panHandlers} style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 12 }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.faint, marginBottom: 10 }} />
          <T weight="bold" size={14}>{count === 1 ? t('oneComment') : short(count) + ' ' + t('commentsWord')}</T>
          <Press onPress={close} hitSlop={10} style={{ position: 'absolute', [rtl ? 'left' : 'right']: 14, top: 18 }}><Icon name="close" size={22} /></Press>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: barH + insets.bottom + kb + 20 }}>
          {!list ? <ActivityIndicator color={colors.muted} style={{ marginTop: 20 }} /> : !list.length ? (
            <View style={{ alignItems: 'center', marginTop: 40, gap: 6 }}>
              <T weight="bold" size={16}>{t('noCommentsYet')}</T>
              <T muted size={13}>{t('startTheConversation')}</T>
            </View>
          ) : list.map((c) => (
            <View key={c.id}>
              {row(c)}
              {c.replies?.length ? (
                <View style={{ [rtl ? 'paddingRight' : 'paddingLeft']: 44 }}>
                  {open[c.id] ? c.replies.map((r) => row(r, true)) : null}
                  <Press onPress={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingVertical: 4 }}>
                    <View style={{ width: 22, height: 1, backgroundColor: colors.line }} />
                    <T muted weight="bold" size={12}>{open[c.id] ? t('hideReplies') : t('viewReplies').replace('{n}', String(c.replies.length))}</T>
                    <Icon name={open[c.id] ? 'chevron-up' : 'chevron-down'} size={13} color={colors.muted} />
                  </Press>
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: kb, backgroundColor: colors.bg, borderTopWidth: 0.5, borderTopColor: colors.line, paddingBottom: kb ? 8 : insets.bottom + 8 }}>
          {replyTo ? (
            <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 }}>
              <T muted size={12}>{t('replyingTo')} {replyTo.person.name}</T>
              <Press onPress={() => setReplyTo(null)} hitSlop={8}><Icon name="close" size={16} color={colors.muted} /></Press>
            </View>
          ) : null}
          {/* Quick reactions, like TikTok: one tap puts the emoji in the comment. */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 8, paddingTop: 8 }}>
            {['😂', '😍', '🔥', '😭', '👏', '❤️', '😮', '🥹'].map((e) => (
              <Press key={e} onPress={() => { setDraft((d) => d + e); input.current?.focus(); }} hitSlop={4} scaleTo={0.8}><T style={{ fontSize: 26 }}>{e}</T></Press>
            ))}
          </View>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 8 }}>
            {account.listener?.artist
              ? <Avatar name={account.listener.artist.name} uri={account.listener.artist.avatar || undefined} size={32} />
              : <Avatar name={account.listener?.name || ''} uri={account.listener?.avatar || undefined} size={32} />}
            <TextInput ref={input} value={draft} onChangeText={setDraft} placeholder={replyTo ? t('addReply') : t('addComment')} placeholderTextColor={colors.faint} maxLength={500} onSubmitEditing={send} returnKeyType="send" blurOnSubmit={false}
              style={{ flex: 1, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 14, writingDirection: 'auto', outlineStyle: 'none' } as any} />
            {draft.trim() ? <Press onPress={send} hitSlop={8}><Icon name="arrow-up-circle" size={34} color="#fe2c55" /></Press> : null}
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}
