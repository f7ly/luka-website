// "Repost to followers", over the name: it comes up by itself on some waves (after a few seconds) and right after a
// like. Then your note with it, and everyone who reposted.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Animated, { Easing, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inWaves, useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { patchWave, toggle, type Wave } from '../lib/waves';
import { useFresh } from '../lib/fresh';
import { Avatar, Icon, Press, T } from './ui';

const EMOJI = ['😂', '😍', '🔥', '👏', '😮', '🥹', '💯', '🤍'];
type Row = { person: { id: number; name: string; username: string; avatar: string; verified?: boolean }; at: string; note: string; mine: boolean; following: boolean; likes: number; liked: boolean };
type List = { total: number; following: number; items: Row[] };

export const useMe = () => { const { listener, asArtist } = useAccount(); const a = asArtist && listener?.artist ? inWaves(listener.artist) : listener; return { name: a?.name || '', avatar: (a as any)?.avatar || '' }; };

export function RepostNudge({ wave, active, onRepost }: { wave: Wave; active: boolean; onRepost: () => void }) {
  const { token } = useAccount();
  const { t, rtl } = useSettings();
  const [up, setUp] = useState(false);
  const told = useRef(false);
  const can = Boolean(token) && !wave.mine && (!wave.visibility || wave.visibility === 'everyone');
  const offer = () => { setUp(true); if (!told.current) { told.current = true; api(`/api/app/w/waves/${wave.id}/repost-offer`, { method: 'POST', token, body: {} }).catch(() => {}); } };
  // By itself, a few seconds in, on the waves the server chose.
  useEffect(() => {
    if (!active) { setUp(false); return; }
    if (!can || !wave.nudge || wave.reposted) return;
    const id = setTimeout(offer, 3200);
    return () => clearTimeout(id);
  }, [active, wave.nudge, can]); // eslint-disable-line react-hooks/exhaustive-deps
  // Just liked: a good moment for it.
  const liked = useRef(wave.liked);
  useEffect(() => { const now = wave.liked && !liked.current; liked.current = wave.liked; if (now && active && can && !wave.reposted) { const id = setTimeout(offer, 350); return () => clearTimeout(id); } }, [wave.liked]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!can) return null;
  const took = () => { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); onRepost(); api(`/api/app/w/waves/${wave.id}/repost-offer`, { method: 'POST', token, body: { took: true } }).catch(() => {}); };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return up && !wave.reposted ? (
    <Animated.View key="offer" entering={ZoomIn.duration(260).easing(Easing.out(Easing.back(1.4)))} exiting={FadeOut.duration(150)} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', marginBottom: 4 }}>
      <Press onPress={took} scaleTo={0.95} style={{ flexDirection: dir, alignItems: 'center', gap: 5, height: 28, borderRadius: 7, paddingHorizontal: 9, backgroundColor: 'rgba(70,70,70,0.78)' }}>
        <Icon name="repeat" size={15} color="#fff" /><T weight="bold" size={13.5} style={{ color: '#fff' }}>{t('repostToFollowers')}</T>
      </Press>
    </Animated.View>
  ) : null;
}

