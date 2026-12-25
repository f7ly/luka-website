// Your story's Activity: who saw it. Your stories stand in a row at the top (the one chosen bigger);
// under it two tabs: the people (hearts and replies first, found by name or by what they did, with
// Follow and Message), and the story's numbers (who it reached, what they did, when). It counts up by
// itself while it's open. Swipe the lower part sideways for your next story, pull the top down to close.
import { Image } from 'expo-image';
import { says } from '../lib/searchIndex';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { liveOn, onLive } from '../lib/live';
import { reflow } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { ago, compact } from '../lib/social';
import { numbersOfStory, viewersKept, viewersOfStory, type StickerResult, type Story, type StoryNumbers, type Viewer, type Viewers } from '../lib/stories';
import { Bars, spent } from './Bars';
import { FollowButton } from './SuggestedPeople';
import { MenuSheet } from './WaveSheets';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export const ROW = { w: 104, h: 185, small: 82, smallH: 146, gap: 10, head: 6 + 30 + 14 };
/** How far the row is scrolled for the chosen story to stand in the middle of the screen (always, even alone). */
const rowOffset = (count: number, i: number, rtl: boolean) => (rtl ? count - i : i) * (ROW.small + ROW.gap);

const PANEL = '#1c1c1e', LINE = 'rgba(255,255,255,0.12)', SOFT = 'rgba(255,255,255,0.6)', FILL = 'rgba(255,255,255,0.1)', RED = '#ff3040';
type Filter = 'all' | 'liked' | 'replied' | 'followers' | 'others';
const NOBODY: Viewers = { count: 0, likes: 0, people: [] };
type Kept = { people?: Viewers; numbers?: StoryNumbers; failed?: boolean };

