// "Repost to followers", over the name: it comes up by itself on some waves (after a few seconds) and right after a
// like. Then your note with it, and everyone who reposted.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Animated, { Easing, FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inWaves, useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { patchWave, setRepost, type Wave } from '../lib/waves';
import { useFresh } from '../lib/fresh';
import { MenuSheet } from './WaveSheets';
import { apart } from '../lib/words';
import { Avatar, Icon, Press, T } from './ui';

const EMOJI = ['😂', '😍', '🔥', '👏', '😮', '🥹', '💯', '🤍'];
type Who = { id: number; artistId?: number; name: string; username: string; avatar: string; verified?: boolean };
type Reply = { id: number; person: Who; to: Who | null; body: string; at: string; mine: boolean; likes: number; liked: boolean };
type Row = { replies?: Reply[]; person: { id: number; name: string; username: string; avatar: string; verified?: boolean }; at: string; note: string; mine: boolean; following: boolean; likes: number; liked: boolean };
type List = { total: number; following: number; items: Row[]; more?: boolean };
const PAGE = 60;

/** Come from a note about a reply: that wave's list opens by itself, once. */
let asked = 0;
export const askReposts = (id: number) => { asked = id; };
export const tookReposts = (id: number) => { const now = asked === id; if (now) asked = 0; return now; };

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
  const { t, rtl, font, colors } = useSettings();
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
            <TextInput ref={input} autoFocus value={text} onChangeText={setText} maxLength={80} multiline placeholder={t('saySomethingDots')} placeholderTextColor="rgba(255,255,255,0.45)" selectionColor={colors.brandOver}
              style={{ flex: 1, color: '#fff', fontSize: 16, fontFamily: font.regular, paddingTop: 9, paddingBottom: 0, maxHeight: 92, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
          </View>
          {faces ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>{EMOJI.map((e) => <Press key={e} onPress={() => put(e)} hitSlop={4} accessibilityLabel={e}><T size={24} style={{ lineHeight: 30 }}>{e}</T></Press>)}</View> : null}
          <View style={{ flexDirection: dir, justifyContent: 'flex-end', alignItems: 'center', gap: 18, marginTop: 10 }}>
            <Press onPress={() => put('@')} hitSlop={8} accessibilityLabel={t('mentionWord')}><Icon name="at" size={24} color="#fff" /></Press>
            <Press onPress={() => setFaces((x) => !x)} hitSlop={8} accessibilityLabel="Emoji"><Icon name="happy-outline" size={24} color="#fff" /></Press>
            <Press haptic onPress={save} disabled={!can} scaleTo={0.95} accessibilityState={{ disabled: !can }} style={{ height: 38, minWidth: 68, paddingHorizontal: 18, borderRadius: 19, backgroundColor: colors.over, opacity: can ? 1 : 0.45, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: colors.overText }}>{t(was ? 'save' : 'addShort')}</T></Press>
          </View>
        </View>
        <Press onPress={onClose} hitSlop={10} accessibilityLabel={t('closeWord')} style={{ marginTop: 16, marginBottom: 52, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(58,58,60,0.95)', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={20} color="#fff" /></Press>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Everyone who reposted it: the people you follow first, a heart on each, and the replies to each right under it (they
 *  stay here, apart from the wave's comments); yours to delete. */
export function Reposts({ wave, me, onClose }: { wave: Wave; me: { name: string; avatar: string }; onClose: () => void }) {
  const { token } = useAccount();
  const { t, rtl, font, colors } = useSettings();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const align = rtl ? 'right' as const : 'left' as const;
  const [r, setR] = useState<List | null>(null);
  const [text, setText] = useState('');
  const [to, setTo] = useState<{ owner: number; person: Who } | null>(null);
  const [toast, setToast] = useState('');
  const [writing, setWriting] = useState(false); const [busySend, setBusySend] = useState(false);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [held, setHeld] = useState<{ row: Row; reply: Reply } | null>(null);
  const input = useRef<any>(null);
  // Once a reply goes in, the list moves to where it stands.
  const list = useRef<any>(null); const tall = useRef(0); const seek = useRef(0);
  // Brought up to date as far as it's been read; the next ones come as the end nears.
  const count = useRef(0); count.current = r?.items.length || 0; const busy = useRef(false);
  const load = () => api<List>(`/api/app/w/waves/${wave.id}/reposts?limit=${Math.min(200, Math.max(PAGE, count.current))}`, { token }).then((n) => setR((x) => (x && x.items.length > n.items.length && n.more ? { ...n, items: [...n.items, ...x.items.slice(n.items.length).filter((i) => !n.items.some((k) => k.person.id === i.person.id))] } : n))).catch(() => setR((x) => x || { total: 0, following: 0, items: [] }));
  const further = () => {
    if (!r?.more || busy.current) return;
    busy.current = true;
    api<List>(`/api/app/w/waves/${wave.id}/reposts?skip=${r.items.length}&limit=${PAGE}`, { token }).then((n) => setR((x) => (x ? { ...n, items: [...x.items, ...n.items.filter((i) => !x.items.some((k) => k.person.id === i.person.id))] } : n))).catch(() => {}).finally(() => { busy.current = false; });
  };
  useFresh(load, { every: 10, mine: false });
  useEffect(() => { load(); }, [wave.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const say = (x: string) => { setToast(x); setTimeout(() => setToast(''), 1600); };
  const need = () => { if (token) return true; onClose(); router.push('/account'); return false; };
  const change = (owner: number, f: (row: Row) => Row) => setR((x) => x && { ...x, items: x.items.map((i) => (i.person.id === owner ? f(i) : i)) });
  const flip = <X extends { liked: boolean; likes: number }>(x: X): X => ({ ...x, liked: !x.liked, likes: Math.max(0, x.likes + (x.liked ? -1 : 1)) });
  const heart = (row: Row) => { if (!need()) return; change(row.person.id, flip); api(`/api/app/w/waves/${wave.id}/reposts/${row.person.id}/like`, { method: row.liked ? 'DELETE' : 'POST', token }).catch(load); };
  const heartReply = (row: Row, y: Reply) => { if (!need() || y.id < 0) return; change(row.person.id, (i) => ({ ...i, replies: (i.replies || []).map((k) => (k.id === y.id ? flip(k) : k)) })); api(`/api/app/w/reposts/replies/${y.id}/like`, { method: y.liked ? 'DELETE' : 'POST', token }).catch(load); };
  const drop = (row: Row, y: Reply) => { change(row.person.id, (i) => ({ ...i, replies: (i.replies || []).filter((k) => k.id !== y.id) })); api(`/api/app/w/reposts/replies/${y.id}`, { method: 'DELETE', token }).then(() => say(t('deletedWord'))).catch((e) => { say(e?.message || t('somethingWrong')); load(); }); };
  const remove = () => Alert.alert(t('deleteRepostQ'), undefined, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'default', onPress: () => {
    setRepost(wave, false, token).catch((e) => { say(e?.message || t('somethingWrong')); load(); });
    setR((x) => x && { ...x, total: Math.max(0, x.total - 1), items: x.items.filter((i) => !i.mine) });
    say(t('deletedWord'));
  } }]);
  const answer = (owner: number, person: Who) => { if (!need()) return; setTo({ owner, person }); setTimeout(() => input.current?.focus(), 30); };
  // Answering someone: it goes under their repost. Otherwise it's your own words with your repost.
  const send = async () => {
    const v = text.trim(); if (busySend || !need() || (!v && (to || wave.reposted))) return;
    const now = to; setText(''); setTo(null); input.current?.blur();
    if (!now) { try { await setRepost(wave, true, token, v); await load(); } catch (e: any) { setText(v); say(e?.message || t('somethingWrong')); } return; }
    setBusySend(true); setOpen((o) => ({ ...o, [now.owner]: true }));
    const wait: Reply = { id: -Date.now(), person: { id: 0, username: '', ...me }, to: now.person.id === now.owner ? null : now.person, body: v, at: new Date().toISOString(), mine: true, likes: 0, liked: false };
    seek.current = now.owner;
    change(now.owner, (i) => ({ ...i, replies: [...(i.replies || []), wait] }));
    try { const { reply } = await api<{ reply: Reply }>(`/api/app/w/waves/${wave.id}/reposts/${now.owner}/replies`, { method: 'POST', token, body: { body: v, to: now.person.id } }); change(now.owner, (i) => ({ ...i, replies: (i.replies || []).filter((k) => k.id !== reply.id).map((k) => (k.id === wait.id ? reply : k)) })); }
    catch (e: any) { change(now.owner, (i) => ({ ...i, replies: (i.replies || []).filter((k) => k.id !== wait.id) })); setText(v); setTo(now); say(e?.message || t('somethingWrong')); }
    finally { setBusySend(false); }
  };
  const visit = (p: Who) => { if (!p.id) return; onClose(); router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } }); };
  const soft = 'rgba(255,255,255,0.45)';
  const like = (x: { liked: boolean; likes: number }, go: () => void) => (
    <Press haptic onPress={go} hitSlop={8} accessibilityLabel={t('likeWord')} accessibilityState={{ selected: x.liked }} style={{ alignItems: 'center', gap: 1, paddingTop: 3, minWidth: 24 }}>
      <Icon name={x.liked ? 'heart' : 'heart-outline'} size={19} color={x.liked ? colors.brandOver : 'rgba(255,255,255,0.6)'} />
      {x.likes ? <T size={11} style={{ color: 'rgba(255,255,255,0.6)' }}>{x.likes}</T> : null}
    </Press>
  );
  const word = (label: string, go: () => void) => <Press onPress={go} hitSlop={8}><T weight="bold" size={12.5} style={{ color: 'rgba(255,255,255,0.75)' }}>{label}</T></Press>;
  const answers = (i: Row) => {
    const all = i.replies || []; const shown = open[i.person.id] || all.length <= 3 ? all : all.slice(0, 2);
    return all.length ? (
      <View style={{ [rtl ? 'marginRight' : 'marginLeft']: 69 } as any}>
        {shown.map((y) => (
          <Animated.View key={y.id} entering={y.id < 0 ? FadeIn.duration(180) : undefined}>
            <Pressable onLongPress={() => { if (y.id > 0 && (y.mine || i.mine)) { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); setHeld({ row: i, reply: y }); } }} delayLongPress={350} style={{ flexDirection: dir, gap: 9, [rtl ? 'paddingLeft' : 'paddingRight']: 14, paddingVertical: 7, opacity: y.id < 0 ? 0.6 : 1 } as any}>
              <Press onPress={() => visit(y.person)} style={{ alignSelf: 'flex-start' }}><Avatar name={y.person.name} uri={y.person.avatar || undefined} size={26} /></Press>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
                  <T weight="bold" size={13.5} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{apart(y.person.name)}</T>
                  {y.to ? <><Icon name={rtl ? 'caret-back' : 'caret-forward'} size={9} color={soft} /><T weight="bold" size={13.5} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{apart(y.to.name)}</T></> : null}
                </View>
                <T size={14.5} style={{ color: '#fff', textAlign: align, writingDirection: 'auto' as any }}>{y.body}</T>
                <View style={{ flexDirection: dir, gap: 14, marginTop: 2 }}><T size={12.5} style={{ color: soft }}>{ago(y.at)}</T>{y.id > 0 ? word(t('reply'), () => answer(i.person.id, y.person)) : null}</View>
              </View>
              {like(y, () => heartReply(i, y))}
            </Pressable>
          </Animated.View>
        ))}
        {all.length > 3 ? <Press onPress={() => setOpen((o) => ({ ...o, [i.person.id]: !o[i.person.id] }))} hitSlop={6} style={{ flexDirection: dir, alignItems: 'center', gap: 5, paddingVertical: 6 }}><T weight="bold" size={12.5} style={{ color: soft }}>{open[i.person.id] ? t('hideReplies') : t('moreRepliesN', { n: all.length - 2 })}</T><Icon name={open[i.person.id] ? 'chevron-up' : 'chevron-down'} size={13} color={soft} /></Press> : null}
      </View>
    ) : null;
  };
  const own = Boolean(wave.mine || wave.noRepost);
  const can = to ? Boolean(text.trim()) : !wave.reposted || Boolean(text.trim());
  const at = <Press key="at" onPress={() => { setText((x) => (x + '@').slice(0, 300)); input.current?.focus(); }} hitSlop={8} accessibilityLabel={t('mentionWord')}><Icon name="at" size={21} color="#fff" /></Press>;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable onPress={onClose} accessibilityLabel={t('closeWord')} style={{ flex: 1 }} />
        {toast ? <View pointerEvents="none" style={{ position: 'absolute', top: '40%', alignSelf: 'center', paddingHorizontal: 22, paddingVertical: 13, borderRadius: 8, backgroundColor: 'rgba(80,80,80,0.95)', zIndex: 5 }}><T weight="bold" size={14} style={{ color: '#fff' }}>{toast}</T></View> : null}
        <View style={{ height: writing ? '62%' : '58%', backgroundColor: '#1f1f21', borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 13 }}>
          <T weight="bold" size={16} style={{ color: '#fff', textAlign: 'center' }}>{t('repostsWord')}</T>
          <T size={12} style={{ color: 'rgba(255,255,255,0.5)', textAlign: 'center', marginTop: 3 }}>{r ? t('repostTotals', { n: r.total, f: r.following }) : ' '}</T>
          <Press onPress={onClose} hitSlop={12} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', top: 13, [rtl ? 'left' : 'right']: 14 } as any}><Icon name="close" size={22} color="#fff" /></Press>
          {!r ? <View style={{ flex: 1 }}><ActivityIndicator color="#fff" style={{ marginTop: 26 }} /></View> : (
            // Plain scrolling, not a FlatList: inside the feed's own list one of those stops scrolling by itself.
            <ScrollView ref={list} style={{ flex: 1, marginTop: 8 }} onLayout={(e) => { tall.current = e.nativeEvent.layout.height; }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 2, paddingBottom: 10 }} scrollEventThrottle={100}
              onScroll={(e) => { const n = e.nativeEvent; if (n.contentSize.height - n.contentOffset.y - n.layoutMeasurement.height < 500) further(); }}>
              {r.items.length ? null : <T size={14} style={{ color: 'rgba(255,255,255,0.6)', textAlign: 'center', padding: 24 }}>{t('noReposts')}</T>}
              {r.items.map((i) => (
                <View key={i.person.id} onLayout={(e) => { const l = e.nativeEvent.layout; if (seek.current === i.person.id) { seek.current = 0; list.current?.scrollTo({ y: Math.max(0, l.y + l.height - tall.current + 16), animated: true }); } }}>
                <View style={{ flexDirection: dir, gap: 11, paddingHorizontal: 14, paddingVertical: 9 }}>
                  <Press onPress={() => visit(i.person)} style={{ alignSelf: 'flex-start' }}>
                    <Avatar name={i.person.name} uri={i.person.avatar || undefined} size={44} />
                    <View style={{ position: 'absolute', right: -3, bottom: -2, width: 19, height: 19, borderRadius: 10, borderWidth: 2, borderColor: '#1f1f21', backgroundColor: '#23a566', alignItems: 'center', justifyContent: 'center' }}><Icon name="repeat" size={10} color="#fff" /></View>
                  </Press>
                  <View style={{ flex: 1, gap: 3 }}>
                    <T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff', textAlign: align }}>{i.person.name}</T>
                    {i.note ? <T size={14.5} style={{ color: '#fff', textAlign: align, writingDirection: 'auto' as any }}>{i.note}</T> : null}
                    <View style={{ flexDirection: dir, gap: 14 }}>
                      <T size={12.5} style={{ color: soft }}>{ago(i.at)}</T>
                      {word(t('reply'), () => answer(i.person.id, i.person))}
                      {i.mine ? word(t('delete'), remove) : null}
                    </View>
                  </View>
                  {like(i, () => heart(i))}
                </View>
                {answers(i)}
                </View>
              ))}
            </ScrollView>
          )}
          {/* On your own wave there's nothing to repost: only a reply to someone. */}
          {own && !to ? <View style={{ height: insets.bottom }} /> : (
            <View style={{ paddingTop: 8, paddingBottom: writing ? 8 : insets.bottom + 6, gap: 9 }}>
              {writing ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 18 }}>{EMOJI.map((e) => <Press key={e} onPress={() => setText((x) => (x + e).slice(0, 300))} hitSlop={4} scaleTo={0.85} accessibilityLabel={e}><T size={23} style={{ lineHeight: 30 }}>{e}</T></Press>)}</View> : null}
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 9, paddingHorizontal: 12 }}>
                <Avatar name={me.name} uri={me.avatar || undefined} size={34} />
                <View style={{ flex: 1, minHeight: 40, borderRadius: 20, backgroundColor: '#38383b', flexDirection: dir, alignItems: 'center', paddingHorizontal: 14, gap: 13 }}>
                  <TextInput ref={input} autoFocus={own} value={text} onChangeText={setText} maxLength={to ? 300 : 80} onFocus={() => setWriting(true)} onBlur={() => { setWriting(false); if (!text.trim()) setTo(null); }} onSubmitEditing={send} returnKeyType="send" placeholder={to ? t('replyingToName', { name: to.person.name }) : t('addToRepost')} placeholderTextColor={soft} selectionColor={colors.brandOver} accessibilityLabel={to ? t('reply') : t('addToRepost')}
                    style={{ flex: 1, minWidth: 0, color: '#fff', fontSize: 14.5, fontFamily: font.medium, textAlign: align, paddingVertical: 0, height: 40, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
                  {writing ? null : [at, <Press key="face" onPress={() => input.current?.focus()} hitSlop={8} accessibilityLabel="Emoji"><Icon name="happy-outline" size={21} color="#fff" /></Press>]}
                </View>
                {!writing && can ? <Press onPress={send} scaleTo={0.95} style={{ height: 36, borderRadius: 18, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: colors.over }}><T weight="bold" size={14} style={{ color: colors.overText }}>{wave.reposted || to ? t('send') : t('repostWave')}</T></Press> : null}
              </View>
              {writing ? (
                <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'flex-end', gap: 20, paddingHorizontal: 14 }}>
                  {at}
                  <Press onPress={send} disabled={!can} scaleTo={0.94} accessibilityLabel={t('send')} accessibilityState={{ disabled: !can }} style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: colors.over, opacity: can ? 1 : 0.4, alignItems: 'center', justifyContent: 'center' }}><Icon name="arrow-up" size={18} color={colors.overText} /></Press>
                </View>
              ) : null}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
      <MenuSheet inside open={Boolean(held)} onClose={() => setHeld(null)} title={held?.reply.body} items={held ? [{ icon: 'trash-outline', label: t('delete'), danger: true, onPress: () => drop(held.row, held.reply) }] : []} />
    </Modal>
  );
}