/** Your note on it, like Instagram's: your face in the middle with the words in a bubble over it, faces to tap, Save. */
export function NoteCard({ wave, me, onClose }: { wave: Wave; me: { name: string; avatar: string }; onClose: () => void }) {
  const { token } = useAccount();
  const { t, rtl, font } = useSettings();
  const insets = useSafeAreaInsets();
  const was = wave.myNote || '';
  const [text, setText] = useState(was);
  const save = () => {
    const note = text.trim();
    if (note !== was) { patchWave(wave.id, { reposted: true, myNote: note }); api(`/api/app/w/waves/${wave.id}/repost`, { method: 'POST', token, body: { note } }).catch((e) => { patchWave(wave.id, { myNote: was }); Alert.alert(e?.message || t('somethingWrong')); }); }
    onClose();
  };
  const remove = () => { patchWave(wave.id, { reposted: false, myNote: '' }); toggle(wave.id, 'repost', false, token); onClose(); };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.72)' }}>
        <Pressable onPress={onClose} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ minWidth: 120, maxWidth: '74%', borderRadius: 22, backgroundColor: '#3a3a3e', paddingHorizontal: 18, paddingVertical: 11, zIndex: 2 }}>
            <TextInput autoFocus value={text} onChangeText={setText} maxLength={80} multiline placeholder={t('addThought')} placeholderTextColor="rgba(255,255,255,0.5)" selectionColor="#fff"
              style={{ color: '#fff', fontSize: 16, fontFamily: font.medium, paddingVertical: 0, minWidth: 90, maxHeight: 84, textAlign: 'center', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
          </View>
          <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: '#3a3a3e', marginTop: -4, marginBottom: 1, transform: [{ translateX: -26 }] }} />
          <View>
            <Avatar name={me.name} uri={me.avatar || undefined} size={112} />
            <View style={{ position: 'absolute', right: 0, bottom: 0, width: 36, height: 36, borderRadius: 18, backgroundColor: '#7a3df0', alignItems: 'center', justifyContent: 'center' }}><Image source={require('../../assets/repost.png')} style={{ width: 25, height: 25 }} /></View>
          </View>
        </View>
        <View style={{ paddingHorizontal: 14, paddingBottom: Math.max(12, Platform.OS === 'ios' ? 12 : insets.bottom), gap: 14 }}>
          <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'center', gap: 5 }}>
            <T size={12.5} style={{ color: 'rgba(255,255,255,0.65)' }}>{t('youReposted')}</T>
            <Press onPress={remove} hitSlop={10}><T weight="bold" size={12.5} style={{ color: '#fff' }}>{t('delete')}</T></Press>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>{EMOJI.map((e) => <Press key={e} onPress={() => setText((x) => (x + e).slice(0, 80))} hitSlop={4} accessibilityLabel={e}><T size={27}>{e}</T></Press>)}</View>
          <Press onPress={save} scaleTo={0.97} style={{ height: 46, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: '#000' }}>{t('save')}</T></Press>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Everyone who reposted it: the people you follow first, a heart on each, a reply, and yours to delete. */