export function StoryActivity({ stories, si, open, drag, onPick, onClose, onCounts, onSettings, onAdd, onHighlight, onDelete, onSend, onShare, onProfile, onChat, say }: {
  stories: Story[]; si: number; /** 0 the story fills the screen, 1 it's in its place in the row. */ open: SharedValue<number>; drag: any; onPick: (i: number) => void; onClose: () => void; onCounts: (id: number, views: number, likes: number) => void;
  onSettings: () => void; onAdd: () => void; onHighlight: () => void; onDelete: () => void; onSend: () => void; onShare: () => void; onProfile: (id: number) => void; onChat: (id: number) => void; say: (text: string) => void;
}) {
  const { token } = useAccount();
  const { t, rtl, lang } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const height = useWindowDimensions().height;
  // The story itself grows out of the row (under this page); the rest steps aside around it: the row
  // fades, the lower part slides away, and the small picture hides so there's only ever one of it.
  const around = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, (open.value - 0.45) / 0.55)) }));
  const below = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - open.value) * height * 0.75 }] }));
  const settled = useAnimatedStyle(() => ({ opacity: open.value >= 0.999 ? 1 : 0 }));
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const align = rtl ? 'right' as const : 'left' as const;
  const story = stories[si];
  const id = story?.id || 0;
  const [tab, setTab] = useState<'people' | 'numbers'>('people');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [about, setAbout] = useState<Viewer | null>(null);
  // Kept per story, so going between them is instant; each is asked for again when it's chosen.
  const [kept, setKept] = useState<Record<number, Kept>>(() => Object.fromEntries(stories.filter((s) => viewersKept.has(s.id)).map((s) => [s.id, { people: viewersKept.get(s.id) }])));
  const put = (sid: number, change: Kept) => setKept((k) => ({ ...k, [sid]: { ...k[sid], ...change } }));
  // Nobody yet, as far as is known: said straight away, no waiting.
  const known = kept[id] || {};
  const now: Kept = known.people || known.failed || story?.views ? known : { ...known, people: NOBODY };
  const load = async (sid: number, numbersToo: boolean) => {
    if (sid <= 0) return;
    await Promise.all([
      viewersOfStory(sid, token).then((r) => { put(sid, { people: r, failed: false }); onCounts(sid, r.count, r.likes); }).catch(() => put(sid, { failed: true })),
      numbersToo ? numbersOfStory(sid, token).then((r) => put(sid, { numbers: r })).catch(() => put(sid, { failed: true })) : null,
    ]);
  };
  const again = useRef(() => {}); again.current = () => { load(id, tab === 'numbers'); };
  useEffect(() => { again.current(); setQ(''); setFilter('all'); }, [id]);
  useEffect(() => { if (tab === 'numbers') again.current(); }, [tab]);
  // Someone's watching right now: the count goes up here at once (or every 15 seconds with no live line).
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | null = null;
    const off = onLive((n) => { if (n.t !== 'story' || Number(n.id) !== id) return; if (wait) clearTimeout(wait); wait = setTimeout(() => again.current(), 400); });
    const tick = setInterval(() => { if (!liveOn()) again.current(); }, 15000);
    return () => { off(); clearInterval(tick); if (wait) clearTimeout(wait); };
  }, [id]);

  // The row follows the one chosen.
  const row = useRef<any>(null);
  const first = useRef(rowOffset(stories.length, si, rtl));
  const placed = useRef(false);
  const place = (animated: boolean) => row.current?.scrollTo({ x: rowOffset(stories.length, si, rtl), animated });
  useEffect(() => { if (placed.current) place(true); }, [si]); // eslint-disable-line react-hooks/exhaustive-deps

  // The row let go: the nearest story comes to the middle and becomes the chosen one.
  const letGo = (x: number) => {
    const n = Math.round(x / (ROW.small + ROW.gap)); const i = Math.max(0, Math.min(stories.length - 1, rtl ? stories.length - n : n));
    if (i !== si) onPick(i); else place(true);
  };
  const shut = () => { place(true); onClose(); };
  const step = (d: number) => { const to = si + d; if (to >= 0 && to < stories.length) onPick(to); };
  // The list scrolls like any other. At its top, pulling on takes the whole page down with the finger and closes it.
  const list = Gesture.Native(); const listY = useSharedValue(0); const from = useSharedValue(-1);
  const onList = useAnimatedScrollHandler((e) => { listY.value = e.contentOffset.y; });
  const pull = Gesture.Pan().activeOffsetY([-9999, 10]).failOffsetX([-20, 20]).simultaneousWithExternalGesture(list)
    .onStart(() => { from.value = -1; })
    .onUpdate((e) => { if (from.value < 0) { if (listY.value > 0.5 || e.translationY <= 0) return; from.value = e.translationY; } open.value = Math.max(0, Math.min(1, 1 - Math.max(0, e.translationY - from.value) / 420)); })
    .onEnd((e) => { if (from.value < 0) return; if (e.translationY - from.value > 120 || e.velocityY > 900) runOnJS(shut)(); else open.value = withTiming(1, { duration: 200 }); from.value = -1; });
  // Its own stretch at the top gives way to that, so nothing moves twice.
  const still = useAnimatedStyle(() => ({ transform: [{ translateY: Math.min(0, listY.value) }] }));
  const side = Gesture.Pan().activeOffsetX([-26, 26]).failOffsetY([-14, 14]).simultaneousWithExternalGesture(list).onEnd((e) => {
    if (Math.abs(e.translationX) < 60 && Math.abs(e.velocityX) < 600) return;
    runOnJS(step)((e.translationX < 0 ? 1 : -1) * (rtl ? -1 : 1));
  });

  const data = now.people;
  const replied = useMemo(() => new Set((data?.replies || []).map((r) => r.id)), [data]);
  const passes: Record<Filter, (p: Viewer) => boolean> = {
    all: () => true, liked: (p) => Boolean(p.liked || p.reaction), replied: (p) => replied.has(p.id), followers: (p) => Boolean(p.followsYou), others: (p) => !p.followsYou,
  };
  const count = (f: Filter) => (data?.people || []).filter(passes[f]).length;
  const word = q.trim().toLowerCase();
  const shown = (data?.people || []).filter(passes[filter]).filter((p) => !word || says(p.name + ' ' + (p.username || ''), word));
  const over = story ? Date.parse(story.at) + 24 * 36e5 - Date.now() : 0;
  const left = over > 36e5 ? t('hoursLeft', { n: Math.ceil(over / 36e5) }) : over > 0 ? t('minutesLeft', { n: Math.max(1, Math.ceil(over / 6e4)) }) : t('storyOver');
  const audience = story?.onlySent ? t('seenOnlySent') : story?.closeFriends ? t('seenCloseFriends') : story?.forFollowers ? t('seenFollowers') : t('seenEveryone');

  const trouble = (
    <View style={{ alignItems: 'center', padding: 36, gap: 12 }}>
      <Icon name="cloud-offline-outline" size={34} color={SOFT} />
      <T size={15} style={{ color: '#fff', textAlign: 'center' }}>{t('viewersFailed')}</T>
      <Press onPress={() => { put(id, { failed: false }); again.current(); }} style={{ height: 40, paddingHorizontal: 22, borderRadius: 20, backgroundColor: '#fff', justifyContent: 'center' }}><T weight="bold" size={14} style={{ color: '#000' }}>{t('tryAgain')}</T></Press>
    </View>
  );
  const nobody = (
    <Animated.View entering={FadeIn.duration(220)} style={{ alignItems: 'center', paddingHorizontal: 30, paddingTop: 34, gap: 8 }}>
      <View style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}><Icon name="eye-outline" size={34} color="#fff" /></View>
      <T weight="bold" size={18} style={{ color: '#fff', textAlign: 'center' }}>{t('noViewsYet')}</T>
      <T size={14} style={{ color: SOFT, textAlign: 'center', lineHeight: 20 }}>{over > 0 ? t('noViewsHint') : t('noViewsOver')}</T>
      {over > 0 ? (
        <View style={{ flexDirection: dir, gap: 10, marginTop: 16 }}>
          <Press onPress={onSend} scaleTo={0.96} style={{ flexDirection: dir, alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: '#fff' }}><Icon name="paper-plane-outline" size={18} color="#000" /><T weight="bold" size={14} style={{ color: '#000' }}>{t('sendToFriends')}</T></Press>
          <Press onPress={onShare} scaleTo={0.96} style={{ flexDirection: dir, alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: FILL }}><Icon name="share-outline" size={18} color="#fff" /><T weight="bold" size={14} style={{ color: '#fff' }}>{t('shareOnWord')}</T></Press>
        </View>
      ) : null}
    </Animated.View>
  );
  const title = (text: string) => <T weight="bold" size={17} style={{ color: '#fff', paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6, textAlign: align }}>{text}</T>;
  const name = (p: { id?: number; artistId?: number; name: string; username: string; verified?: boolean; owner?: boolean }) => (
    <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
      <T weight="bold" size={15} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{p.username || p.name}</T>
      {p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} owner={p.owner} /> : null}
    </View>
  );
  const top = data ? (
    <>
      {data.replies?.length ? (
        <>
          {title(t('storyReplies'))}
          {data.replies.slice(0, 20).map((r) => (
            <Press key={r.key} onPress={() => onChat(r.id)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
              <Avatar name={r.name} uri={r.avatar || undefined} size={46} />
              <View style={{ flex: 1, gap: 2 }}>
                {name(r)}
                <T size={14} numberOfLines={2} style={{ color: 'rgba(255,255,255,0.75)', textAlign: align, writingDirection: 'auto' as any }}>{r.text}</T>
              </View>
              <T size={12} style={{ color: SOFT }}>{ago(r.at)}</T>
            </Press>
          ))}
        </>
      ) : null}
      {(data.stickers || []).map((k) => <Sticker key={k.at} k={k} dir={dir} align={align} onProfile={onProfile} />)}
      {data.people.length ? (
        <>
          {title(t('whoViewed'))}
          {data.people.length > 7 ? (
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 4, marginBottom: 4, height: 38, borderRadius: 11, backgroundColor: FILL, paddingHorizontal: 12 }}>
              <Icon name="search" size={16} color={SOFT} />
              <TextInput value={q} onChangeText={setQ} placeholder={t('search')} placeholderTextColor={SOFT} autoCorrect={false} style={{ flex: 1, color: '#fff', fontSize: 15, textAlign: align, paddingVertical: 0 }} />
              {q ? <Press onPress={() => setQ('')} hitSlop={10} accessibilityLabel={t('clear')}><Icon name="close-circle" size={17} color={SOFT} /></Press> : null}
            </View>
          ) : null}
          <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>
            {([['all', t('all')], ['liked', t('likedIt')], ['replied', t('repliedWord')], ['followers', t('followersWord')], ['others', t('notFollowers')]] as [Filter, string][]).filter(([f]) => f === 'all' || f === filter || (count(f) > 0 && count(f) < data.people.length)).map(([f, label]) => (
              <Press key={f} onPress={() => setFilter(f)} scaleTo={0.95} accessibilityState={{ selected: filter === f }} style={{ height: 32, paddingHorizontal: 13, borderRadius: 16, justifyContent: 'center', backgroundColor: filter === f ? '#fff' : FILL }}>
                <T weight="bold" size={13} style={{ color: filter === f ? '#000' : '#fff' }}>{label + ' ' + compact(count(f))}</T>
              </Press>
            ))}
          </View>
        </>
      ) : null}
    </>
  ) : null;

  if (!story) return null;
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <GestureDetector gesture={drag}>
        <View collapsable={false}>
          <Animated.View style={[around, { paddingTop: insets.top + 6, height: insets.top + 36, paddingHorizontal: 16, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }]}>
            <Press onPress={onSettings} hitSlop={10} accessibilityLabel={t('storySettings')}><Icon name="settings-outline" size={26} color="#fff" /></Press>
            <View style={{ alignItems: 'center' }}>
              <T weight="bold" size={14} style={{ color: '#fff' }}>{left}</T>
              <T size={11} style={{ color: SOFT }}>{audience}</T>
            </View>
            <Press onPress={shut} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close" size={30} color="#fff" /></Press>
          </Animated.View>
          <ScrollView ref={row} horizontal style={{ flexGrow: 0 }} decelerationRate="fast" scrollEventThrottle={32}
            onMomentumScrollEnd={(e) => letGo(e.nativeEvent.contentOffset.x)} onScrollEndDrag={(e) => { if (Math.abs(e.nativeEvent.velocity?.x || 0) < 0.05) letGo(e.nativeEvent.contentOffset.x); }}
            contentOffset={{ x: first.current, y: 0 }} showsHorizontalScrollIndicator={false}
            onContentSizeChange={() => { if (!placed.current) { place(false); setTimeout(() => { placed.current = true; }, 400); } }}
            contentContainerStyle={{ gap: ROW.gap, paddingHorizontal: (width - ROW.w) / 2, paddingTop: 14, paddingBottom: 2, alignItems: 'center', flexDirection: dir }}>
            {stories.map((s, i) => {
              const still = s.kind === 'photo' ? s.media : s.poster;
              const on = i === si;
              return (
                <Animated.View key={s.id} style={on ? settled : around}>
                <Press onPress={() => (on ? shut() : onPick(i))} scaleTo={0.95} accessibilityLabel={t('storyN', { n: i + 1 })} style={{ alignItems: 'center' }}>
                  <View style={{ width: on ? ROW.w : ROW.small, height: on ? ROW.h : ROW.smallH, borderRadius: 10, overflow: 'hidden', backgroundColor: '#222', opacity: on ? 1 : 0.7 }}>
                    {still ? <Image source={{ uri: still }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={20} color="#fff" /></View>}
                    {s.id > 0 ? (
                      <View style={{ position: 'absolute', left: 5, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 4, height: 22, paddingHorizontal: 7, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.55)' }}>
                        <Icon name="eye" size={12} color="#fff" />
                        <T weight="bold" size={11} style={{ color: '#fff' }}>{compact(kept[s.id]?.people?.count ?? s.views ?? 0)}</T>
                        {(s.likes || 0) > 0 ? <Icon name="heart" size={11} color={RED} /> : null}
                      </View>
                    ) : null}
                  </View>
                  {on ? <View style={{ width: 0, height: 0, marginTop: 8, borderLeftWidth: 9, borderRightWidth: 9, borderBottomWidth: 9, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: PANEL }} /> : <View style={{ height: 17 }} />}
                </Press>
                </Animated.View>
              );
            })}
            <Animated.View style={[{ alignItems: 'center' }, around]}>
              <Press onPress={onAdd} scaleTo={0.95} accessibilityLabel={t('addStory')} style={{ width: ROW.small, height: ROW.smallH, borderRadius: 10, backgroundColor: '#141414', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Icon name="camera-outline" size={28} color="#fff" />
                <T size={11} style={{ color: SOFT }}>{t('newWord')}</T>
              </Press>
              <View style={{ height: 17 }} />
            </Animated.View>
          </ScrollView>
        </View>
      </GestureDetector>
      <GestureDetector gesture={side} touchAction="pan-y">
        <Animated.View collapsable={false} style={[{ flex: 1, backgroundColor: PANEL, borderTopLeftRadius: 14, borderTopRightRadius: 14, overflow: 'hidden' }, below]}>
          <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: LINE }}>
            {([['people', 'eye-outline', compact(data?.count ?? story.views ?? 0), t('whoViewed')], ['numbers', 'stats-chart-outline', t('numbersWord'), t('numbersWord')]] as const).map(([k, icon, label, says]) => (
              <Press key={k} onPress={() => setTab(k)} accessibilityLabel={says} accessibilityState={{ selected: tab === k }} style={{ flexDirection: dir, alignItems: 'center', gap: 7, height: 50, paddingHorizontal: 10, marginHorizontal: 2, borderBottomWidth: 2, borderBottomColor: tab === k ? '#fff' : 'transparent' }}>
                <Icon name={icon} size={k === 'people' ? 22 : 19} color={tab === k ? '#fff' : SOFT} />
                <T weight="bold" size={15} style={{ color: tab === k ? '#fff' : SOFT }}>{label}</T>
                {k === 'people' && data?.likes ? <><Icon name="heart" size={15} color={RED} /><T weight="bold" size={14} style={{ color: tab === k ? '#fff' : SOFT }}>{compact(data.likes)}</T></> : null}
              </Press>
            ))}
            <View style={{ flex: 1 }} />
            <Press onPress={onHighlight} hitSlop={6} accessibilityLabel={t('addToHighlight')} style={{ width: 42, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="heart-circle-outline" size={27} color="#fff" /></Press>
            <Press onPress={onDelete} hitSlop={6} accessibilityLabel={t('deleteStory')} style={{ width: 42, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="trash-outline" size={23} color="#fff" /></Press>
          </View>
          {id < 0 ? <View style={{ alignItems: 'center', padding: 40, gap: 12 }}><ActivityIndicator color="#fff" /><T size={14} style={{ color: SOFT }}>{t('uploadingWord')}</T></View>
            : tab === 'numbers' ? (
              !now.numbers ? (now.failed ? trouble : !story.views ? nobody : <Rows dir={dir} />) : !now.numbers.views ? nobody : <Numbers n={now.numbers} bottom={insets.bottom + 24} lang={lang} dir={dir} align={align} />
            ) : (
              <GestureDetector gesture={Gesture.Simultaneous(pull, list)}>
              <Animated.FlatList data={shown} keyExtractor={(p) => String(p.id)} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" initialNumToRender={14}
                style={[{ flex: 1 }, still]} alwaysBounceVertical showsVerticalScrollIndicator={false} onScroll={onList} scrollEventThrottle={16}
                contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24 }}
                ListHeaderComponent={top}
                ListEmptyComponent={!data ? (now.failed ? trouble : <Rows dir={dir} />) : data.people.length ? <T size={14} style={{ color: SOFT, textAlign: 'center', padding: 30 }}>{t('noOneMatches')}</T> : nobody}
                renderItem={({ item: p }) => (
                  <Animated.View layout={reflow}>
                    <Press onPress={() => onProfile(p.id)} onLongPress={() => setAbout(p)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
                      <View>
                        <Avatar name={p.name} uri={p.avatar || undefined} size={50} />
                        {p.liked ? <View style={{ position: 'absolute', right: -3, bottom: -2, width: 21, height: 21, borderRadius: 11, backgroundColor: RED, borderWidth: 2, borderColor: PANEL, alignItems: 'center', justifyContent: 'center' }}><Icon name="heart" size={10} color="#fff" /></View> : null}
                      </View>
                      <View style={{ flex: 1, gap: 1 }}>
                        {name(p)}
                        <T size={13} numberOfLines={1} style={{ color: SOFT, textAlign: align }}>{[p.username ? p.name : '', ago(p.at)].filter(Boolean).join('  ')}</T>
                      </View>
                      {p.reaction ? <T size={22}>{p.reaction}</T> : null}
                      {p.following ? (
                        <Press onPress={() => onChat(p.id)} hitSlop={6} accessibilityLabel={t('messageWord')} style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}><Icon name="chatbubble-outline" size={21} color="#fff" /></Press>
                      ) : <FollowButton person={p} dark back={p.followsYou} />}
                      <Press onPress={() => setAbout(p)} hitSlop={8} accessibilityLabel={t('more')}><Icon name="ellipsis-horizontal" size={20} color="#fff" /></Press>
                    </Press>
                  </Animated.View>
                )} />
              </GestureDetector>
            )}
        </Animated.View>
      </GestureDetector>
      <MenuSheet open={Boolean(about)} onClose={() => setAbout(null)} title={about?.username || about?.name} items={about ? [
        { icon: 'person-outline', label: t('viewProfile'), onPress: () => onProfile(about.id) },
        { icon: 'chatbubble-outline', label: t('messageWord'), onPress: () => onChat(about.id) },
        { icon: 'eye-off-outline', label: t('hideStoryFromName', { name: about.username || about.name }), danger: true, onPress: () => { api(`/api/app/w/stories/hidden/${about.id}`, { method: 'POST', token }).then(() => say(t('storyHiddenFrom', { name: about.username || about.name }))).catch((e: any) => say(e?.message || t('somethingWrong'))); } },
      ] : []} />
    </View>
  );
}

/** The list's shape while the first answer is on its way. */
function Rows({ dir }: { dir: 'row' | 'row-reverse' }) {
  return (
    <View style={{ paddingTop: 16 }}>
      {[0.42, 0.55, 0.36, 0.48].map((w, i) => (
        <View key={i} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 }}>
          <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: FILL }} />
          <View style={{ height: 13, width: `${w * 100}%`, borderRadius: 7, backgroundColor: FILL }} />
        </View>
      ))}
    </View>
  );
}

