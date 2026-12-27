// LuKa Waves tab: Following | Friends | For You at the top like TikTok (tap one, or swipe sideways between
// them; from For You a swipe opens the maker's profile), the feed under it, and + to post.
// The song playing in the app stops while you watch, and picks up from the same place after.
import { useResting, WaveRest } from '../../components/WaveRest';
import { Image } from 'expo-image';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { isCovered, useAwake } from '../../lib/awake';
import { fitFor, WholePhoto } from '../../components/WaveLook';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T, tight } from '../../components/ui';
import { WaveFeed } from '../../components/WaveFeed';
import { CarryOnCard } from '../../components/CarryOnCard';
import { PostedCard } from '../../components/PostedCard';
import { onWaveUp, wakeUpload } from '../../lib/waveUpload';
import { useAccount } from '../../lib/account';
import { ApiError, warm, warmNow } from '../../lib/api';
import { settle } from '../../lib/motion';
import { usePlayer } from '../../lib/player';
import { OverPicture } from '../../lib/onPicture';
import { SIDE_FROM, SIDE_LOST, setSideways, useBare, useLastPhoto, useSeeking } from '../../lib/seeking';
import { useSettings } from '../../lib/settings';
import { addPage, feed, feedAt, feedKept, fillFeeds, keepOrder, loadBadge, onFeedKept, pageAfter, tabIsFresh, takeFeed, pickRegion, useCity, useRegion, useViewing, type FeedTab, type Wave } from '../../lib/waves';
import { SuggestedPeople } from '../../components/SuggestedPeople';
import { useFresh } from '../../lib/fresh';
import { onLive } from '../../lib/live';
import { goWaves, onFreshWaves, onWavesTap, sideAt, UNDER, setWavesTab, useWavesPlace, wavesTabNow } from '../../lib/wavesNav';
import { loadStories, wakeStories } from '../../lib/stories';
import { Place } from '../../components/Place';
import { FriendStories } from '../../components/FriendStories';
import { Ground } from '../../components/Backdrop';
import Inbox from '../messages';
import WaveProfile from '../wave-profile';
import { AuthorSide, useAuthorSide } from '../../components/AuthorSide';
import { wavesBarTop } from '../../components/WavesBar';
import { CitySheet } from '../../components/CitySheet';
import { columnsAtTop, columnsToTop, WaveColumns } from '../../components/WaveColumns';
import { WaveTabs } from '../../components/WaveTabs';
import { handOverDraft, noteUnsaved, startWave, takeUnsaved, type Draft } from '../../lib/waveDraft';
import { loadOffline, offlineWaves, useOffline } from '../../lib/offlineWaves';
import { handWaves } from '../../lib/waves';

// Asked once each time the app opens: the wave that was being made when it closed.
const askedUnsaved = new Set<number>();

type Tab = FeedTab;
// Left to right, in either language: past For You is whoever made the wave. Friends has its place on the bar below.
const ORDER: Tab[] = ['city', 'community', 'following', 'foryou'];
/** These two are a grid in two columns; the others fill the screen. */
const inColumns = (tab?: Tab) => tab === 'city' || tab === 'community';
const EMPTY = () => ({ foryou: kept.foryou, following: kept.following, friends: kept.friends, community: kept.community, city: kept.city });
const kept = feedKept;

/** A tab's own place in the row of them: it stands `at` places along, less how far the row has moved. */
function Side({ at, slide, width, behind, last, children }: { at: number; slide: SharedValue<number>; width: number; /** Only a picture: touches go through it. */ behind?: boolean; /** The last tab's place: past it the maker's profile comes over, and what's here goes only a little of the way. */ last?: number; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: at * width - slide.value + (last === undefined ? 0 : Math.max(0, slide.value - last * width) * (1 - UNDER)) }] }));
  return <Animated.View pointerEvents={behind ? 'none' : 'auto'} style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width }, style]}>{children}</Animated.View>;
}

