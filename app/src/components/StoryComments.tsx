// What people say under a story, like Instagram's: the last one stands on the story beside its writer's picture
// (or the words the story went up with); a tap opens all of them, with the box to write right above the keyboard.
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeOut, runOnJS, useAnimatedKeyboard, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inWaves, useAccount } from '../lib/account';
import { api } from '../lib/api';
import { onLive } from '../lib/live';
import { Night, useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import type { Story, StoryOwner } from '../lib/stories';
import { byTalk, lastSaid, mentionAt, putMention, stillAnswering, type Said } from '../lib/storySaid';
import { apart } from '../lib/words';
import { LoadFailed } from './LoadFailed';
import { RichText } from './RichText';
import { StoryRing } from './StoryTray';
import { MenuSheet, reportReasons, toast, ToastHost, type MenuItem } from './WaveSheets';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

type Page = { comments: Said[]; author?: Said['person'] | null; open: boolean };
type Person = { id: number; name: string; username: string; avatar: string; verified?: boolean; following?: boolean };
const EMOJI = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];
const SOFT = 'rgba(255,255,255,0.1)';
const kept = new Map<string, Page>();

/** On the story: the last one said, small, beside its writer's picture. */
export function StorySaid({ story, owner, onPress, onTouchStart }: { story: Story; owner: StoryOwner; onPress: () => void; onTouchStart: () => void }) {
  const { rtl, t } = useSettings(); const said = lastSaid(story, owner);
  if (!said) return null;
  return (
    <View onTouchStart={onTouchStart} pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: 12, flexDirection: rtl ? 'row-reverse' : 'row' }}>
      <Press onPress={onPress} scaleTo={0.97} hitSlop={8} accessibilityLabel={t('commentsWord') + ': ' + said.body} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 6, maxWidth: '88%' }}>
        <Avatar name={said.name} uri={said.avatar || undefined} size={28} />
        <View style={{ flexShrink: 1, minHeight: 30, justifyContent: 'center', borderRadius: 15, backgroundColor: 'rgba(58,58,62,0.78)', paddingHorizontal: 12, paddingVertical: 5 }}>
          <T weight="medium" size={13.5} numberOfLines={2} style={{ color: '#fff', writingDirection: 'auto' as any }}>{said.body}</T>
        </View>
      </Press>
    </View>
  );
}

type Props = { story: Story; owner: StoryOwner; onClose: () => void; /** How many now, and the last. */ onSaid: (id: number, comments: number, comment: Story['comment']) => void; onProfile: (id: number, artistId?: number) => void };
export function StoryComments(props: Props) { return <Night><Sheet {...props} /></Night>; }

