// "Repost to followers", over the name: it comes up by itself on some waves (after a few seconds) and right after a
// like. Then your note with it, and everyone who reposted.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Animated, { Easing, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inWaves, useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { patchWave, setRepost, type Wave } from '../lib/waves';
import { useFresh } from '../lib/fresh';
import { Avatar, Icon, Press, T } from './ui';

const EMOJI = ['😂', '😍', '🔥', '👏', '😮', '🥹', '💯', '🤍'];
type Row = { person: { id: number; name: string; username: string; avatar: string; verified?: boolean }; at: string; note: string; mine: boolean; following: boolean; likes: number; liked: boolean };
type List = { total: number; following: number; items: Row[]; more?: boolean };
const PAGE = 60;

export const useMe = () => { const { listener, asArtist } = useAccount(); const a = asArtist && listener?.artist ? inWaves(listener.artist) : listener; return { name: a?.name || '', avatar: (a as any)?.avatar || '' }; };

export function RepostNudge({ wave, active, onRepost }: { wave: Wave; active: boolean; onRepost: () => void }) {
  const { token } = useAccount();
  const { t, rtl } = useSettings();
  const [up, setUp] = useState(false);
  const told = useRef(false);
  const can = Boolean(token) && !wave.mine && !wave.noRepost && (!wave.visibility || wave.visibility === 'everyone');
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

/** Your words with it: a card over the keyboard with your face, a name (@) or an emoji to put in, and Add. */
export function NoteCard({ wave, me, onClose }: { wave: Wave; me: { name: string; avatar: string }; onClose: () => void }) {
  const { token } = useAccount();
  const { t, rtl, font } = useSettings();
  const insets = useSafeAreaInsets();
  const was = wave.myNote || '';
  const [text, setText] = useState(was); const [faces, setFaces] = useState(false);
  const input = useRef<any>(null);
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const note = text.trim(); const can = note !== was;
  const save = () => {
    if (!can) return;
    setRepost(wave, true, token, note).catch((e) => Alert.alert(e?.message || t('somethingWrong')));
    onClose();
  };
  const put = (x: string) => { setText((v) => (v + x).slice(0, 80)); input.current?.focus(); };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end', alignItems: 'center', paddingBottom: Platform.OS === 'ios' ? 0 : insets.bottom }}>
        <Pressable onPress={onClose} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <T size={14.5} style={{ color: 'rgba(255,255,255,0.9)', textAlign: 'center', marginBottom: 12 }}>{t('noteToRepost')}</T>
        <View style={{ width: '84%', maxWidth: 420, minHeight: 122, borderRadius: 20, padding: 12, backgroundColor: '#3a3a3c', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: dir, gap: 10 }}>
            <Avatar name={me.name} uri={me.avatar || undefined} size={40} />
            <TextInput ref={input} autoFocus value={text} onChangeText={setText} maxLength={80} multiline placeholder={t('saySomethingDots')} placeholderTextColor="rgba(255,255,255,0.45)" selectionColor="#fe2c55"
              style={{ flex: 1, color: '#fff', fontSize: 16, fontFamily: font.regular, paddingTop: 9, paddingBottom: 0, maxHeight: 92, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
          </View>
          {faces ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>{EMOJI.map((e) => <Press key={e} onPress={() => put(e)} hitSlop={4} accessibilityLabel={e}><T size={24} style={{ lineHeight: 30 }}>{e}</T></Press>)}</View> : null}
          <View style={{ flexDirection: dir, justifyContent: 'flex-end', alignItems: 'center', gap: 18, marginTop: 10 }}>
            <Press onPress={() => put('@')} hitSlop={8} accessibilityLabel={t('mentionWord')}><Icon name="at" size={24} color="#fff" /></Press>
            <Press onPress={() => setFaces((x) => !x)} hitSlop={8} accessibilityLabel="Emoji"><Icon name="happy-outline" size={24} color="#fff" /></Press>
            <Press haptic onPress={save} disabled={!can} scaleTo={0.95} accessibilityState={{ disabled: !can }} style={{ height: 38, minWidth: 68, paddingHorizontal: 18, borderRadius: 19, backgroundColor: '#fe2c55', opacity: can ? 1 : 0.45, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: '#fff' }}>{t(was ? 'save' : 'addShort')}</T></Press>
          </View>
        </View>
        <Press onPress={onClose} hitSlop={10} accessibilityLabel={t('closeWord')} style={{ marginTop: 16, marginBottom: 52, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(58,58,60,0.95)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={20} color="#fff" /></Press>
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
  // Brought up to date as far as it's been read; the next ones come as the end nears.
  const held = useRef(0); held.current = r?.items.length || 0; const busy = useRef(false);
  const load = () => api<List>(`/api/app/w/waves/${wave.id}/reposts?limit=${Math.min(200, Math.max(PAGE, held.current))}`, { token }).then((n) => setR((x) => (x && x.items.length > n.items.length && n.more ? { ...n, items: [...n.items, ...x.items.slice(n.items.length).filter((i) => !n.items.some((k) => k.person.id === i.person.id))] } : n))).catch(() => setR((x) => x || { total: 0, following: 0, items: [] }));
  const further = () => {
    if (!r?.more || busy.current) return;
    busy.current = true;
    api<List>(`/api/app/w/waves/${wave.id}/reposts?skip=${r.items.length}&limit=${PAGE}`, { token }).then((n) => setR((x) => (x ? { ...n, items: [...x.items, ...n.items.filter((i) => !x.items.some((k) => k.person.id === i.person.id))] } : n))).catch(() => {}).finally(() => { busy.current = false; });
  };
  useFresh(load, { every: 10, mine: false });
  useEffect(() => { load(); }, [wave.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const say = (x: string) => { setToast(x); setTimeout(() => setToast(''), 1600); };
  const heart = (row: Row) => {
    const on = !row.liked;
    setR((x) => x && { ...x, items: x.items.map((i) => (i.person.id === row.person.id ? { ...i, liked: on, likes: Math.max(0, i.likes + (on ? 1 : -1)) } : i)) });
    api(`/api/app/w/waves/${wave.id}/reposts/${row.person.id}/like`, { method: on ? 'POST' : 'DELETE', token }).catch(load);
  };
  const remove = () => Alert.alert(t('deleteRepostQ'), undefined, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => {
    setRepost(wave, false, token).catch((e) => { say(e?.message || t('somethingWrong')); load(); });
    setR((x) => x && { ...x, total: Math.max(0, x.total - 1), items: x.items.filter((i) => !i.mine) });
    say(t('deletedWord')); setTimeout(onClose, 900);
  } }]);
  // To yours: its words. To someone else's: a comment that names them.
  const send = async () => {
    const v = text.trim(); if (!v && wave.reposted) return;
    setText('');
    try {
      if (to && !to.mine) { await api(`/api/app/w/waves/${wave.id}/comments`, { method: 'POST', token, body: { body: ('@' + (to.person.username || to.person.name) + ' ' + v).slice(0, 500) } }); patchWave(wave.id, { comments: wave.comments + 1 }); say(t('sentWord')); }
      else { await setRepost(wave, true, token, v); await load(); }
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
            // Plain scrolling, not a FlatList: inside the feed's own list one of those stops scrolling by itself.
            <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingVertical: 10 }} scrollEventThrottle={100}
              onScroll={(e) => { const n = e.nativeEvent; if (n.contentSize.height - n.contentOffset.y - n.layoutMeasurement.height < 500) further(); }}>
              {r.items.length ? null : <T size={14} style={{ color: 'rgba(255,255,255,0.6)', textAlign: 'center', padding: 24 }}>{t('noReposts')}</T>}
              {r.items.map((i) => (
                <View key={i.person.id} style={{ flexDirection: dir, gap: 11, paddingHorizontal: 14, paddingVertical: 9 }}>
                  <Press onPress={() => { onClose(); router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(i.person.id) } }); }} style={{ alignSelf: 'flex-start' }}>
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
              ))}
            </ScrollView>
          )}
          {/* On your own wave there's nothing to repost: only a reply to someone. */}
          {wave.mine || wave.noRepost ? !to && <View style={{ height: insets.bottom }} /> : null}
          {(wave.mine || wave.noRepost) && !to ? null : <View style={{ flexDirection: dir, alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 6 }}>
            <Avatar name={me.name} uri={me.avatar || undefined} size={34} />
            <View style={{ flex: 1, height: 40, borderRadius: 20, backgroundColor: '#38383b', flexDirection: dir, alignItems: 'center', paddingHorizontal: 14, gap: 12 }}>
              <TextInput ref={input} autoFocus={wave.mine || wave.noRepost} value={text} onChangeText={setText} maxLength={80} onSubmitEditing={send} returnKeyType="send" placeholder={to && !to.mine ? t('replyingToName', { name: to.person.name }) : t('addToRepost')} placeholderTextColor="rgba(255,255,255,0.45)" selectionColor="#fe2c55"
                style={{ flex: 1, color: '#fff', fontSize: 14.5, fontFamily: font.medium, textAlign: rtl ? 'right' : 'left', paddingVertical: 0 }} />
              <Press onPress={() => setText((x) => (x + '@').slice(0, 80))} hitSlop={8} accessibilityLabel={t('mentionWord')}><Icon name="at" size={20} color="#fff" /></Press>
            </View>
            {(!wave.reposted && !wave.mine && !wave.noRepost) || text.trim() ? <Press onPress={send} scaleTo={0.95} style={{ height: 36, borderRadius: 18, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: '#fe2c55' }}><T weight="bold" size={14} style={{ color: '#fff' }}>{wave.reposted || to ? t('send') : t('repostWave')}</T></Press> : null}
          </View>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