export function Reposts({ wave, me, onClose }: { wave: Wave; me: { name: string; avatar: string }; onClose: () => void }) {
  const { token } = useAccount();
  const { t, rtl, font } = useSettings();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [r, setR] = useState<List | null>(null);
  const [text, setText] = useState('');
  const [to, setTo] = useState<Row | null>(null);
  const [toast, setToast] = useState('');
  const input = useRef<any>(null);
  const load = () => api<List>(`/api/app/w/waves/${wave.id}/reposts`, { token }).then(setR).catch(() => setR((x) => x || { total: 0, following: 0, items: [] }));
  useFresh(load, { every: 10, mine: false });
  useEffect(() => { load(); }, [wave.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const say = (x: string) => { setToast(x); setTimeout(() => setToast(''), 1600); };
  const heart = (row: Row) => {
    const on = !row.liked;
    setR((x) => x && { ...x, items: x.items.map((i) => (i.person.id === row.person.id ? { ...i, liked: on, likes: Math.max(0, i.likes + (on ? 1 : -1)) } : i)) });
    api(`/api/app/w/waves/${wave.id}/reposts/${row.person.id}/like`, { method: on ? 'POST' : 'DELETE', token }).catch(load);
  };
  const remove = () => Alert.alert(t('deleteRepostQ'), undefined, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => {
    patchWave(wave.id, { reposted: false, myNote: '' }); toggle(wave.id, 'repost', false, token);
    setR((x) => x && { ...x, total: Math.max(0, x.total - 1), items: x.items.filter((i) => !i.mine) });
    say(t('deletedWord')); setTimeout(onClose, 900);
  } }]);
  // To yours: its words. To someone else's: a comment that names them.
  const send = async () => {
    const v = text.trim(); if (!v && wave.reposted) return;
    setText('');
    try {
      if (to && !to.mine) { await api(`/api/app/w/waves/${wave.id}/comments`, { method: 'POST', token, body: { body: ('@' + (to.person.username || to.person.name) + ' ' + v).slice(0, 500) } }); patchWave(wave.id, { comments: wave.comments + 1 }); say(t('sentWord')); }
      else { patchWave(wave.id, { reposted: true, myNote: v }); await api(`/api/app/w/waves/${wave.id}/repost`, { method: 'POST', token, body: { note: v } }); await load(); }
    } catch (e: any) { say(e?.message || t('somethingWrong')); }
    setTo(null); input.current?.blur();
  };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable onPress={onClose} accessibilityLabel={t('closeWord')} style={{ flex: 1 }} />
        {toast ? <View pointerEvents="none" style={{ position: 'absolute', top: '40%', alignSelf: 'center', paddingHorizontal: 22, paddingVertical: 13, borderRadius: 8, backgroundColor: 'rgba(80,80,80,0.95)', zIndex: 5 }}><T weight="bold" size={14} style={{ color: '#fff' }}>{toast}</T></View> : null}
        <View style={{ height: '46%', backgroundColor: '#1f1f21', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 13 }}>
          <T weight="bold" size={16} style={{ color: '#fff', textAlign: 'center' }}>{t('repostsWord')}</T>
          <T size={12} style={{ color: 'rgba(255,255,255,0.5)', textAlign: 'center', marginTop: 3 }}>{r ? t('repostTotals', { n: r.total, f: r.following }) : ' '}</T>
          <Press onPress={onClose} hitSlop={12} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', top: 13, [rtl ? 'left' : 'right']: 14 } as any}><Icon name="close" size={22} color="#fff" /></Press>
          {!r ? <ActivityIndicator color="#fff" style={{ marginTop: 26 }} /> : (
            <FlatList showsVerticalScrollIndicator={false} data={r.items} keyExtractor={(i) => String(i.person.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingVertical: 10 }}
              ListEmptyComponent={<T size={14} style={{ color: 'rgba(255,255,255,0.6)', textAlign: 'center', padding: 24 }}>{t('noReposts')}</T>}
              renderItem={({ item: i }) => (
                <View style={{ flexDirection: dir, gap: 11, paddingHorizontal: 14, paddingVertical: 9 }}>
                  <Press onPress={() => { onClose(); router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(i.person.id) } }); }}>
                    <Avatar name={i.person.name} uri={i.person.avatar || undefined} size={44} />
                    <View style={{ position: 'absolute', right: -3, bottom: -2, width: 19, height: 19, borderRadius: 10, borderWidth: 2, borderColor: '#1f1f21', backgroundColor: '#23a566', alignItems: 'center', justifyContent: 'center' }}><Icon name="repeat" size={10} color="#fff" /></View>
                  </Press>
                  <View style={{ flex: 1, gap: 3 }}>
                    <T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff', textAlign: rtl ? 'right' : 'left' }}>{i.person.name}</T>
                    {i.note ? <T size={14.5} style={{ color: '#fff', textAlign: rtl ? 'right' : 'left', writingDirection: 'auto' as any }}>{i.note}</T> : null}
                    <View style={{ flexDirection: dir, gap: 14 }}>
                      <T size={12.5} style={{ color: 'rgba(255,255,255,0.45)' }}>{ago(i.at)}</T>
                      <Press onPress={() => { setTo(i); input.current?.focus(); }} hitSlop={8}><T weight="bold" size={12.5} style={{ color: 'rgba(255,255,255,0.75)' }}>{t('reply')}</T></Press>
                      {i.mine ? <Press onPress={remove} hitSlop={8}><T weight="bold" size={12.5} style={{ color: 'rgba(255,255,255,0.75)' }}>{t('delete')}</T></Press> : null}
                    </View>
                  </View>
                  <Press haptic onPress={() => heart(i)} hitSlop={8} accessibilityLabel={t('likeWord')} style={{ alignItems: 'center', gap: 1, paddingTop: 3, minWidth: 24 }}>
                    <Icon name={i.liked ? 'heart' : 'heart-outline'} size={19} color={i.liked ? '#fe2c55' : 'rgba(255,255,255,0.6)'} />
                    {i.likes ? <T size={11} style={{ color: 'rgba(255,255,255,0.6)' }}>{i.likes}</T> : null}
                  </Press>
                </View>
              )} />
          )}
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 6 }}>
            <Avatar name={me.name} uri={me.avatar || undefined} size={34} />
            <View style={{ flex: 1, height: 40, borderRadius: 20, backgroundColor: '#38383b', flexDirection: dir, alignItems: 'center', paddingHorizontal: 14, gap: 12 }}>
              <TextInput ref={input} value={text} onChangeText={setText} maxLength={80} onSubmitEditing={send} returnKeyType="send" placeholder={to && !to.mine ? t('replyingToName', { name: to.person.name }) : t('addToRepost')} placeholderTextColor="rgba(255,255,255,0.45)" selectionColor="#fe2c55"
                style={{ flex: 1, color: '#fff', fontSize: 14.5, fontFamily: font.medium, textAlign: rtl ? 'right' : 'left', paddingVertical: 0 }} />
              <Press onPress={() => setText((x) => (x + '@').slice(0, 80))} hitSlop={8} accessibilityLabel={t('mentionWord')}><Icon name="at" size={20} color="#fff" /></Press>
            </View>
            {!wave.reposted || text.trim() ? <Press onPress={send} scaleTo={0.95} style={{ height: 36, borderRadius: 18, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: '#fe2c55' }}><T weight="bold" size={14} style={{ color: '#fff' }}>{wave.reposted ? t('send') : t('repostWave')}</T></Press> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