/** One sticker's answers: the totals, and who chose what when it's opened. */
function Sticker({ k, dir, align, onProfile }: { k: StickerResult; dir: 'row' | 'row-reverse'; align: 'left' | 'right'; onProfile: (id: number) => void }) {
  const { t } = useSettings();
  const [open, setOpen] = useState(-1);
  const total = (k.options || []).reduce((n, o) => n + o.count, 0);
  const heading = k.title || t(k.type === 'poll' ? 'pollWord' : k.type === 'quiz' ? 'quizWord' : k.type === 'slider' ? 'sliderWord' : 'questionWord');
  const person = (p: { id: number; name: string; username: string; avatar: string }, end: React.ReactNode, key: string | number) => (
    <Press key={key} onPress={() => onProfile(p.id)} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingVertical: 6 }}>
      <Avatar name={p.name} uri={p.avatar || undefined} size={32} />
      <T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff', flex: 1, textAlign: align }}>{p.username || p.name}</T>
      {end}
    </Press>
  );
  return (
    <View style={{ marginHorizontal: 16, marginTop: 16, padding: 14, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.07)', gap: 8 }}>
      <T weight="bold" size={15} style={{ color: '#fff', textAlign: align, writingDirection: 'auto' as any }}>{heading}</T>
      {(k.options || []).map((o, i) => (
        <View key={i}>
          <Press onPress={() => setOpen(open === i ? -1 : i)} disabled={!o.count} style={{ height: 40, borderRadius: 10, overflow: 'hidden', backgroundColor: FILL, justifyContent: 'center' }}>
            <View style={{ position: 'absolute', top: 0, bottom: 0, [align]: 0, width: `${total ? (o.count / total) * 100 : 0}%`, backgroundColor: k.type === 'quiz' && k.answer === i ? 'rgba(52,199,89,0.55)' : 'rgba(255,255,255,0.22)' } as any} />
            <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 12, gap: 8 }}>
              {k.type === 'quiz' && k.answer === i ? <Icon name="checkmark-circle" size={16} color="#fff" /> : null}
              <T weight="bold" size={14} numberOfLines={1} style={{ color: '#fff', flex: 1, textAlign: align }}>{o.label}</T>
              <T size={13} style={{ color: '#fff' }}>{total ? Math.round((o.count / total) * 100) : 0}%</T>
              <T size={13} style={{ color: SOFT }}>{compact(o.count)}</T>
            </View>
          </Press>
          {open === i ? o.people.map((p) => person(p, null, p.id)) : null}
        </View>
      ))}
      {k.type === 'slider' ? (
        <>
          <View style={{ height: 34, justifyContent: 'center' }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: FILL }}><View style={{ height: 8, borderRadius: 4, width: `${k.average || 0}%`, backgroundColor: '#fff' }} /></View>
            <T size={24} style={{ position: 'absolute', left: `${Math.min(92, Math.max(0, (k.average || 0) - 4))}%` } as any}>{k.emoji}</T>
          </View>
          <Press onPress={() => setOpen(open === 0 ? -1 : 0)}><T size={13} style={{ color: SOFT, textAlign: align }}>{t('sliderAnswers', { n: k.count || 0 })}</T></Press>
          {open === 0 ? (k.people || []).map((p) => person(p, <T weight="bold" size={13} style={{ color: '#fff' }}>{p.value}%</T>, p.id)) : null}
        </>
      ) : null}
      {(k.answers || []).slice(0, open === 0 ? 200 : 3).map((p) => (
        <Press key={p.key} onPress={() => onProfile(p.id)} style={{ flexDirection: dir, gap: 10, paddingVertical: 4 }}>
          <Avatar name={p.name} uri={p.avatar || undefined} size={32} />
          <View style={{ flex: 1 }}>
            <T size={12} style={{ color: SOFT, textAlign: align }}>{p.username || p.name}</T>
            <T size={15} style={{ color: '#fff', textAlign: align, writingDirection: 'auto' as any }}>{p.text}</T>
          </View>
        </Press>
      ))}
      {(k.answers?.length || 0) > 3 && open !== 0 ? <Press onPress={() => setOpen(0)}><T weight="bold" size={14} style={{ color: '#fff', textAlign: align }}>{t('seeAllN', { n: k.answers!.length })}</T></Press> : null}
    </View>
  );
}