export default function WavesTab() {
  const { t, lang, rtl, colors } = useSettings();
  const city = useCity(); const region = useRegion(); const [choosing, setChoosing] = useState(false);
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
  const insets = useSafeAreaInsets();
  const resting = useResting();
  const player = usePlayer();
  const { clear } = useViewing();
  const { height } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>(wavesTabNow);
  // Straight from the phone: the tabs as they were left, before the server is asked.
  fillFeeds(account.token);
  const [lists, setLists] = useState<Record<Tab, Wave[]>>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const [needSignIn, setNeedSignIn] = useState(false);
  const [unsaved, setUnsaved] = useState<Draft | null>(null);
  const myId = account.listener?.id || 0; const myPage = account.listener?.artist?.id;
  useEffect(() => { setUnsaved(null); if (!myId || askedUnsaved.has(myId) || !account.token) return; askedUnsaved.add(myId); takeUnsaved().then((d) => { setUnsaved(d); /* Kept until something is done with it. */ if (d) noteUnsaved(d, d.savedAt); }); wakeStories(account.token); wakeUpload(account.token, Number(myPage) || null); }, [account.token, myId]); // eslint-disable-line react-hooks/exhaustive-deps
  const away = useOffline();
  useEffect(() => { loadOffline(account.token).catch(() => {}); }, [account.token]);
  const busy = useRef(false);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  // The music stops on the way in, and stays stopped wherever you go in Waves.
  const awake = useAwake();
  useEffect(() => { if (focused && player.playing && !isCovered()) player.hush(); }, [focused, player.playing, awake]); // eslint-disable-line react-hooks/exhaustive-deps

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
      let r = await feed(which, account.token, which !== 'foryou' ? { before: more ? pageAfter(which) : undefined } : quiet ? {} : { skip: have.map((w) => w.id) });
      if (mine !== turn.current) return;
      setNeedSignIn(Boolean(r.signIn));
      if (more) {
        // (A page that's all here already: on to the one after it.)
        for (let i = 0; !addPage(which, r.waves) && r.waves.length && which !== 'foryou' && i < 5; i++) { r = await feed(which, account.token, { before: pageAfter(which) }); if (mine !== turn.current) return; }
      } else if (r.waves.length || !have.length || which !== 'foryou') {
        // A grid that's been scrolled keeps every wave where it is; the new ones come after them.
        const stay = quiet && inColumns(which) && !columnsAtTop(which) && have.length; if (stay) feedAt[which] = have.length - 1;
        takeFeed(which, r.waves, account.token, quiet && Boolean(r.waves.length) && (!inColumns(which) || Boolean(stay))); if (stay) feedAt[which] = 0;
      }
      setLists((l) => ({ ...l, [which]: kept[which] }));
    } catch (e) {
      // No connection as the app opens: the ones kept for that come first. Otherwise it stays as it was.
      if (mine !== turn.current || which !== 'foryou' || more || e instanceof ApiError || tabIsFresh(which, account.token) || feedAt.foryou) return;
      await loadOffline(account.token).catch(() => {}); const own = offlineWaves();
      if (!own.length || mine !== turn.current || feedAt.foryou) return;
      const have = new Set(own.map((w) => w.id)); kept.foryou = [...own, ...kept.foryou.filter((w) => !have.has(w.id))]; setLists((l) => ({ ...l, foryou: kept.foryou }));
    }
    finally { if (mine === turn.current) { busy.current = false; setLoading(false); } }
  }, [account.token]);
  // Shown from the phone at once; brought up to date behind it the first time each tab is opened.
  useEffect(() => { if (!kept[tab].length) load(tab); else if (!tabIsFresh(tab, account.token)) load(tab, false, true); }, [tab, account.token]); // eslint-disable-line react-hooks/exhaustive-deps

  // The grid beside this tab is ready before it's reached.
  useEffect(() => {
    if (!focused) return; const i = ORDER.indexOf(tab);
    const id = setTimeout(() => [ORDER[i - 1], ORDER[i + 1]].filter((x) => i >= 0 && inColumns(x) && !tabIsFresh(x, account.token)).forEach((x) => feed(x, account.token).then((r) => { if (!tabIsFresh(x, account.token)) takeFeed(x, r.waves, account.token, false); }).catch(() => {})), 1500);
    return () => clearTimeout(id);
  }, [focused, tab, account.token]);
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
    else if (Date.now() - looked.current > 5 * 6e4 || !tabIsFresh(tab, account.token)) load(tab, false, true);
    looked.current = Date.now();
  }, { on: onFeed, every: 60, mine: false, when: (c) => c.note?.what === 'waves' || (!c.mine && !c.note && !tabIsFresh(tab, account.token)) });
  // Left: next time it opens on one you haven't come to yet.
  useEffect(() => { if (!awake && !isCovered()) keepOrder(true); }, [awake]);
  // The app opens here: the music is made ready behind it, so its button finds it there.
  const tabs = useNavigation() as any;
  useEffect(() => { if (!focused || !awake || !account.listener) return; const id = setTimeout(() => { try { tabs.preload('index'); } catch { /* made when it's opened */ } }, 2500); return () => clearTimeout(id); }, [focused, awake, account.listener?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sideways: the page follows the finger, then the next tab slides in; past For You, the maker's profile.
  const { width } = useWindowDimensions();
  // Tabs stand side by side, each in a place of its own (slot): moving on is only a glide from one place to the next,
  // so the new one is already where it belongs when it takes over from its picture and nothing jumps.
  const [slot, setSlot] = useState(0);
  const [coming, setComing] = useState<{ tab: Tab; slot: number } | null>(null);
  const place0 = useSharedValue(0); // the slot you're on
  const slide = useSharedValue(0); // how far along, in points
  const began = useSharedValue(0);
  const calm = useSharedValue(0);
  const [at, setAt] = useState(feedAt[tab] || 0);
  // The page Home goes back to, and whether Friends has been opened yet.
  const home = useRef<Tab>('foryou'); if (tab !== 'friends') home.current = tab;
  const [friendsMade, setFriendsMade] = useState(tab === 'friends'); useEffect(() => { if (tab === 'friends') setFriendsMade(true); clearTimeout(settling.current); setAt(feedAt[tab] || 0); }, [tab]);
  // Kept at once; this page itself is drawn again only after the swipe has come to rest.
  const settling = useRef<any>(null); useEffect(() => () => clearTimeout(settling.current), []);
  const rest = (i: number) => { clearTimeout(settling.current); settling.current = setTimeout(() => setAt(i), 400); };
  const onIndex = useCallback((i: number) => { feedAt[home.current] = i; rest(i); }, []);
  const onFriendsIndex = useCallback((i: number) => { feedAt.friends = i; rest(i); }, []);
  useEffect(() => { if (!focused || !account.listener) return; const id = setTimeout(() => setMade({ inbox: true, profile: true }), 2500); return () => clearTimeout(id); }, [focused, account.listener?.id]);
  const nowWave = lists[tab][at];
  // One of yours has just gone up: on screen at once, first on the tab you're on.
  const [fresh, setFresh] = useState(0);
  const putUp = useRef((_: Wave) => {});
  putUp.current = (w) => {
    // One that isn't for everyone never goes on For You or the other open pages, not even for you: it's on your profile.
    if (w.visibility && w.visibility !== 'everyone') { goWaves('profile'); return; }
    const to = home.current; goWaves('feed'); kept[to] = [w, ...kept[to].filter((x) => x.id !== w.id)]; feedAt[to] = 0; setTab(to); setAt(0); setLists((l) => ({ ...l, [to]: kept[to] })); setFresh((n) => n + 1);
  };
  useEffect(() => onWaveUp((w) => putUp.current(w)), []);
  // The bar under the waves: Home (again: new waves) and Friends.
  const tapped = useRef((_: Tab) => {});
  useEffect(() => onWavesTap((to) => tapped.current(to)), []);
  useEffect(() => onFreshWaves(() => { clearTimeout(settling.current); setComing(null); setSideOpen(false); setChoosing(false); setTab('foryou'); slide.value = place0.value * width; }), [width]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setWavesTab(tab); }, [tab]);
  // Its picture stays over it for the moment the feed under it takes to come up.
  const [cover, setCover] = useState<number | null>(null);
  useEffect(() => { if (cover === null) return; const id = setTimeout(() => setCover(null), 220); return () => clearTimeout(id); }, [cover]);
  const landed = (to: Tab, there: number) => { setTab(to); setSlot(there); setCover(there); setComing(null); };
  const go = (to: Tab, by: 1 | -1) => {
    if (Platform.OS !== 'web') require('../../lib/haptics').selectionAsync().catch(() => {});
    const there = slot + by; setComing({ tab: to, slot: there }); place0.value = there;
    slide.value = withTiming(there * width, { duration: 240, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(landed)(to, there); });
  };
  // Cut short by a finger, or turned on its side: it still ends where it was going.
  useEffect(() => { if (!coming) return; const id = setTimeout(() => { slide.value = coming.slot * width; landed(coming.tab, coming.slot); }, 420); return () => clearTimeout(id); }, [coming]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { slide.value = place0.value * width; }, [width]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (to: Tab) => { if (coming) return; if (to === tab) { load(to); return; } go(to, ORDER.indexOf(to) > ORDER.indexOf(tab) ? 1 : -1); };
  // Between Home and Friends nothing slides: one fades over the other, each as it was left.
  tapped.current = (to) => {
    if (coming) return;
    if (to === 'friends' ? tab !== 'friends' : tab === 'friends') { if (Platform.OS !== 'web') require('../../lib/haptics').selectionAsync().catch(() => {}); setTab(to === 'friends' ? 'friends' : home.current); }
    else if (to === 'foryou' && tab !== 'foryou') pick('foryou'); else load(to);
  };
  // Past the last tab: whoever made the wave on screen, beside it.
  const [sideOpen, setSideOpen] = useState(false); const beside = (open: boolean) => { if (open && Platform.OS !== 'web') require('../../lib/haptics').selectionAsync().catch(() => {}); setSideOpen(open); };
  const isLast = tab === ORDER[ORDER.length - 1];
  const swiped = (left: boolean) => {
    const i = ORDER.indexOf(tab); const back = () => { slide.value = withTiming(place0.value * width, { duration: 240, easing: Easing.out(Easing.cubic) }); };
    if (i < 0 || coming) { back(); return; }
    if (left && i === ORDER.length - 1) {
      if (!lists[tab][feedAt[tab] || 0]?.author) { back(); return; }
      slide.value = withTiming((slot + 1) * width, { duration: 240, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(beside)(true); });
      return;
    }
    const to = ORDER[i + (left ? 1 : -1)];
    if (to) go(to, left ? 1 : -1); else back();
  };
  const pal = useAuthorSide({ wave: tab === 'friends' ? nowWave : undefined, on: tab === 'friends' && !clear, bottom: wavesBarTop(insets.bottom) + 24, bar: true });
  const seeking = useSeeking(); const bare = useBare() === 'all';
  const edge = tab === ORDER[0];
  const across = useRef<any>(undefined);
  // Many photos: the swipe is theirs until the last one, and from there only onwards.
  const lastPhoto = useLastPhoto(); const album = !inColumns(tab) && nowWave?.kind === 'photo' && (nowWave.photos?.length || 0) > 1;
  const sideways = Gesture.Pan().withRef(across).activeOffsetX(album ? [-SIDE_FROM, 9999] : [-SIDE_FROM, SIDE_FROM]).failOffsetX(album ? 12 : [-9999, 9999]).failOffsetY([-SIDE_LOST, SIDE_LOST]).maxPointers(1)
    // Not over the progress line at the bottom.
    .hitSlop({ bottom: -(wavesBarTop(insets.bottom) + 24) })
    .enabled(!seeking && tab !== 'friends' && !coming && !sideOpen && (inColumns(tab) || !clear) && (!album || lastPhoto))
    // From where the finger was when it began to count, so the page doesn't start with a jump.
    .onStart((e) => { began.value = e.translationX; runOnJS(setSideways)(true); }).onFinalize(() => { runOnJS(setSideways)(false); })
    .onUpdate((e) => { const x = album ? Math.min(0, e.translationX - began.value) : e.translationX - began.value; slide.value = place0.value * width - (edge && x > 0 ? x * 0.2 : x); })
    .onEnd((e) => {
      const x = e.translationX - began.value;
      const far = !(album && x > 0) && (Math.abs(x) > width * 0.28 || (Math.abs(e.velocityX) > 700 && e.velocityX * x > 0));
      if (!far || (edge && x > 0)) { slide.value = withTiming(place0.value * width, { duration: 220, easing: Easing.out(Easing.cubic) }); return; }
      runOnJS(swiped)(x < 0);
    });
  // Friends is read ahead, so it's there the first time it's opened.
  useEffect(() => {
    if (!focused || !account.token || !account.listener) return;
    const id = setTimeout(() => {
      if (!kept.friends.length) feed('friends', account.token).then((r) => { if (!kept.friends.length && r.waves.length) { takeFeed('friends', r.waves, account.token, true); setLists((l) => ({ ...l, friends: kept.friends })); } }).catch(() => {});
    }, 1500);
    return () => clearTimeout(id);
  }, [focused, account.token, account.listener?.id]);
  const bar = useAnimatedStyle(() => ({ opacity: interpolate(calm.value, [0, 0.35], [1, 0], Extrapolation.CLAMP), transform: [{ translateX: -sideAt.value * width * UNDER }] }));

  // The pages behind the feed aren't drawn again as it moves on.
  const inbox = useMemo(() => <Ground><Inbox waves /></Ground>, []);
  const profilePage = useMemo(() => <Ground><WaveProfile key={myProfile.kind + myProfile.id} me={myProfile} /></Ground>, [myProfile.kind, myProfile.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = insets.top;
  const bottomInset = wavesBarTop(insets.bottom) + 6;
  const nameOf = (k: Tab) => (k === 'foryou' ? t('forYou') : k === 'friends' ? t('friends') : k === 'following' ? t('followingTab') : k === 'community' ? t('communityTab') : city ? city[lang === 'ar' ? 'ar' : 'en'] : t('nearYou'));
  const remove = (id: number) => { kept[tab] = kept[tab].filter((w) => w.id !== id); setLists((l) => ({ ...l, [tab]: kept[tab] })); };
  const emptyOf = (of: Tab) => (
          <View style={{ alignItems: 'center', gap: 12, width: width - 60 }}>
            <T weight="bold" size={18} style={{ color: '#fff', textAlign: 'center' }}>{of === 'foryou' ? t('noWavesYet') : needSignIn ? t('signInForFollowing') : of === 'friends' ? t('noFriendsWaves') : of === 'city' ? t('noCityWaves', { name: city ? city[lang === 'ar' ? 'ar' : 'en'] : t('yourCity') }) : of === 'community' ? t('noWavesYet') : t('noFollowingWaves')}</T>
            <Press onPress={() => (needSignIn ? router.push('/account') : startWave(router.push))} style={{ paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={15} style={{ color: colors.overText }}>{needSignIn ? t('signIn') : t('postWave')}</T>
            </Press>
            {of === 'foryou' && away.list.length ? (
              <Press onPress={() => { const l = offlineWaves(); router.push({ pathname: '/wave', params: { id: String(l[0].id), list: 'hand:' + handWaves(l) } }); }} style={{ paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: '#fff' }}>{t('offlineWaves')} · {away.list.length}</T></Press>
            ) : null}
            {(of === 'following' || of === 'friends') && !needSignIn && account.token ? <SuggestedPeople dark onFollowed={() => load(of)} /> : null}
          </View>
  );
  const feedOf = (of: Tab) => (
      <WaveFeed across={of === 'friends' ? pal.across : across} key={of + (of === 'friends' ? '' : fresh)} waves={lists[of]} height={height} bottomInset={bottomInset} focused={focused && onFeed && !resting && !sideOpen && !pal.open && tab === of} loading={loading && !tabIsFresh(of, account.token)} calm={calm} startIndex={Math.min(feedAt[of] || 0, Math.max(0, lists[of].length - 1))} onIndex={of === 'friends' ? onFriendsIndex : onIndex}
        onEnd={() => load(of, true)} onRemoved={remove} onRefresh={() => load(of)}
        empty={emptyOf(of)} />
  );
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <GestureDetector gesture={sideways}>
      <View collapsable={false} style={{ flex: 1, overflow: 'hidden' }}>
      {inColumns(home.current) ? null : <Side key={'feed' + slot} at={slot} slide={slide} width={width} last={isLast ? slot : undefined}>{feedOf(home.current)}</Side>}
      {/* The grids, this one or the ones beside it, stay as they are while the row moves. */}
      {(['city', 'community'] as const).map((k) => {
        const me = home.current; const at = coming?.tab === k ? coming.slot : k === me ? slot : slot + ORDER.indexOf(k) - ORDER.indexOf(me); if (coming?.tab !== k && Math.abs(at - slot) > 1) return null;
        if (coming && coming.tab !== k && k !== me && at === coming.slot) return null;
        return <Side key={k === 'city' ? 'city' + (region?.en || '') : k} at={at} slide={slide} width={width} behind={k !== me || Boolean(coming)}><WaveColumns name={k} waves={lists[k]} width={width} height={height} top={top + 44} bottom={bottomInset} loading={!lists[k].length && (loading || !tabIsFresh(k, account.token))} empty={emptyOf(k)} onEnd={() => { if (k === 'city') load(k, true); }} onRefresh={() => load(k)} /></Side>;
      })}
      {/* The tabs beside this one peek in as you swipe: the wave each was left on. */}
      {([-1, 0, 1] as const).map((side) => {
        const there = slot + side; if (!side && (cover !== slot || inColumns(tab))) return null;
        const to = coming?.slot === there ? coming.tab : !side ? tab : ORDER.includes(tab) ? ORDER[ORDER.indexOf(tab) + side] : undefined;
        if (inColumns(to)) return null;
        const w = to && lists[to][feedAt[to] || 0]; const uri = w && (w.poster || (w.kind === 'photo' ? w.video : ''));
        return uri ? <Side key={there} at={there} slide={slide} width={width} last={isLast ? slot : undefined} behind>{w.kind === 'photo' ? <WholePhoto uri={uri} width={width} height={height - bottomInset} ratio={w.width && w.height ? w.height / w.width : undefined} /> : <Image source={{ uri }} style={{ width, height }} contentFit={fitFor(w.width, w.height, width, height)} />}</Side> : null;
      })}
      </View>
      </GestureDetector>
      {/* Friends stands over it, ready from the first visit: going there and back never starts either one again. */}
      {friendsMade ? <Place on={tab === 'friends'} keep><GestureDetector gesture={pal.gesture}><Animated.View collapsable={false} style={[{ flex: 1 }, pal.moved]}>{feedOf('friends')}</Animated.View></GestureDetector></Place> : null}
      <WaveRest active={focused && onFeed} />
      <PostedCard top={top + 52} bannerTop={insets.top + 4} />
      <OverPicture value>
      {/* Clear display hides the top bar too. */}
      <Animated.View pointerEvents={bare ? 'none' : 'box-none'} style={[{ position: 'absolute', top, left: 0, right: 0, height: tab === 'friends' ? 54 : 44, display: clear && !inColumns(tab) ? 'none' : 'flex' }, bar, bare && { opacity: 0 }]}>
        {tab === 'friends' ? (
          // Its name with your friends' stories beside it.
          <View pointerEvents="box-none" style={{ flex: 1, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 }}>
            <Press onPress={() => load('friends')} hitSlop={8} accessibilityLabel={t('friends')}><T weight="bold" size={25} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: '#fff', letterSpacing: tight(t('friends'), -0.8) }}>{t('friends')}</T></Press>
            <View style={{ flex: 1, flexDirection: 'row' }}><FriendStories /></View>
            <Press onPress={() => router.push('/wave-search')} hitSlop={10} accessibilityLabel={t('search')} style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-search" size={26} color="#fff" /></Press>
          </View>
        ) : (
          // At the corner, back to the music; the tabs; a search.
          <View pointerEvents="box-none" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11 }}>
            <Press onPress={() => router.navigate('/')} hitSlop={10} accessibilityLabel={t('backToMusic')} style={{ width: 26, height: 28, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-song" size={25} color="#fff" /></Press>
            <View style={{ width: width - 90 }}>
              <WaveTabs tabs={ORDER.map((k) => ({ key: k, label: nameOf(k), extra: k === 'city' ? <Press onPress={() => setChoosing(true)} hitSlop={{ top: 10, bottom: 8, left: 2, right: 10 }} accessibilityLabel={t('changeRegion')} style={{ paddingLeft: 3, height: 34, justifyContent: 'center' }}><Icon name="w-caret" size={13} color="#fff" /></Press> : undefined }))} on={tab} coming={coming?.tab} slide={slide} slot={slot} width={width} pick={pick} room={width - 90} />
            </View>
            <Press onPress={() => router.push('/wave-search')} hitSlop={10} accessibilityLabel={t('search')} style={{ width: 26, height: 28, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-search" size={25} color="#fff" /></Press>
          </View>
        )}
      </Animated.View>
      </OverPicture>
      {isLast ? <AuthorSide at={slot + 1} slide={slide} width={width} wave={lists[tab][feedAt[tab] || 0] || nowWave} open={sideOpen} onClosed={() => setSideOpen(false)} bar /> : null}
      {unsaved && focused ? <CarryOnCard key={unsaved.savedAt} draft={unsaved} onGone={() => setUnsaved(null)} onEdit={() => { handOverDraft(unsaved); setUnsaved(null); router.push('/wave-post'); }} /> : null}
      <CitySheet open={choosing} onClose={() => setChoosing(false)} picked={region} onPick={(c) => { if (c?.en !== region?.en) { columnsToTop('city'); pickRegion(c); if (tab === 'city') load('city'); } if (tab !== 'city') pick('city'); }} />
      {tab === 'friends' ? pal.page : null}
      {/* The bar's other pages, in place. */}
      {account.listener && made.inbox ? <Place on={place === 'inbox'} under={!onFeed}>{inbox}</Place> : null}
      {account.listener && made.profile ? <Place on={place === 'profile'} under={!onFeed}>{profilePage}</Place> : null}
    </View>
  );
}