function Sheet({ story, owner, onClose, onSaid, onProfile }: Props) {
  const { t, rtl, colors, font } = useSettings(); const account = useAccount(); const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const me = account.listener; const face = me?.artist ? inWaves(me.artist) : me; const key = (me?.id || 0) + ':' + story.id;
  const [page, setPageOnly] = useState<Page | null>(() => kept.get(key) || null); const [failed, setFailed] = useState(false);
  const pageNow = useRef(page); const tell = useRef(onSaid); tell.current = onSaid;
  const setPage = (change: (p: Page) => Page) => {
    const next = change(pageNow.current || { comments: [], open: true }); pageNow.current = next; setPageOnly(next); kept.set(key, next); if (kept.size > 40) kept.delete(kept.keys().next().value as string);
    const real = next.comments.filter((c) => c.id > 0); const last = real[0]; tell.current(story.id, real.length, last ? { id: last.id, body: last.body, name: last.person.name, avatar: last.person.avatar } : undefined);
  };
  const url = `/api/app/w/stories/${story.id}/comments`;
  const reads = useRef(0);
  const read = () => {
    const turn = ++reads.current;
    return api<Page>(url, { token: account.token }).then((r) => { if (turn !== reads.current) return; setFailed(false); setPage((p) => ({ ...r, comments: [...p.comments.filter((c) => c.id < 0), ...r.comments] })); }).catch(() => { if (!pageNow.current) setFailed(true); });
  };
  // New ones come by themselves while it's open.
  useEffect(() => {
    read();
    const off = onLive((n) => { if (n.t === 'story' && Number(n.id) === story.id) read(); });
    const clock = setInterval(() => { if (AppState.currentState === 'active') read(); }, 12e3);
    return () => { reads.current = -1e9; off(); clearInterval(clock); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [draft, setDraft] = useState(''); const input = useRef<any>(null); const [focused, setFocused] = useState(false);
  const [answering, setAnswering] = useState<Said | null>(null); const [changing, setChanging] = useState<Said | null>(null);
  const write = (words: string) => { setDraft(words); if (answering && !stillAnswering(words, answering.person.username)) setAnswering(null); if (!words && changing) setChanging(null); };
  const answer = (c: Said) => { setChanging(null); setAnswering(c); setDraft('@' + c.person.username + ' '); input.current?.focus(); };
  const change = (c: Said) => { setAnswering(null); setChanging(c); setDraft(c.body); input.current?.focus(); };
  const temp = useRef(0);
  const send = async () => {
    const body = draft.trim(); if (!body || !me) return;
    const was = { draft, answering, changing }; setDraft(''); input.current?.focus(); setAnswering(null); setChanging(null);
    const back = (problem: any) => { toast(problem?.message || t('somethingWrong')); setDraft((d) => d || was.draft); setAnswering(was.answering); setChanging(was.changing); };
    reads.current++;
    if (was.changing) {
      const { id, body: before } = was.changing; const put = (words: string) => setPage((p) => ({ ...p, comments: p.comments.map((c) => (c.id === id ? { ...c, body: words } : c)) })); put(body);
      api(`/api/app/w/stories/comments/${id}`, { method: 'PATCH', token: account.token, body: { body } }).catch((e) => { put(before); back(e); });
      return;
    }
    const id = --temp.current; const under = was.answering && was.answering.id > 0 ? was.answering : null;
    const mine: Said = { id, body, at: new Date().toISOString(), mine: true, author: story.mine, parentId: under ? under.parentId || under.id : null, person: { id: me.id, artistId: me.artist?.id, name: face?.name || '', username: face?.username || '', avatar: face?.avatar || '', verified: Boolean(face?.verified) } };
    setPage((p) => ({ ...p, comments: [mine, ...p.comments] })); list.current?.scrollTo?.({ y: 0, animated: true });
    try {
      const r = await api<{ comment: Said }>(url, { method: 'POST', token: account.token, body: { body, ...(under ? { parentId: under.id } : {}) } });
      reads.current++; setPage((p) => ({ ...p, comments: [{ ...r.comment, k: id }, ...p.comments.filter((c) => c.id !== id && c.id !== r.comment.id)] }));
    } catch (e) { setPage((p) => ({ ...p, comments: p.comments.filter((c) => c.id !== id) })); back(e); }
  };
  const drop = (c: Said) => {
    const before = pageNow.current; reads.current++; setPage((p) => ({ ...p, comments: p.comments.filter((x) => x.id !== c.id && x.parentId !== c.id) }));
    api(`/api/app/w/stories/comments/${c.id}`, { method: 'DELETE', token: account.token }).catch((e: any) => { if (before) setPage(() => before); toast(e?.message || t('somethingWrong')); });
  };
  const [menu, setMenu] = useState<{ title?: string; items: MenuItem[] } | null>(null);
  const more = (c: Said) => {
    if (c.id < 0) return; const items: MenuItem[] = [{ icon: 'copy-outline', label: t('copyWord'), onPress: () => { Clipboard.setStringAsync(c.body).catch(() => {}); toast(t('copied')); } }];
    if (c.id > 0 && c.change) items.push({ icon: 'create-outline', label: t('editWord'), onPress: () => change(c) });
    if (c.id > 0 && !c.mine) items.push({ icon: 'flag-outline', label: t('reportComment'), onPress: () => setTimeout(() => setMenu({ title: t('reportWhat'), items: reportReasons(t as any, (reason) => {
      api(`/api/app/w/stories/comments/${c.id}/report`, { method: 'POST', token: account.token, body: { reason } }).then(() => { toast(t('reportSent')); reads.current++; setPage((p) => ({ ...p, comments: p.comments.filter((x) => x.id !== c.id && x.parentId !== c.id) })); }).catch((e: any) => toast(e?.message || t('somethingWrong')));
    }) }), 260) });
    if (c.id > 0 && (c.mine || story.mine)) items.push({ icon: 'trash-outline', label: t('delete'), onPress: () => drop(c) });
    Keyboard.dismiss(); setMenu({ items });
  };

  // @ while writing: the ones you follow, then whoever fits what's typed.
  const typed = mentionAt(draft); const [people, setPeople] = useState<Person[]>([]); const [looking, setLooking] = useState(false);
  useEffect(() => {
    if (typed === undefined || !account.token) { setPeople([]); setLooking(false); return; }
    let on = true; setLooking(true);
    const wait = setTimeout(() => {
      (typed ? api<any>('/api/app/w/search?q=' + encodeURIComponent('@' + typed), { token: account.token }) : api<any>(`/api/app/people/${me?.id}/following`, { token: account.token }).then((r) => ({ people: (r.people || []).map((p: any) => ({ ...p, following: true })) })))
        .then((r) => { if (on) setPeople((r.people || []).filter((p: any) => p.username).slice(0, 20)); }).catch(() => {}).finally(() => { if (on) setLooking(false); });
    }, 180);
    return () => { on = false; clearTimeout(wait); };
  }, [typed]); // eslint-disable-line react-hooks/exhaustive-deps
  const picking = typed !== undefined && (people.length > 0 || looking);

  // Up from the bottom as a card; with the keyboard it reaches both sides and stands higher, with people to pick higher still.
  const keyboard = useAnimatedKeyboard(); const y = useSharedValue(height); const tall = useSharedValue(0); const web = useSharedValue(0);
  useEffect(() => { y.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.cubic) }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { tall.value = withTiming(picking ? 1 : 0, { duration: 220, easing: Easing.out(Easing.cubic) }); }, [picking]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (Platform.OS === 'web') web.value = withTiming(focused ? 1 : 0, { duration: 220 }); }, [focused]); // eslint-disable-line react-hooks/exhaustive-deps
  const closing = useRef(false);
  const close = () => { if (closing.current) return; closing.current = true; Keyboard.dismiss(); y.value = withTiming(height, { duration: 230, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(onClose)(); }); };
  const shut = useRef(close); shut.current = close; const goAway = () => shut.current();
  const card = useAnimatedStyle(() => {
    const up = Math.max(web.value, Math.min(1, Math.max(0, keyboard.height.value) / 220)); const from = height * (0.485 - 0.185 * up);
    const gap = 6 * (1 - up);
    return { top: from + (insets.top + 2 - from) * tall.value, left: gap, right: gap, bottom: gap, transform: [{ translateY: y.value }] };
  });
  const room = useAnimatedStyle(() => ({ paddingBottom: Math.max(insets.bottom + 4, keyboard.height.value + 10) }));
  const shade = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, y.value / (height * 0.6)) }));
  const list = useRef<any>(null); const at = useSharedValue(0); const from = useSharedValue(0); const moving = useSharedValue(false);
  const onList = useAnimatedScrollHandler((e) => { at.value = e.contentOffset.y; });
  const native = Gesture.Native();
  const pull = Gesture.Pan().activeOffsetY([-9999, 8]).failOffsetX([-20, 20]).simultaneousWithExternalGesture(native)
    .onStart(() => { moving.value = false; })
    .onUpdate((e) => { if (!moving.value) { if (at.value > 1 || e.translationY <= 0) return; moving.value = true; from.value = e.translationY; } y.value = Math.max(0, e.translationY - from.value); })
    .onEnd((e) => { if (!moving.value) return; if (y.value > 110 || (e.velocityY > 800 && y.value > 20)) runOnJS(goAway)(); else y.value = withTiming(0, { duration: 180 }); });

  // The words it went up with are its maker's own, the first said. Yours: the ones most talked under first, or the newest.
  const [newest, setNewest] = useState(false); const [order, setOrder] = useState(false);
  const first: Said | null = story.caption ? { id: 0, body: story.caption, at: story.at, mine: story.mine, author: true, parentId: null, person: page?.author || { id: owner.id, artistId: owner.artistId, name: owner.name, username: owner.username, avatar: owner.avatar, verified: owner.verified } } : null;
  const rows = byTalk(page?.comments || [], story.mine && !newest);
  const one = (c: Said, under = false) => (
    <Pressable key={c.k || c.id} onLongPress={() => more(c)} delayLongPress={320} style={{ flexDirection: dir, gap: 11, paddingHorizontal: 14, paddingVertical: 8, ...(under ? { [rtl ? 'paddingRight' : 'paddingLeft']: 62 } : {}) }}>
      <Press onPress={() => onProfile(c.person.id, c.person.artistId)} scaleTo={0.94} accessibilityLabel={c.person.name}>{c.author ? <StoryRing uri={c.person.avatar || undefined} name={c.person.name} size={under ? 28 : 38} fresh /> : <Avatar name={c.person.name} uri={c.person.avatar || undefined} size={under ? 28 : 38} />}</Press>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
          <T weight="bold" size={13} numberOfLines={1} style={{ flexShrink: 1 }} onPress={() => onProfile(c.person.id, c.person.artistId)}>{c.person.username || c.person.name}</T>
          {c.person.verified ? <VerifiedBadge of={c.person as any} tone={c.person.verified as any} size={12} /> : null}
          <T muted size={12.5}>{c.author ? '· ' + t('authorWord') : ago(c.at)}</T>
          {c.hidden ? <Icon name="eye-off-outline" size={13} color={colors.muted} /> : null}
        </View>
        <RichText text={c.body} size={15} style={{ marginTop: 1, textAlign: rtl ? 'right' : 'left' }} />
        <View style={{ flexDirection: dir, gap: 18, marginTop: 4 }}>
          {c.id < 0 ? <T muted weight="semi" size={12.5}>{t('postingWave')}</T> : (<>
            {page?.open !== false && c.person.username ? <Press onPress={() => answer(c)} hitSlop={8}><T muted weight="semi" size={12.5}>{t('reply')}</T></Press> : null}
            {c.id > 0 && c.change ? <Press onPress={() => change(c)} hitSlop={8}><T muted weight="semi" size={12.5}>{t('editWord')}</T></Press> : null}
          </>)}
        </View>
      </View>
    </Pressable>
  );
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' }, shade]}><Pressable onPress={close} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={t('closeWord')} /></Animated.View>
      <GestureDetector gesture={pull}>
        <Animated.View collapsable={false} style={[{ position: 'absolute', borderRadius: 34, overflow: 'hidden', backgroundColor: colors.sheet }, card]}>
          <View style={{ alignSelf: 'center', width: 36, height: 4.5, borderRadius: 3, marginTop: 9, marginBottom: 8, backgroundColor: 'rgba(255,255,255,0.32)' }} />
          {picking ? (
            <ScrollView keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
              {people.map((p) => (
                <Press key={p.id} onPress={() => { setDraft((d) => putMention(d, p.username)); input.current?.focus(); }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 7 }}>
                  <Avatar name={p.name} uri={p.avatar || undefined} size={44} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={14.5} numberOfLines={1} style={{ flexShrink: 1 }}>{p.username}</T>{p.verified ? <VerifiedBadge of={p as any} tone={p.verified as any} size={13} /> : null}</View>
                    <T muted size={13} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{apart(p.name) + (p.following ? ' · ' + t('following') : '')}</T>
                  </View>
                </Press>
              ))}
              {looking ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 16, paddingHorizontal: 28, paddingVertical: 14 }}><ActivityIndicator size="small" color={colors.muted} />{typed ? <T muted size={14}>{t('searchingFor', { q: apart(typed) })}</T> : null}</View> : null}
            </ScrollView>
          ) : (
            <GestureDetector gesture={native}>
              <Animated.ScrollView ref={list} onScroll={onList} scrollEventThrottle={16} bounces={false} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }}>
                {story.mine && page ? (
                  <View style={{ zIndex: 2 }}>
                    <Press onPress={() => setOrder((x) => !x)} hitSlop={8} style={{ flexDirection: dir, alignItems: 'center', gap: 5, alignSelf: rtl ? 'flex-end' : 'flex-start', paddingHorizontal: 16, paddingBottom: 8 }}>
                      <T muted weight="semi" size={13}>{t(newest ? 'newestComments' : 'forYou')}</T><Icon name="chevron-down" size={13} color={colors.muted} />
                    </Press>
                    {order ? (
                      <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(100)} style={{ flexDirection: dir, gap: 8, paddingHorizontal: 14, paddingBottom: 8 }}>
                        {([false, true] as const).map((n) => <Press key={String(n)} onPress={() => { setNewest(n); setOrder(false); }} style={{ height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center', backgroundColor: n === newest ? colors.solid : colors.raised }}><T weight="semi" size={13} style={{ color: n === newest ? colors.solidText : colors.text }}>{t(n ? 'newestComments' : 'forYou')}</T></Press>)}
                      </Animated.View>
                    ) : null}
                  </View>
                ) : null}
                {!page && !failed ? (
                  <View style={{ flexDirection: dir, gap: 11, paddingHorizontal: 14, paddingVertical: 8 }}>
                    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: SOFT }} />
                    <View style={{ flex: 1, gap: 9, paddingTop: 4, alignItems: rtl ? 'flex-end' : 'flex-start' }}><View style={{ width: '82%', height: 13, borderRadius: 4, backgroundColor: SOFT }} /><View style={{ width: '48%', height: 13, borderRadius: 4, backgroundColor: SOFT }} /></View>
                  </View>
                ) : failed && !page ? <LoadFailed again={read} /> : (<>
                  {rows.map((r) => <View key={r.c.k || r.c.id}>{one(r.c)}{r.under.map((u) => one(u, true))}</View>)}
                  {first ? one(first) : null}
                  {!rows.length && !first ? <T muted size={14} style={{ textAlign: 'center', marginTop: 26 }}>{t('noCommentsYet')}</T> : null}
                </>)}
              </Animated.ScrollView>
            </GestureDetector>
          )}
          <Animated.View style={room}>
            {page?.open === false ? <T muted size={14} style={{ textAlign: 'center', paddingVertical: 14 }}>{t('commentsOff')}</T> : (<>
              <View style={{ flexDirection: dir, justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 }}>
                {EMOJI.map((e) => <Press key={e} onPress={() => { write(draft + e); input.current?.focus(); }} hitSlop={6} scaleTo={0.8} accessibilityLabel={e}><T maxFontSizeMultiplier={1} style={{ fontSize: 25, lineHeight: 33 }}>{e}</T></Press>)}
              </View>
              <View style={{ flexDirection: dir, alignItems: 'flex-end', gap: 9, paddingHorizontal: 12, paddingTop: 9 }}>
                <Avatar name={face?.name || ''} uri={face?.avatar || undefined} size={42} />
                <View style={{ flex: 1, flexDirection: dir, alignItems: 'flex-end', minHeight: 42, borderRadius: 21, backgroundColor: SOFT }}>
                  <TextInput ref={input} autoFocus multiline value={draft} onChangeText={write} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} maxLength={500} placeholder={t('commentOrMention')} placeholderTextColor={colors.muted}
                    style={{ flex: 1, minWidth: 0, maxHeight: 104, paddingHorizontal: 15, paddingTop: Platform.OS === 'web' ? 11 : 12, paddingBottom: 10, color: colors.text, ...font.regular, fontSize: 15, textAlign: rtl ? 'right' : 'left', writingDirection: 'auto', ...(Platform.OS === 'web' ? { outlineStyle: 'none', height: 42 } : {}) } as any} />
                  {draft.trim() ? <Press onPress={send} hitSlop={6} scaleTo={0.92} accessibilityLabel={t('send')} style={{ width: 48, height: 32, margin: 5, borderRadius: 16, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="arrow-up" size={18} color={colors.solidText} /></Press> : null}
                </View>
              </View>
            </>)}
          </Animated.View>
        </Animated.View>
      </GestureDetector>
      <MenuSheet inside open={Boolean(menu)} onClose={() => setMenu(null)} title={menu?.title} items={menu?.items || []} />
      <ToastHost />
    </View>
  );
}