/** The story's numbers. */
function Numbers({ n, bottom, lang, dir, align }: { n: StoryNumbers; bottom: number; lang: string; dir: 'row' | 'row-reverse'; align: 'left' | 'right' }) {
  const { t } = useSettings();
  const s = n.steps;
  const did = n.likes + n.reactions + n.replies + n.sent;
  const share = n.views ? Math.round((n.followers / n.views) * 100) : 0;
  const line = (label: string, value: string | number) => (
    <View key={label} style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 11 }}>
      <T size={15} style={{ color: '#fff' }}>{label}</T><T weight="bold" size={15} style={{ color: '#fff' }}>{typeof value === 'number' ? compact(value) : value}</T>
    </View>
  );
  const part = (label: string, total: number | null, rows: React.ReactNode) => (
    <View style={{ paddingHorizontal: 16, paddingTop: 20 }}>
      <View style={{ flexDirection: dir, alignItems: 'baseline', justifyContent: 'space-between', paddingBottom: 6, borderBottomWidth: 0.5, borderBottomColor: LINE }}>
        <T weight="bold" size={17} style={{ color: '#fff' }}>{label}</T>{total === null ? null : <T weight="bold" size={20} style={{ color: '#fff' }}>{compact(total)}</T>}
      </View>
      {rows}
    </View>
  );
  // Every hour from the first view on (quiet hours too).
  const from = n.hours.length ? Date.parse(n.hours[0].at) : 0;
  const by = new Map(n.hours.map((h) => [Date.parse(h.at), h.n]));
  const hours = n.hours.length ? Array.from({ length: Math.min(24, Math.max(6, Math.round((Date.parse(n.hours[n.hours.length - 1].at) - from) / 36e5) + 1)) }, (_, i) => ({ at: from + i * 36e5, n: by.get(from + i * 36e5) || 0 })) : [];
  const clock = (at: number) => new Date(at).toLocaleTimeString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { hour: 'numeric' });
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottom }}>
      {part(t('reachedWord'), n.views, (
        <View style={{ gap: 8, paddingTop: 14 }}>
          <View style={{ height: 10, borderRadius: 5, overflow: 'hidden', flexDirection: dir, backgroundColor: 'rgba(255,255,255,0.22)' }}><View style={{ width: `${share}%`, backgroundColor: '#fff' }} /></View>
          <View style={{ flexDirection: dir, justifyContent: 'space-between' }}>
            <T size={13} style={{ color: '#fff' }}>{t('followersWord') + ' ' + share + '%'}</T><T size={13} style={{ color: SOFT }}>{t('notFollowers') + ' ' + (100 - share) + '%'}</T>
          </View>
        </View>
      ))}
      {hours.length ? part(t('whenSeen'), null, <View style={{ paddingTop: 12 }}><Bars dark values={hours.map((h) => h.n)} color="#fff" height={96} label={(i) => clock(hours[i].at)} ends={[clock(hours[0].at), clock(hours[hours.length - 1].at)]} /></View>) : null}
      {part(t('interactionsWord'), did, [line(t('likesWord'), n.likes), line(t('quickReactions'), n.reactions), line(t('storyReplies'), n.replies), line(t('sentOnWord'), n.sent)])}
      {part(t('whatTheyDid'), null, [line(t('stepForward'), s.forward), line(t('stepBack'), s.back), line(t('stepNext'), s.nexts), line(t('stepExit'), s.exits), line(t('avgWatched'), s.people ? spent(s.seconds / s.people, lang) : '–')])}
      {part(t('profileActivity'), null, [line(t('profileVisits'), s.profile), line(t('linkTaps'), s.link)])}
      <T size={12} style={{ color: SOFT, textAlign: align, paddingHorizontal: 16, paddingTop: 14 }}>{t('numbersNote')}</T>
    </ScrollView>
  );
}
