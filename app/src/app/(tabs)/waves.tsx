// LuKa Waves tab: Following | Friends | For You at the top like TikTok (tap one, or swipe sideways between
// them; from For You a swipe opens the maker's profile), the feed under it, and + to post.
// The song playing in the app stops while you watch, and picks up from the same place after.
import { useResting, WaveRest } from '../../components/WaveRest';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { fitFor } from '../../components/WaveLook';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Icon, Press, T } from '../../components/ui';
import { WaveFeed } from '../../components/WaveFeed';
import { PostedCard } from '../../components/PostedCard';
import { onWaveUp, wakeUpload } from '../../lib/waveUpload';
import { useAccount } from '../../lib/account';
import { api, warm, warmNow } from '../../lib/api';
import { settle } from '../../lib/motion';
import { usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';
import { feed, feedAt, feedKept, fillFeeds, loadBadge, onFeedKept, tabIsFresh, takeFeed, useCity, useViewing, type FeedTab, type Wave } from '../../lib/waves';
import { SuggestedPeople } from '../../components/SuggestedPeople';
import { useFresh } from '../../lib/fresh';
import { onLive } from '../../lib/live';
import { goWaves, onWavesTap, setWavesTab, useWavesPlace, setFriendFaces } from '../../lib/wavesNav';
import { loadStories, useStories, wakeStories } from '../../lib/stories';
import { StoryTray } from '../../components/StoryTray';
import Inbox from '../messages';
import WaveProfile from '../wave-profile';
import { wavesBarTop } from '../../components/WavesBar';
import { MenuSheet } from '../../components/WaveSheets';
import { handOverDraft, noteUnsaved, startWave, takeUnsaved, type Draft } from '../../lib/waveDraft';
import { loadOffline, offlineWaves, useOffline } from '../../lib/offlineWaves';
import { handWaves } from '../../lib/waves';

// Asked once each time the app opens: the wave that was being made when it closed.
let askedUnsaved = false;

type Tab = FeedTab;
// For You first, reading the way the app reads. Friends has its place on the bar below.
const INORDER: Tab[] = ['foryou', 'following', 'community', 'city'];
const BACKWARDS = [...INORDER].reverse();
const EMPTY = () => ({ foryou: kept.foryou, following: kept.following, friends: kept.friends, community: kept.community, city: kept.city });
const kept = feedKept;

export default function WavesTab() {
  const { t, lang, rtl } = useSettings();
  const ORDER = rtl ? BACKWARDS : INORDER;
  const city = useCity();
  const account = useAccount();
  // Your profile opens straight away: an account that runs an artist page is that page.
  const myProfile = account.listener?.artist ? { kind: 'artist', id: String(account.listener.artist.id) } : { kind: 'person', id: String(account.listener?.id) };
  useEffect(() => { if (account.token && account.listener) warm(`/api/app/w/profile/${myProfile.kind}/${Number(myProfile.id)}`, account.token); }, [account.token, myProfile.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // The Inbox and your profile stand behind the bar with the feed: made once (a few seconds in, so the
  // first tap finds them ready) and only shown or hidden after.
  const place = useWavesPlace();
  const onFeed = place === 'feed';
  const [made, setMade] = useState({ inbox: false, profile: false });
  useEffect(() => { if (place !== 'feed') setMade((m) => (m[place] ? m : { ...m, [place]: true })); }, [place]);
  useEffect(() => { if (!account.listener) { goWaves('feed'); setMade({ inbox: false, profile: false }); } }, [account.listener?.id]);
  // Friends: their stories come down over the feed, and go back up as you watch.
  const stories = useStories();
  const others = stories.filter((g) => !g.mine);
  const [tray, setTray] = useState(false);
  const insets = useSafeAreaInsets();
  const down = useSharedValue(0);
  // How far the feed moves down for them: past the title, the circles and their names.
  const TRAY = insets.top + 6 + 34 + 104;
  useEffect(() => { down.value = withSpring(tray ? 1 : 0, { damping: 20, stiffness: 190 }); }, [tray]); // eslint-disable-line react-hooks/exhaustive-deps
  const resting = useResting();
  const player = usePlayer();
  const { clear } = useViewing();
  const { height } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('foryou');
  // Straight from the phone: the tabs as they were left, before the server is asked.
  fillFeeds(account.token);
  const [lists, setLists] = useState<Record<Tab, Wave[]>>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const [needSignIn, setNeedSignIn] = useState(false);
  const [unsaved, setUnsaved] = useState<Draft | null>(null);
  useEffect(() => { if (askedUnsaved || !account.token) return; askedUnsaved = true; takeUnsaved().then(setUnsaved); wakeStories(account.token); wakeUpload(account.token); }, [account.token]);
  const away = useOffline();
  useEffect(() => { loadOffline(account.token).catch(() => {}); }, [account.token]);
  const busy = useRef(false);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  // The music stops on the way in, and stays stopped wherever you go in Waves.
  useEffect(() => { if (focused && player.playing) player.hush(); }, [focused, player.playing]); // eslint-disable-line react-hooks/exhaustive-deps

  // More at the end, or a refresh (pull down, or tap the tab you're on): a refresh never waits for a
  // page that's still loading, skips what you've just seen so new waves come up (like TikTok), and
  // keeps the old list if nothing new comes back.
  const turn = useRef(0);
  useEffect(() => onFeedKept((which) => setLists((l) => ({ ...l, [which]: kept[which] }))), []);
  useEffect(() => { setLists(EMPTY()); }, [account.token]);
  const load = useCallback(async (which: Tab, more = false, quiet = false) => {
    if (more && busy.current) return;
    const mine = ++turn.current;
    busy.current = true; setLoading(true);
    try {
      const have = kept[which];
      const r = await feed(which, account.token, which !== 'foryou' ? { before: more ? have[have.length - 1]?.at : undefined } : quiet ? {} : { skip: have.map((w) => w.id) });
      if (mine !== turn.current) return;
      setNeedSignIn(Boolean(r.signIn));
      if (more) {
        const seen = new Set(have.map((w) => w.id));
        kept[which] = [...have, ...r.waves.filter((w) => !seen.has(w.id))];
      } else if (r.waves.length || !have.length || which !== 'foryou') takeFeed(which, r.waves, account.token, quiet && Boolean(r.waves.length));
      setLists((l) => ({ ...l, [which]: kept[which] }));
    } catch { /* stays as it was */ }
    finally { if (mine === turn.current) { busy.current = false; setLoading(false); } }
  }, [account.token]);
  // Shown from the phone at once; brought up to date behind it the first time each tab is opened.
  useEffect(() => { if (!kept[tab].length) load(tab); else if (!tabIsFresh(tab, account.token)) load(tab, false, true); }, [tab, account.token]); // eslint-disable-line react-hooks/exhaustive-deps

  // What's waiting in the Inbox (on the bar under the waves).
  useFocusEffect(useCallback(() => { loadBadge(account.token); }, [account.token]));
  // A few seconds in, the pages around the tab are fetched too, so the first tap on each finds it ready.
  useEffect(() => {
    if (!focused || !account.token) return;
    const id = setTimeout(() => ['activity', 'discover', 'explore?page=0', 'suggested', 'settings', 'collections'].forEach((x, i) => setTimeout(() => warmNow('/api/app/w/' + x, account.token, 900000), i * 250)), 3500);
    return () => clearTimeout(id);
  }, [focused, account.token]);
  useEffect(() => onLive((note) => { if (note.t === 'alert') loadBadge(account.token); }), [account.token]);

  // Stories, new waves and what's waiting come by themselves; the wave being watched stays where it is.
  const looked = useRef(Date.now());
  useFresh(() => { loadBadge(account.token); loadStories(account.token); }, { on: onFeed, every: 30, mine: false });
  useFresh(() => {
    if (!account.token) return;
    if (tab !== 'foryou') load(tab, false, true);
    // For You: only after a while away, so what's next doesn't keep changing.
    else if (Date.now() - looked.current > 5 * 6e4) load(tab, false, true);
    looked.current = Date.now();
  }, { on: onFeed, every: 60, mine: false, when: (c) => c.note?.what === 'waves' });

  // Sideways: the page follows the finger, then the next tab slides in; past For You, the maker's profile.
  const { width } = useWindowDimensions();
  const slide = useSharedValue(0);
  const calm = useSharedValue(0);
  const [at, setAt] = useState(feedAt[tab] || 0);
  const onIndex = useCallback((i: number) => { feedAt[tab] = i; setAt(i); if (i > 0) setTray(false); }, [tab]);
  useEffect(() => { if (tab !== 'friends') { setTray(false); return; } if (!others.length) return; setTray(true); const id = setTimeout(() => setTray(false), 4500); return () => clearTimeout(id); }, [tab, others.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!focused || !account.listener) return; const id = setTimeout(() => setMade({ inbox: true, profile: true }), 2500); return () => clearTimeout(id); }, [focused, account.listener?.id]);
  const nowWave = lists[tab][at];
  // One of yours has just gone up: on screen at once, first on the tab you're on.
  const [fresh, setFresh] = useState(0);
  const putUp = useRef((_: Wave) => {});
  putUp.current = (w) => {
    // One that isn't for everyone never goes on For You or the other open pages, not even for you: it's on your profile.
    if (w.visibility && w.visibility !== 'everyone') { goWaves('profile'); return; }
    goWaves('feed'); kept[tab] = [w, ...kept[tab].filter((x) => x.id !== w.id)]; feedAt[tab] = 0; setAt(0); setLists((l) => ({ ...l, [tab]: kept[tab] })); setFresh((n) => n + 1); };
  useEffect(() => onWaveUp((w) => putUp.current(w)), []);
  // The bar under the waves: Home (again: new waves) and Friends.
  const tapped = useRef((_: Tab) => {});
  useEffect(() => onWavesTap((to) => tapped.current(to)), []);
  useEffect(() => { setWavesTab(tab); }, [tab]);
  const go = (to: Tab, from: number) => { if (Platform.OS !== 'web') require('expo-haptics').selectionAsync().catch(() => {}); setTab(to); slide.value = from; slide.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }); };
  const pick = (to: Tab) => { if (to === tab) { load(to); return; } const right = ORDER.indexOf(to) > ORDER.indexOf(tab); go(to, right ? width * 0.35 : -width * 0.35); };
  tapped.current = (to) => { if (to === 'foryou' && tab !== 'friends') { if (tab === 'foryou') load('foryou'); else pick('foryou'); } else pick(to); };
  const swiped = (left: boolean) => {
    const i = ORDER.indexOf(tab);
    if (i < 0) { slide.value = withTiming(0, { duration: 220 }); return; }
    if (left && i === ORDER.length - 1) {
      slide.value = withTiming(0, { duration: 260 });
      const a = nowWave?.author; if (a) router.push({ pathname: '/wave-profile', params: a.artistId ? { kind: 'artist', id: String(a.artistId) } : { kind: 'person', id: String(a.id) } });
      return;
    }
    const to = ORDER[i + (left ? 1 : -1)];
    if (to) go(to, left ? width : -width);
  };
  const edge = tab === ORDER[0];
  const sideways = Gesture.Pan().activeOffsetX([-26, 26]).failOffsetY([-14, 14]).maxPointers(1)
    // Not over the progress line at the bottom, nor over photos you can swipe through.
    .hitSlop({ bottom: -(wavesBarTop(insets.bottom) + 24) })
    .enabled(tab !== 'friends' && !clear && !(nowWave?.kind === 'photo' && (nowWave.photos?.length || 0) > 1))
    .onUpdate((e) => { slide.value = edge && e.translationX > 0 ? e.translationX * 0.2 : e.translationX; })
    .onEnd((e) => {
      const far = Math.abs(e.translationX) > width * 0.28 || Math.abs(e.velocityX) > 700;
      if (!far || (edge && e.translationX > 0)) { slide.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }); return; }
      runOnJS(swiped)(e.translationX < 0);
    });
  const strip = useRef<any>(null);
  useEffect(() => { const far = tab === 'city' || tab === 'community' || tab === 'following'; if (far !== rtl) strip.current?.scrollToEnd({ animated: true }); else strip.current?.scrollTo({ x: 0, animated: true }); }, [tab, rtl]);
  // Three of your friends' faces beside Friends: whoever posted, whoever has a story up, then the rest you follow.
  const [known, setKnown] = useState<{ id: number; name: string; avatar?: string }[]>([]);
  useEffect(() => {
    if (!focused || !account.token || !account.listener) { if (!account.token) setKnown([]); return; }
    const id = setTimeout(() => {
      if (!kept.friends.length) feed('friends', account.token).then((r) => { if (!kept.friends.length && r.waves.length) { takeFeed('friends', r.waves, account.token, true); setLists((l) => ({ ...l, friends: kept.friends })); } }).catch(() => {});
      api<{ people?: { id: number; name: string; avatar?: string }[] }>(`/api/app/people/${account.listener!.id}/following`, { token: account.token }).then((r) => setKnown((r.people || []).slice(0, 3))).catch(() => {});
    }, 1500);
    return () => clearTimeout(id);
  }, [focused, account.token, account.listener?.id]);
  const newest = [...new Map([...lists.friends.filter((w) => !w.mine).map((w) => w.author), ...others.map((g) => g.owner), ...known].filter((p) => p.name).map((p) => [Number(p.id), p] as const)).values()].slice(0, 3);
  useEffect(() => { setFriendFaces(newest); }); // tells the bar only when they change
  const page = useAnimatedStyle(() => ({ transform: [{ translateX: slide.value }, { translateY: down.value * TRAY }] as any }));
  const trayLook = useAnimatedStyle(() => ({ opacity: down.value, transform: [{ translateY: (down.value - 1) * TRAY }] }));
  const bar = useAnimatedStyle(() => ({ opacity: interpolate(calm.value, [0, 0.35], [1, 0], Extrapolation.CLAMP) }));

  const top = insets.top + 6;
  const bottomInset = wavesBarTop(insets.bottom) + 6;
  const header = (which: Tab, label: string) => (
    <Press key={which} onPress={() => { if (which === 'friends' && tab === 'friends' && others.length) setTray((x) => !x); else pick(which); }} hitSlop={8} accessibilityLabel={label} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 7, height: 30 }}>
      <T weight="bold" size={20} numberOfLines={1} style={{ color: tab === which ? '#fff' : 'rgba(255,255,255,0.62)', textShadowColor: 'rgba(0,0,0,0.25)', textShadowRadius: 3 }}>{label}</T>
    </Press>
  );
  const remove = (id: number) => { kept[tab] = kept[tab].filter((w) => w.id !== id); setLists((l) => ({ ...l, [tab]: kept[tab] })); };
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <GestureDetector gesture={sideways}>
      <Animated.View collapsable={false} style={[{ flex: 1 }, page]}>
      {/* The tab beside this one peeks in as you swipe: the wave it was left on. */}
      {([-1, 1] as const).map((side) => { const to = ORDER.includes(tab) ? ORDER[ORDER.indexOf(tab) + side] : undefined; const w = to && lists[to][feedAt[to] || 0]; const uri = w && (w.poster || (w.kind === 'photo' ? w.video : '')); return uri ? <Image key={side} source={{ uri }} style={{ position: 'absolute', top: 0, left: side * width, width, height: height - bottomInset }} contentFit={w.kind === 'photo' ? 'contain' : fitFor(w.width, w.height, width, height - bottomInset)} /> : null; })}
      <WaveFeed key={tab + fresh} waves={lists[tab]} height={height - bottomInset} focused={focused && onFeed && !resting} loading={loading && !tabIsFresh(tab, account.token)} calm={calm} startIndex={Math.min(feedAt[tab] || 0, Math.max(0, lists[tab].length - 1))} onIndex={onIndex}
        onEnd={() => load(tab, true)} onRemoved={remove} onRefresh={() => load(tab)}
        empty={
          <View style={{ alignItems: 'center', gap: 12, width: width - 60 }}>
            <T weight="bold" size={18} style={{ color: '#fff', textAlign: 'center' }}>{tab === 'foryou' ? t('noWavesYet') : needSignIn ? t('signInForFollowing') : tab === 'friends' ? t('noFriendsWaves') : tab === 'city' ? t('noCityWaves', { name: city ? city[lang === 'ar' ? 'ar' : 'en'] : t('yourCity') }) : tab === 'community' ? t('noWavesYet') : t('noFollowingWaves')}</T>
            <Press onPress={() => (needSignIn ? router.push('/account') : startWave(router.push))} style={{ paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={15} style={{ color: '#fff' }}>{needSignIn ? t('signIn') : t('postWave')}</T>
            </Press>
            {tab === 'foryou' && away.list.length ? (
              <Press onPress={() => { const l = offlineWaves(); router.push({ pathname: '/wave', params: { id: String(l[0].id), list: 'hand:' + handWaves(l) } }); }} style={{ paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: '#fff' }}>{t('offlineWaves')} · {away.list.length}</T></Press>
            ) : null}
            {(tab === 'following' || tab === 'friends') && !needSignIn && account.token ? <SuggestedPeople dark onFollowed={() => load(tab)} /> : null}
          </View>
        } />
      </Animated.View>
      </GestureDetector>
      <WaveRest active={focused && onFeed} />
      <PostedCard top={top + 46} bannerTop={insets.top + 4} />
      <MenuSheet open={Boolean(unsaved)} onClose={() => setUnsaved((d) => { if (d) noteUnsaved(d); return null; })} title={t('unsavedTitle')} items={unsaved ? [
        { icon: 'play-forward-outline', label: t('carryOn'), onPress: () => { handOverDraft(unsaved); router.push('/wave-post'); } },
        { icon: 'trash-outline', label: t('discard'), danger: true, onPress: () => noteUnsaved(null) },
      ] : []} />
      {/* Clear display hides the top bar too. */}
      <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', top, left: 0, right: 0, height: 40, display: clear ? 'none' : 'flex' }, bar]}>
        {/* Back to the music, at the corner. */}
        <Press onPress={() => router.navigate('/')} hitSlop={10} accessibilityLabel={t('backToMusic')} style={{ position: 'absolute', left: 15, top: 0, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="musical-notes-outline" size={25} color="#fff" />
        </Press>
        {tab === 'friends' ? <View pointerEvents="box-none" style={{ position: 'absolute', left: 54, right: 52, top: 0, height: 30, alignItems: 'center' }}>{header('friends', t('friends'))}</View> : <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={{ position: 'absolute', left: 54, right: 52, top: 0, height: 40 }} contentContainerStyle={{ gap: 18, paddingHorizontal: 14 }}
          onContentSizeChange={() => { if (rtl && tab === 'foryou') strip.current?.scrollToEnd({ animated: false }); }}>
          {ORDER.map((k) => header(k, k === 'foryou' ? t('forYou') : k === 'following' ? t('followingTab') : k === 'community' ? t('communityTab') : city ? city[lang === 'ar' ? 'ar' : 'en'] : t('nearYou')))}
        </ScrollView>}
        <Press onPress={() => router.push('/wave-search')} hitSlop={10} accessibilityLabel={t('search')} style={{ position: 'absolute', right: 15, top: 0, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="search" size={25} color="#fff" />
        </Press>
      </Animated.View>
      {/* The stories over Friends. */}
      {tab === 'friends' && onFeed && !clear ? <Animated.View pointerEvents={tray ? 'box-none' : 'none'} style={[{ position: 'absolute', top: top + 34, left: 0, right: 0 }, trayLook]}><StoryTray dark /></Animated.View> : null}
      {/* The bar's other pages, in place. */}
      {account.listener && made.inbox ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: place === 'inbox' ? 'flex' : 'none' }}><Inbox waves /></View> : null}
      {account.listener && made.profile ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: place === 'profile' ? 'flex' : 'none' }}><WaveProfile key={myProfile.kind + myProfile.id} me={myProfile} /></View> : null}
    </View>
  );
}
