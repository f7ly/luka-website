// A Waves profile: a background picture fading into the page, the picture with its note, the name with @username under it, the
// numbers on one line, the bio and links, Add bio and Drafts (yours), then the tabs with a pill that
// glides. (Someone else's top is its own: components/PersonHead.) Trdds (an artist's), Waves, Private (yours), Reposts, Tagged, Saved (yours) and Liked (yours, or theirs when they show it).
import { goBack as leavePage } from '../lib/goBack';
import { OnEdge } from '../components/FaceFrame';
import * as Clipboard from 'expo-clipboard';
import { GlassMenu, type GlassItem } from '../components/GlassMenu';
import { useCatalog } from '../lib/catalog';
import { WaveMenu } from '../components/WaveMenu';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useEffect, useRef, useMemo, useState, useCallback } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, RefreshControl, Share, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { barFollows, useBehindBar } from '../lib/barSize';
import Animated, { FadeIn, FadeOut, interpolate, runOnJS, useAnimatedRef, useAnimatedReaction, useDerivedValue, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming, Extrapolation } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HandleLine, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { SHAPE, tileRow, WaveTiles } from '../components/WaveGrid';
import { DraftCover } from '../components/VideoStill';
import { useAccount } from '../lib/account';
import { askedPerson, followPerson, followsPerson, forgetFollows, onFollowMoved, noteAsked, usePeopleFollows } from '../lib/people';
import { CollectionGrid } from '../components/Collections';
import { SavedSounds } from '../components/SavedSounds';
import { ArtistMusic } from '../components/ArtistMusic';
import { PlaylistRow } from '../components/WavePlaylists';
import { Count } from '../components/Count';
import { LockIcon } from '../components/LockIcon';
import { MainButton } from '../components/kit';
import { GLIDE, TABS_TALL, TabPills, type TabFace } from '../components/TabPill';
import { SuggestedCards } from '../components/SuggestedPeople';
import { BannerFade, bannerTall, headAt, PageNote, HandleTap, PersonHead } from '../components/PersonHead';
import { useFullMenu, type Full } from '../components/FullMenu';
import { useMark } from '../components/VerifiedSheet';
import { MenuSheet, reportReasons, toast, type MenuItem } from '../components/WaveSheets';
import { useAffiliates, type Tied } from '../lib/affiliates';
import { API_BASE, ApiError, api, keepAnswer, making, peek } from '../lib/api';
import { SwitchAccount } from '../components/SwitchAccount';
import { BigPicture, type Big } from '../components/BigPicture';
import { changePicture } from '../lib/profilePhotos';
import { useFitter } from '../components/PhotoCropper';
import { useBackgroundMenu } from '../components/BackgroundMenu';
import { useFresh } from '../lib/fresh';
import { askAlerts } from '../lib/notifications';
import { useWavesPlace } from '../lib/wavesNav';
import { useClockOver } from '../lib/clock';
import { orGone } from '../lib/gone';
import { dropWavesBy, waveById, wavesBy } from '../lib/wavesDb';
import { sayWhy } from '../lib/sayWhy';
import { onWho, whoNow } from '../lib/who';
import { useSettings, Wearing } from '../lib/settings';
import { paletteOf, wornAs, type MyTheme } from '../lib/themes';
import { Ground } from '../components/Backdrop';
import { short, type Wave, type WaveAuthor } from '../lib/waves';
import { BIG_BOX, BIG_EDGE, FACE_BOX, FACE_EDGE, ProfilePicture, type FaceRing } from '../components/StoryTray';
import { ProfileNote } from '../components/Notes';
import { ringDrawn, ringTurn } from '../lib/ring';
import { useSideways } from '../lib/seeking';
import { UNREAD_ELSEWHERE } from '../lib/theme';
import { handStories, storiesOf, useStories, useStoryPosting, type StoryGroup } from '../lib/stories';
import { draftsNow, draftsSize, listDrafts, type Draft } from '../lib/waveDraft';
import { startWave } from '../lib/waveDraft';
import { PullSpinner, usePullToRefresh } from '../components/PullSpinner';
import { StoryHighlights } from '../components/StoryHighlights';
import { highlightsKept, highlightsOf } from '../lib/stories';

type Profile = {
  author: WaveAuthor & { bio?: string; gone?: boolean }; mine: boolean; stats: { following: number; followers: number; likes: number; posts?: number };
  waves: Wave[]; privateWaves?: Wave[]; reposts?: Wave[]; saved?: Wave[]; liked: Wave[];
  showLiked?: boolean; locked?: boolean; private?: boolean; background?: string; links?: string[];
  /** Blocked either way; youBlocked when it was you (then you can unblock). */
  blocked?: boolean; youBlocked?: boolean;
  /** You asked to follow (private), and whether they follow you. */
  requested?: boolean; followsMe?: boolean;
  /** A friend's theme, when they let friends see it. */ theme?: MyTheme;
  /** When the account was made. */ joinedAt?: string;
  /** Someone tagged them in a wave you may see. */ tagged?: boolean;
  /** Where each list goes on from (0: all of it is here). */ next?: Partial<Record<Tab, number>>;
  /** You hear about their new waves (there only for accounts you may turn it on for). */ bell?: boolean;
  /** What you may do to this account, each naming what a tap does; the server says, and checks again. */
  powers?: { ban?: 'ban' | 'unban'; verify?: 'verify' | 'unverify'; label?: 'label' | 'unlabel' } | null; banned?: boolean; full?: Full | null;
};
/** Never opened before: their name, face and the waves the phone has, until the server's answer comes
 *  (numbers show as a dash meanwhile). */
function sketch(kind: 'artist' | 'person', id: number, token: string | null): Profile | null {
  const waves = wavesBy(token, kind, id);
  if (!waves.length) return null;
  return { author: waves[0].author, mine: waves[0].mine, stats: { following: -1, followers: -1, likes: -1 }, background: waves[0].author.behind, waves: waves.filter((w) => !w.visibility || w.visibility === 'everyone'), liked: [] };
}
const gone = (p?: Profile | null) => (p?.author?.gone ? { ...p, author: orGone(p.author) } : p || null);
type Tab = 'music' | 'waves' | 'private' | 'reposts' | 'tagged' | 'saved' | 'liked';

/** Opened beside a wave, by drawing it to the left. */ type Side = { wave: Wave; back: () => void; /** It's all the way in. */ open: boolean };
type Way = { side?: Side; me?: { kind: string; id: string }; who?: { kind: string; id: string } };
/** A friend's profile wears their theme, when they let friends see it. */
/** The stories each profile had when it was last open: its ring is there from the first moment the next time. */
const knownStories = new Map<string, StoryGroup[]>();

/** The buttons under someone's name. */
const BUTTON = { height: 46, borderRadius: 23, paddingHorizontal: 12, gap: 6 } as const;

export default function WaveProfile(way: Way) {
  const { colors } = useSettings(); const { token } = useAccount();
  const params = useLocalSearchParams<{ kind?: string; id: string }>(); const { kind, id } = way.me || way.who || params;
  const [theirs, setTheirs] = useState(() => wornAs(peek<Profile>(pathOf(kind, id), token)?.theme));
  const own = way.me ? null : paletteOf(theirs);
  // In their colours, or standing over a wave, the phone's clock goes by this page and not by what's under it.
  const night = (own || colors).dark; useClockOver(way.side ? (way.side.open ? night : undefined) : own ? night : undefined);
  // (The page stays the same one when their theme comes on.)
  return <Wearing colors={own || colors}><Ground own={!own}><Page {...way} onTheme={setTheirs} /></Ground></Wearing>;
}
const pathOf = (kind: string | undefined, id: string) => `/api/app/w/profile/${kind === 'artist' ? 'artist' : 'person'}/${Number(id)}`;

function Page({ me, who, side, onTheme }: { side?: Side; onTheme: (worn: string) => void; /** This one, whatever the address says (opened by @name). */ who?: { kind: string; id: string }; /** Your own, standing behind Waves' bar: no way back, room for the bar. */ me?: { kind: string; id: string } }) {
  const params = useLocalSearchParams<{ kind?: string; id: string; tab?: string; /** Which part of Saved. */ kept?: string; /** The wave they came from. */ from?: string }>();
  const { kind, id } = me || who || params;
  const which = kind === 'artist' ? 'artist' : 'person';
  const { t, colors, rtl, lang } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const path = pathOf(kind, id);
  const [tools, setTools] = useState(false);
  // The wave they came from: its maker's name and picture are here from the first moment.
  const [came] = useState<Wave | null>(() => side?.wave || (!me && !who && params.from ? waveById(account.token, Number(params.from)) : null));
  const goBack = () => (side ? side.back() : leavePage());
  const [data, setRaw] = useState<Profile | null>(() => gone(peek<Profile>(path, account.token)) || sketch(which, Number(id), account.token) || (came ? { author: came.author, mine: came.mine, stats: { following: -1, followers: -1, likes: -1 }, background: came.author.behind, waves: [], liked: [] } as Profile : null));
  // From a wave, what's under the name comes in all at once, when all of it is here: nothing on the page moves after.
  const lists = `/api/app/w/playlists/of/${which}/${Number(id)}`;
  const [whole, setWhole] = useState(() => !came || Boolean(peek(path, account.token) && peek(lists, account.token) && highlightsKept(which, Number(id), account.token)));
  useEffect(() => {
    if (whole) return;
    let live = true; const on = () => { if (live) setWhole(true); };
    const rest = Promise.allSettled([highlightsOf(which, Number(id), account.token), api(lists, { token: account.token })]);
    api<Profile>(path, { token: account.token }).then((p) => { setData(p); setTimeout(on, 900); return rest; }).then(on, on);
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [switcher, setSwitcher] = useState(false);
  // Something waits in another of your accounts: a red dot by your name.
  const others = account.saved.some((x) => x.listener.id !== account.listener?.id && (x.listener.unread || 0) > 0);
  const setData = (p: Profile | null) => { setRaw(gone(p)); if (p) onTheme(wornAs(p.theme)); };
  const [tab, showTab] = useState<Tab>(!me && !who && params.tab === 'saved' ? 'saved' : 'waves');
  // The tab before stays beside the next one while the two slide over with the pill.
  const [leaving, setLeaving] = useState<{ tab: Tab; way: number } | null>(null); const slide = useSharedValue(1); const order = useRef<Tab[]>([]);
  const picked = useRef(false);
  const setTab = (to: Tab) => {
    picked.current = true;
    if (to === tab) return; const way = (order.current.indexOf(to) > order.current.indexOf(tab) ? 1 : -1) * (rtl ? -1 : 1);
    setRoom(pulled.value > 1 ? Math.ceil(pulled.value + height - foot - lowY.value - boxY.value) : 0);
    setLeaving({ tab, way }); showTab(to); slide.value = 0; slide.value = withTiming(1, GLIDE, (done) => { if (done) runOnJS(setLeaving)(null); });
  };
  const comes = useAnimatedStyle(() => ({ transform: [{ translateX: leaving ? (1 - slide.value) * leaving.way * width : 0 }] }), [leaving, width]);
  const goes = useAnimatedStyle(() => ({ transform: [{ translateX: leaving ? -slide.value * leaving.way * width : 0 }] }), [leaving, width]);
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState<'waves' | 'folders' | 'sounds'>(!me && !who && params.kept === 'sounds' ? 'sounds' : 'waves'); // (what Saved shows)
  const [menu, setMenu] = useState<{ title?: string; items: MenuItem[] } | null>(null); const mark = useMark();
  const [suggest, setSuggest] = useState(false);
  usePeopleFollows();
  // Waves they're tagged in, asked for when that tab opens.
  const [tagged, setTagged] = useState<Wave[] | null>(null);
  const tagId = Number(data?.author.id) || 0;
  useEffect(() => { if (tab === 'tagged' && data && !tagId) setTagged([]); else if (tab === 'tagged' && tagId) api<{ waves: Wave[] }>(`/api/app/w/tagged/${tagId}`, { token: account.token }).then((r) => setTagged(r.waves)).catch(() => setTagged((l) => l || [])); }, [tab, tagId, Boolean(data), account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // Not there any more, or no answer: said, never an empty shape forever.
  const [missing, setMissing] = useState<'' | 'gone' | 'failed'>('');
  const load = () => api<Profile>(path, { token: account.token }).then((p) => { setMissing(''); setData(p); }).catch((e) => setMissing(e instanceof ApiError && e.status === 404 ? 'gone' : 'failed'));
  useEffect(() => { setMissing(''); }, [path]);
  useEffect(() => { if (!making()) load(); }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // Followed or unfollowed anywhere: your number moves on the phone at once, and in what's kept there.
  const mineNow = Boolean(data?.mine);
  useEffect(() => (mineNow ? onFollowMoved((by) => setRaw((d) => { if (!d) return d; const next = { ...d, stats: { ...d.stats, following: Math.max(0, d.stats.following + by) } }; keepAnswer(path, account.token, next); return next; })) : undefined), [mineNow, path, account.token]);
  // What's past the first 200 of each list, as you near the end.
  const [parts, setParts] = useState<Record<string, { waves: Wave[]; next: number }>>({});
  const paging = useRef(false); const partsOf = useRef(path); partsOf.current = path;
  useEffect(() => { setParts({}); }, [path, account.token]);
  const readPart = async (from: number) => {
    if (paging.current || tab === 'tagged' || tab === 'music') return;
    paging.current = true;
    try {
      const r = await api<{ waves: Wave[]; next: number }>(`${path}?part=${tab}&from=${from}`, { token: account.token });
      if (partsOf.current === path) setParts((all) => ({ ...all, [tab]: { waves: [...(all[tab]?.waves || []), ...r.waves], next: r.next } }));
    } catch { /* the next scroll tries again */ }
    paging.current = false;
  };
  const [songRows, setSongRows] = useState(30);
  const more = () => { if (tab === 'music') { setSongRows((n) => n + 30); return; } const next = parts[tab] ? parts[tab].next : data?.next?.[tab] || 0; if (next) readPart(next); };
  const moreRef = useRef(more); moreRef.current = more; const nearEnd = () => moreRef.current(); const askedAt = useSharedValue(0);
  // As it really is, without pulling.
  const place = useWavesPlace();
  useFresh(() => { load(); if (account.token && id) storiesOf(which, Number(id), account.token).then((l) => { knownStories.set(which + id + (account.token || ''), l); setStories(l); setAsked1(true); }); }, { on: !me || place === 'profile' });
  // Their stories: a ring around the picture, tap to watch (like Instagram).
  const [asOf, setStories] = useState<StoryGroup[]>(() => knownStories.get(which + id + (account.token || '')) || []); const [asked1, setAsked1] = useState(false);
  // Asked again each time the profile is back on screen, so the ring goes grey once you've watched.
  useFocusEffect(useCallback(() => { if (account.token && id) storiesOf(which, Number(id), account.token).then((l) => { knownStories.set(which + id + (account.token || ''), l); setStories(l); setAsked1(true); }); }, [which, id, account.token])); // eslint-disable-line react-hooks/exhaustive-deps
  // Yours: as your own list has them, so one going up is here at once, and stays once it's there.
  const tray = useStories(); const goingUp = useStoryPosting() === 'up' && Boolean(data?.mine);
  const own = data?.mine ? tray.find((g) => g.mine && (which === 'artist' ? Number(g.owner.artistId) === Number(id) : !g.owner.artistId)) : undefined;
  const stories = useMemo(() => (own ? [own] : asOf), [own, asOf]); const wasUp = useRef(false);
  useEffect(() => { if (wasUp.current && !goingUp && account.token && id) storiesOf(which, Number(id), account.token).then((l) => { knownStories.set(which + id + (account.token || ''), l); setStories(l); }); wasUp.current = goingUp; }, [goingUp]); // eslint-disable-line react-hooks/exhaustive-deps
  // Yours: drafts on this phone, the first tile of your posts, and waves waiting for their time.
  const [waiting, setWaiting] = useState(() => { const d = draftsNow(); return { drafts: d.length, last: d[0] as Draft | undefined, bytes: 0, scheduled: 0, /** Whose drafts. */ of: whoNow() }; });
  const countDrafts = useCallback(() => { const of = whoNow(); listDrafts().then(async (d) => { if (of !== whoNow()) return; setWaiting((w) => ({ ...w, drafts: d.length, last: d[0], of })); const bytes = await draftsSize(d); if (of === whoNow()) setWaiting((w) => ({ ...w, bytes })); }).catch(() => {}); }, []);
  useFocusEffect(useCallback(() => { if (data?.mine) countDrafts(); }, [data?.mine, countDrafts]));
  useEffect(() => {
    if (!data?.mine) return;
    const off = onWho(countDrafts);
    api<{ waves: unknown[] }>('/api/app/w/scheduled', { token: account.token }).then((r) => setWaiting((w) => ({ ...w, scheduled: r.waves.length }))).catch(() => {});
    return off;
  }, [data?.mine, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const watchStories = () => { if (!stories.length) return; handStories(stories); router.push({ pathname: '/story', params: { key: stories[0].key, from: 'profile' } }); };

  const a = data?.author;
  // One answer everywhere: followed from the feed or a list, it shows here at once.
  const following = Boolean(a && (a.artistId ? account.isFollowing(a.artistId) || (a.following && !account.token) : followsPerson(a.id, a.following)));
  const asked = Boolean(!following && data && a && askedPerson(a.id, data.requested));
  const setFollow = async (on: boolean) => {
    if (!data || !a) return;
    if (!account.token) { router.push('/account'); return; }
    const was = following;
    if (was !== on && !data.private && data.stats.followers >= 0) setData({ ...data, stats: { ...data.stats, followers: Math.max(0, data.stats.followers + (on ? 1 : -1)) } });
    try {
      let sent = false;
      if (a.artistId) { if (account.isFollowing(a.artistId) !== on) sent = await account.toggleFollow(a.artistId); else if (!on) await api(`/api/app/follows/${a.artistId}`, { method: 'DELETE', token: account.token }); if (sent) noteAsked(a.id, true); }
      else sent = await followPerson(a.id, on, account.token);
      if (sent) toast(t('requestSent'));
      if (on) setSuggest(true);
      load();
    } catch { load(); }
  };
  const follow = () => {
    if (asked) { noteAsked(a!.id, false); setFollow(false); return; }
    if (following) { setMenu({ title: t('unfollowName', { name: a?.name || '' }), items: [{ icon: 'person-remove-outline', label: t('unfollowWord'), danger: true, onPress: () => setFollow(false) }] }); return; }
    setFollow(true);
  };
  const link = a?.username ? `https://app.lukahere.com/@${a.username}` : a?.artistId ? `${API_BASE}/a/${a.artistId}` : `${API_BASE}/u/${a?.id}`;
  const [big, setBig] = useState<Big | null>(null);
  // A new background shows at once; what was there comes back if it doesn't go up.
  const fitter = useFitter();
  const backMenu = useBackgroundMenu({ has: Boolean(data?.background), shown: (uri) => setRaw((d) => (d ? { ...d, background: uri } : d)), now: () => data?.background || '', after: () => load() });
  const faceRef = useRef<any>(null);
  const edge = data?.mine ? FACE_EDGE : BIG_EDGE;
  const openFace = () => { faceRef.current?.measureInWindow((x: number, y: number, w: number) => setBig({ kind: 'face', uri: a?.avatar || '', name: a?.name || '', from: { x: x + edge, y: y + edge, size: (w || FACE_BOX) - edge * 2 } })); };
  // From the picture opened big: a new one, there at once.
  const changeBig = () => {
    const said = (e: any) => toast(sayWhy(e, t));
    if (big?.kind === 'back') backMenu.open();
    else changePicture(account, { fit: fitter.fit, gifTooBig: t('gifTooBig'), photosOnly: t('photosOnly') }).then((ok) => { if (ok) load(); }).catch(said);
  };
  const share = () => {
    Share.share({ message: (a?.name || '') + '\n' + link, url: link }).catch(() => {});
  };
  // Someone else's profile, like TikTok's "…": share, block (or unblock) and report.
  const block = (on: boolean) => {
    if (!a?.id || !account.token) { router.push('/account'); return; }
    const go = () => { api(`/api/app/s/messages/${a.id}/block`, { method: on ? 'POST' : 'DELETE', token: account.token }).then(() => { if (on) dropWavesBy(which, Number(id)); forgetFollows(); account.reload().catch(() => {}); return load(); }).catch(() => toast(t('somethingWrong'))); };
    if (!on) { go(); return; }
    setMenu({ title: t('blockConfirmName').replace('{name}', a.name) + '\n' + t('blockHint'), items: [{ icon: 'ban-outline', label: t('blockWord'), danger: true, onPress: go }] });
  };
  const reportUser = () => {
    if (!a?.id || !account.token) { router.push('/account'); return; }
    setMenu({ title: t('reportAccount'), items: reportReasons(t as any, (reason) => { api(`/api/app/s/messages/${a.id}/report`, { method: 'POST', body: { reasons: [reason] }, token: account.token }).then(() => toast(t('reportSent'))).catch(() => {}); }, true) });
  };
  // The bell: on or off at once; what it was comes back if the change didn't go through.
  const ringBell = () => {
    if (!data || !a?.id || !account.token) { router.push('/account'); return; }
    const on = !data.bell; const show = (bell: boolean) => setRaw((d) => { if (!d) return d; const next = { ...d, bell }; keepAnswer(path, account.token, next); return next; });
    show(on); if (on) askAlerts().catch(() => {});
    api(`/api/app/w/bell/${a.id}`, { method: on ? 'PUT' : 'DELETE', token: account.token }).catch((e: any) => { show(!on); toast(sayWhy(e, t)); });
  };
  const [limited, setLimited] = useState(false); const [noStory, setNoStory] = useState(false); const theirId = data?.mine ? 0 : a?.id || 0;
  useEffect(() => { if (!theirId || !account.token) return; const w = setTimeout(() => { api<{ on: boolean; storyHidden?: boolean }>('/api/app/w/restrict/' + theirId, { token: account.token }).then((r) => { setLimited(r.on); setNoStory(Boolean(r.storyHidden)); }).catch(() => {}); }, 900); return () => clearTimeout(w); }, [theirId, account.token]);
  const limit = () => {
    const go = (on: boolean) => { setLimited(on); api('/api/app/w/restrict/' + theirId, { method: on ? 'PUT' : 'DELETE', token: account.token }).then(() => toast(t(on ? 'restrictedNow' : 'restrictOff'))).catch((e: any) => { setLimited(!on); toast(e?.message || t('somethingWrong')); }); };
    if (limited) go(false); else setTimeout(() => setMenu({ title: t('restrictHint', { name: a?.name || '' }), items: [{ icon: 'eye-off-outline', label: t('restrictWord'), onPress: () => go(true) }] }), 320);
  };
  // Your stories don't show to them (the same list as Settings › Story › Hide story from).
  const hideStory = () => { const on = !noStory; const name = a?.username || a?.name || ''; setNoStory(on); api('/api/app/w/stories/hidden/' + theirId, { method: on ? 'POST' : 'DELETE', token: account.token }).then(() => toast(t(on ? 'noLongerSees' : 'unhiddenFrom', { name }), true)).catch((e: any) => { setNoStory(!on); toast(e?.message || t('somethingWrong')); }); };
  // Shown to who the server allows, and done there: the page then reads itself again.
  const power = (act: string, reason?: string) => {
    api<{ powers: Profile['powers'] }>('/api/app/w/power', { method: 'POST', body: { account: theirId, act, reason }, token: account.token })
      .then((r) => { setRaw((d) => (d ? { ...d, powers: r.powers } : d)); toast(t('powerDone')); return load(); })
      .catch((e: any) => { toast(e?.message || t('somethingWrong')); load(); });
  };
  const banThem = () => setMenu({ title: t('banWhy'), items: reportReasons(t as any, (reason) =>
    setMenu({ title: t('banSure', { name: a?.name || '' }), items: [{ icon: 'hand-left-outline', label: t('banWord'), danger: true, onPress: () => power('ban', reason) }] })) });
  const can = theirId && account.token ? data?.powers : null;
  const powerItems: MenuItem[] = !can ? [] : [
    ...(can.verify ? [{ icon: 'checkmark-circle-outline', label: t(can.verify === 'verify' ? 'giveVerify' : 'takeVerify'), onPress: () => power(can.verify!) }] : []),
    ...(can.label ? [{ icon: 'musical-note-outline', label: t(can.label === 'label' ? 'giveArtist' : 'takeArtist'), onPress: () => power(can.label!) }] : []),
    ...(can.ban === 'ban' ? [{ icon: 'hand-left-outline', label: t('banWord'), danger: true, onPress: banThem }] : []),
    ...(can.ban === 'unban' ? [{ icon: 'hand-left-outline', label: t('unbanWord'), onPress: () => setMenu({ title: t('unbanSure', { name: a?.name || '' }), items: [{ icon: 'hand-left-outline', label: t('unbanWord'), onPress: () => power('unban') }] }) }] : []),
  ] as MenuItem[];
  const fullMenu = useFullMenu({ kind: 'person', id: theirId, name: a?.name || '', done: (gone) => { if (gone) { dropWavesBy(which, Number(id)); goBack(); } else load(); } });
  const catalog = useCatalog();
  const songs = Boolean(a?.artistId && a.labels?.length && (data?.mine || catalog.songsOf(a.artistId).length));
  // "…": what you do about them, then their link, then what only some accounts may do. (Share has its own button beside it.)
  const [dots, setDots] = useState(false);
  const dotItems = [
    ...(theirId && account.token && !data?.youBlocked ? [{ icon: 'w-minus-circle', label: t(limited ? 'unrestrictWord' : 'restrictWord'), onPress: limit }] : []),
    { icon: 'ban-outline', label: data?.youBlocked ? t('unblockWord') : t('blockWord'), onPress: () => block(!data?.youBlocked) },
    { icon: 'flag-outline', label: t('reportAccount'), danger: true, onPress: reportUser },
    ...(data?.followsMe ? [{ icon: 'person-remove-outline', label: t('removeFollower'), onPress: () => { api(`/api/app/w/followers/${a!.id}`, { method: 'DELETE', token: account.token }).then(load).catch((e: any) => toast(e?.message || t('somethingWrong'))); } }] : []),
    ...(theirId && account.token && !data?.youBlocked ? [{ icon: noStory ? 'w-eye' : 'eye-off-outline', label: t(noStory ? 'unhideYourStory' : 'hideYourStory'), onPress: hideStory }] : []),
    { icon: 'link-outline', label: t('copyLink'), line: true, onPress: () => { Clipboard.setStringAsync(link).then(() => toast(t('linkCopied'))).catch(() => toast(t('somethingWrong'))); } },
    { icon: 'qr-code-outline', label: t('qrCode'), onPress: () => router.push({ pathname: '/wave-qr' as any, params: { kind: which, id: String(Number(id)), name: a?.name || '', username: a?.username || '', avatar: a?.avatar || '', verified: typeof (a?.verified as unknown) === 'string' ? String(a?.verified) : a?.verified ? '1' : '', owner: a?.owner ? '1' : '' } }) },
    ...(songs ? [{ icon: 'person-circle-outline', label: t('artistPageWord'), onPress: () => router.push({ pathname: '/artist', params: { id: String(a!.artistId) } }) }] : []),
    ...[...powerItems, ...fullMenu.items(theirId ? data?.full : null)].map((x, i) => ({ ...x, line: i === 0 })),
  ] as GlassItem[];
  const theirs = useAffiliates(Number(a?.id) || 0); const four = theirs.length > 0;
  const toMain = (m: Tied) => router.push({ pathname: '/wave-profile', params: m.artistId ? { kind: 'artist', id: String(m.artistId) } : { kind: 'person', id: String(m.id) } });
  const ringed: FaceRing = stories.length ? { fresh: !stories[0].allSeen, close: stories[0].closeFriends } : !asked1 && came?.author.story ? { fresh: came.author.story === 'new', close: false } : null;
  const watch = data?.locked ? null : ringed; const ringKey = which + id + (account.token || ''); const latest = stories[0]?.latest;
  const write = (quiet: boolean) => <MainButton label={t('message')} quiet={quiet} onPress={() => router.push({ pathname: '/chat', params: { id: String(a!.id) } })} style={BUTTON} />;
  const stat = (n: number, label: string, onPress?: () => void) => (
    <Press onPress={onPress} disabled={!onPress} hitSlop={8} words style={{ flexDirection: dir, alignItems: 'baseline', gap: 4 }}>
      {n < 0 ? <T weight="bold" size={14.5}>-</T> : <Count known value={n} format={short} weight="bold" size={14.5} />}
      <T muted size={14.5}>{label}</T>
    </Press>
  );
  const people = (what: string) => router.push({ pathname: '/people-list', params: { id: String(a!.id), kind: what, waves: '1', name: a!.name } });
  const tabs: TabFace[] = [
    // An artist with the label: their trdds.
    ...(songs ? [{ key: 'music', label: t('musicTab'), off: 'w-song', on: 'w-song-on' }] : []),
    ...(data?.mine || songs || data?.waves.length || (data?.next?.waves || 0) > 0 ? [{ key: 'waves', label: t('postsTab'), off: 'w-grid', on: 'w-grid-on' }] : []),
    ...(data?.mine ? [{ key: 'private', label: t('privateWord'), off: 'w-lock', on: 'w-lock-on' }] : []),
    // An artist has them all. Others, only when there's something in them: they reposted, or someone tagged them. (The same arrows as on the wave.)
    ...(songs || data?.reposts?.length ? [{ key: 'reposts', label: t('repostsWord'), image: require('../../assets/repost.png') }] : []),
    ...(songs || data?.tagged ? [{ key: 'tagged', label: t('taggedWord'), off: 'w-person', on: 'w-person-on', boxed: !data.mine }] : []),
    ...(data?.mine ? [{ key: 'saved', label: t('savedWaves'), off: 'w-save', on: 'w-save-on' }] : []),
    ...(data?.showLiked && (data.mine || data.liked?.length) ? [{ key: 'liked', label: t('likesWord'), off: 'w-heart', on: 'w-heart-on' }] : []),
  ];
  order.current = tabs.map((x) => x.key as Tab);
  // (Someone else's: only what has something in it. One alone needs no row.) Before their answer comes, the waves are where it stays.
  const answered = (data?.stats.followers ?? -1) >= 0; const home = (answered && tabs[0]?.key as Tab) || 'waves';
  const lost = Boolean(data) && tab !== home && !tabs.some((x) => x.key === tab) || (answered && tab === 'waves' && home !== 'waves' && !tabs.some((x) => x.key === 'waves'));
  // An artist with no waves yet opens on their trdds.
  const bare = Boolean(songs && answered && !data?.mine && tab === 'waves' && !picked.current && !data?.waves.length && !data?.next?.waves);
  useEffect(() => { if (lost || bare) { setLeaving(null); showTab(home); } }, [lost, bare, home]);
  const rowed = Boolean(data?.mine || (!data?.locked && !data?.blocked && tabs.length > 1)); const tabsTall = rowed ? TABS_TALL : 0;
  const foundIn = (k: Tab) => (k === 'tagged' ? tagged || [] : k === 'liked' ? data?.liked : k === 'private' ? data?.privateWaves : k === 'reposts' ? data?.reposts : k === 'saved' ? data?.saved : data?.waves) || [];
  const allIn = (k: Tab) => {
    const first = foundIn(k); const rest = parts[k]?.waves || []; if (!rest.length) return first;
    const have = new Set(first.map((w) => w.id));
    return [...first, ...rest.filter((w) => !have.has(w.id))];
  };
  const list = useMemo(() => allIn(tab), [tab, tagged, data, parts]); // eslint-disable-line react-hooks/exhaustive-deps
  const going = useMemo(() => (leaving ? allIn(leaving.tab) : []), [leaving, tagged, data, parts]); // eslint-disable-line react-hooks/exhaustive-deps
  // A tap on the @username: about this account (when it was made, and the rest).
  const aboutIt = data?.joinedAt && a?.id ? () => router.push({ pathname: '/account-about' as any, params: { id: String(a.id) } }) : undefined;
  const emptyOf = (tab: Tab) => tab === 'waves' ? (data?.mine ? t('shareYourDay') : t('noWavesTheirs')) : tab === 'private' ? t('noPrivateWaves') : tab === 'tagged' ? t('noTagged') : tab === 'reposts' ? t('noReposts') : tab === 'saved' ? t('noSavedWaves') : t('noLikedWaves');
  // (Not known yet: its place is kept, so the buttons beside it don't move.)
  const bellThere = Boolean(data && !data.mine && account.token && a?.id && !a.gone && !data.blocked && !data.locked && (data.bell !== undefined || (!answered && !data.private)));
  const top = insets.top + 4; const has = Boolean(data?.background && !data.locked);
  const pulled = useSharedValue(0);
  const pull = usePullToRefresh(() => load());
  const overBar = useBehindBar() && Boolean(me);
  const onScroll = useAnimatedScrollHandler({ onScroll: (e) => { pulled.value = e.contentOffset.y; if (overBar) barFollows(e.contentOffset.y, e.contentSize.height - e.layoutMeasurement.height); pull.onScroll(e.contentOffset.y); const at = Date.now(); if (at - askedAt.value > 300 && e.contentOffset.y + e.layoutMeasurement.height * 2 > e.contentSize.height) { askedAt.value = at; runOnJS(nearEnd)(); } }, onEndDrag: (e) => { pull.onEnd(e.contentOffset.y); } }, [overBar]);
  // The background sits behind the page: it scrolls with it and stretches when pulled down, so there is
  // no empty gap and the system's refresh spinner shows on top of it, like every other app.
  const BG = data?.mine ? top + 154 : bannerTall(top);
  // Scrolled past the tabs: they stay at the top with the name, like TikTok. The kept row shows only from the moment the
  // page's own reaches its place, so there's never one over the other.
  const lowY = useSharedValue(0); const tabsIn = useSharedValue(9999); const boxY = useSharedValue(0); const gridY = useSharedValue(-1);
  // The page is as long as what's in it. Only a shorter tab, chosen from further down, keeps the place until you're back at the top.
  const foot = insets.bottom + (overBar ? 120 : 20); const [room, setRoom] = useState(0);
  useAnimatedReaction(() => pulled.value <= 0.5, (up, was) => { if (up && was === false) runOnJS(setRoom)(0); });
  const tabsAt = useDerivedValue(() => lowY.value + tabsIn.value);
  const [stuck, setStuck] = useState(false);
  const draftTile = data?.mine && waiting.drafts && account.listener?.id === waiting.of && waiting.last ? <DraftTile last={waiting.last} n={waiting.drafts} bytes={waiting.bytes} width={(width - 6) / 3} /> : undefined;
  // The wave they came from, further down than the screen: a button that goes to it, until it's in sight.
  const goingAside = useSideways();
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const line = came && tab === 'waves' && whole && !data?.locked && !data?.blocked ? Math.floor((list.findIndex((w) => w.id === came.id) + (draftTile ? 1 : 0)) / 3) : -1; const tall = tileRow(width);
  const [chip, setChip] = useState(false);
  useAnimatedReaction(() => line >= 0 && gridY.value >= 0 && lowY.value + boxY.value + gridY.value + line * tall + tall * 0.6 > pulled.value + height, (on, was) => { if (on !== was) runOnJS(setChip)(on); }, [line, tall, height]);
  const toWatched = () => scroller.current?.scrollTo({ y: Math.max(0, lowY.value + boxY.value + gridY.value + line * tall - (height - tall) / 2), animated: true });
  const barH = top + 46;
  useAnimatedReaction(() => pulled.value > tabsAt.value - barH - 8, (on, was) => { if (on !== was) runOnJS(setStuck)(on); }, [barH]);
  const pinnedBar = useAnimatedStyle(() => ({ opacity: pulled.value >= tabsAt.value - barH - 8 ? 1 : 0 }));
  // Moved up: the buttons and the clock stand on a plain bar, never on the name or the picture; the name comes into it.
  // The name stands between the buttons, whatever each side holds.
  const nameRoom = data?.mine ? { [rtl ? 'paddingLeft' : 'paddingRight']: 160, [rtl ? 'paddingRight' : 'paddingLeft']: me ? 66 : 116 } : { paddingHorizontal: 118 };
  // Someone else's stands beside the way back, with its badge.
  const nameSide = { height: 44, flexDirection: dir, alignItems: 'center' as const, gap: 5, [rtl ? 'paddingRight' : 'paddingLeft']: 58, [rtl ? 'paddingLeft' : 'paddingRight']: data?.blocked || data?.locked ? 112 : 160 } as any;
  const nameUp = data?.mine ? <T weight="bold" size={17} numberOfLines={1}>{a?.name}</T> : <><T weight="bold" size={18} numberOfLines={1} style={{ flexShrink: 1 }}>{a?.name}</T>{a?.verified ? <VerifiedBadge tone={a.verified} size={15} owner={a.owner} /> : null}</>;
  const topBar = useAnimatedStyle(() => ({ opacity: interpolate(pulled.value, [6, 34], [0, 1], Extrapolation.CLAMP) }));
  const topName = useAnimatedStyle(() => ({ opacity: interpolate(pulled.value, [64, 96], [0, 1], Extrapolation.CLAMP), transform: [{ translateY: interpolate(pulled.value, [64, 96], [8, 0], Extrapolation.CLAMP) }] }));
  // A swipe sideways over the waves goes to the next tab.
  const step = (left: boolean) => { const i = tabs.findIndex((x) => x.key === tab); const to = tabs[i + ((left !== rtl) ? 1 : -1)]; if (to) setTab(to.key as Tab); };
  // Only where there is a tab that way: with none, the swipe is the page's own way back, from anywhere on it.
  const spot = tabs.findIndex((x) => x.key === tab); const toNext = spot >= 0 && spot < tabs.length - 1, toLast = spot > 0; const onRight = !side && (rtl ? toNext : toLast), onLeft = rtl ? toLast : toNext;
  const sideways = Gesture.Pan().enabled(rowed && (onLeft || onRight)).activeOffsetX([onLeft ? -30 : -9999, onRight ? 30 : 9999]).failOffsetX([onLeft ? -9999 : -12, onRight ? 9999 : 12]).failOffsetY([-14, 14]).hitSlop({ left: -34 }).onEnd((e) => { if (Math.abs(e.translationX) > 50 || Math.abs(e.velocityX) > 600) runOnJS(step)(e.translationX < 0); });
  const back = useAnimatedStyle(() => { const v = pulled.value - pull.hold.value; return (v < 0 ? { height: BG - v, transform: [{ translateY: 0 }] } : { height: BG, transform: [{ translateY: -v }] }) as any; });
  const tabRow = <TabPills tabs={tabs} at={Math.max(0, tabs.findIndex((x) => x.key === tab))} onPick={(k) => setTab(k as Tab)} width={width} rtl={rtl} />;
  const inTab = (k: Tab, shown: Wave[]) => (
    <>
        {k === 'music' && !data?.locked && !data?.blocked && a?.artistId ? <ArtistMusic id={a.artistId} rows={songRows} /> : null}
        {k === 'waves' && !data?.locked && !data?.blocked && id ? <PlaylistRow kind={which} id={Number(id)} /> : null}
        {k === 'saved' && data?.mine ? (
          <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 12, paddingVertical: 10 }}>
            <Chip on={kept === 'waves'} label={t('postsWordTab')} onPress={() => setKept('waves')} />
            <Chip on={kept === 'folders'} label={t('collectionsWord')} onPress={() => setKept('folders')} />
            <Chip on={kept === 'sounds'} label={t('soundsTab')} onPress={() => setKept('sounds')} />
          </View>
        ) : null}
        {k === 'saved' && kept === 'folders' && data?.mine ? <CollectionGrid width={width} /> : null}
        {k === 'saved' && kept === 'sounds' && data?.mine ? <SavedSounds /> : null}
        {data?.blocked ? (
          data.youBlocked ? <PageNote icon="w-block" title={t('youBlockedName', { name: a?.username ? '@' + a.username : a?.name || '' })} /> : <PageNote icon="w-person" title={t('noPostsWord')} more={t('accountGone')} />
        ) : data?.banned ? <PageNote icon="w-block" title={t('bannedNow')} />
        : data?.locked ? <PageNote lock title={t('privateAccountTitle')} more={t('privateAccountFollow')} />
        : (k === 'saved' && kept !== 'waves') || k === 'music' ? null : shown.length || (k === 'waves' && draftTile) ? (
          <>
            {<View onLayout={(e) => { if (k === tab) gridY.value = e.nativeEvent.layout.y; }}><WaveTiles waves={shown} list="" width={width} first={k === 'waves' ? draftTile : undefined} watched={k === 'waves' ? came?.id : undefined} /></View>}
          </>
        ) : k === 'tagged' && !tagged ? <ActivityIndicator color={colors.muted} style={{ marginTop: 50 }} /> : data && !data.mine ? (answered ? <PageNote icon="w-grid" title={emptyOf(k)} /> : null) : data ? (
          <View style={{ alignItems: 'center', gap: 14, paddingTop: 50 }}>
            <Icon name="images-outline" size={44} color={colors.muted} />
            <T weight="bold" size={17}>{emptyOf(k)}</T>
            {data.mine && k === 'waves' ? (
              <Press onPress={() => startWave(router.push)} style={{ paddingHorizontal: 34, height: 44, borderRadius: 22, backgroundColor: colors.brand, justifyContent: 'center' }}>
                <T weight="bold" style={{ color: colors.brandText }}>{t('upload')}</T>
              </Press>
            ) : null}
          </View>
        ) : null}
    </>
  );
  // Still on its way: the page's own shape, not a wheel in the middle of nothing.
  if (missing === 'gone' || (!data && missing)) return (
    <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Icon name={missing === 'gone' ? 'person-outline' : 'cloud-offline-outline'} size={42} color={colors.muted} />
      {missing === 'gone' ? <T weight="bold" size={17}>{t('accountGone')}</T> : <Press onPress={() => { setMissing(''); load(); }}><T weight="bold" size={16}>{t('tryAgain')}</T></Press>}
      {me ? null : <View style={{ position: 'absolute', top: top + 1, [rtl ? 'right' : 'left']: 6 }}><Tops light over={false} plain={topBar} items={[{ icon: 'w-back', flip: true, onPress: goBack, label: t('back') }]} /></View>}
    </View>
  );
  if (!data) {
    const bar = (w: any, h: number, more = {}) => <View style={{ width: w, height: h, borderRadius: h / 2.4, backgroundColor: colors.raised, ...more }} />;
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: me ? top + 114 : headAt(top, false) }}>
        {me ? <>
          <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 22, gap: 16 }}>
            <View style={{ width: FACE_BOX, height: FACE_BOX, borderRadius: FACE_BOX / 2, backgroundColor: colors.raised }} />
            <View style={{ flex: 1, gap: 9, alignItems: rtl ? 'flex-end' : 'flex-start' }}>{bar('62%', 23)}{bar('38%', 14)}</View>
          </View>
          <View style={{ flexDirection: dir, gap: 22, marginTop: 17, paddingHorizontal: 22 }}>{[0, 1, 2].map((i) => <View key={i}>{bar(78, 15)}</View>)}</View>
        </> : (
          <View style={{ flexDirection: dir, alignItems: 'center', height: BIG_BOX, gap: 10, [rtl ? 'paddingRight' : 'paddingLeft']: 20, [rtl ? 'paddingLeft' : 'paddingRight']: 16 + BIG_EDGE }}>
            <View style={{ flex: 1, gap: 8, alignItems: rtl ? 'flex-end' : 'flex-start' }}>{bar('62%', 28)}{bar('38%', 15)}<View style={{ flexDirection: dir, gap: 26, marginTop: 6 }}>{[0, 1, 2].map((i) => <View key={i}>{bar(48, 32)}</View>)}</View></View>
            <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.raised }} />
          </View>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3, marginTop: 120 }}>{Array.from({ length: 9 }, (_, i) => <View key={i} style={{ width: Math.floor((width - 6) / 3), height: tileRow(width) - 3, backgroundColor: colors.raised, opacity: 0.6 }} />)}</View>
        {me ? null : <View style={{ position: 'absolute', top: top + 1, [rtl ? 'right' : 'left']: 6 }}><Tops light over={false} plain={topBar} items={[{ icon: 'w-back', flip: true, onPress: goBack, label: t('back') }]} /></View>}
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {data?.background && !data.locked ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' }, back]}>
          <Image source={{ uri: data.background }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          {data.mine ? <>
            <LinearGradient colors={['rgba(0,0,0,0)', colors.bg]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 66 }} />
            <LinearGradient colors={[colors.dark ? 'rgba(0,0,0,0.42)' : 'rgba(255,255,255,0.3)', 'rgba(0,0,0,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 120 }} />
          </> : <BannerFade />}
        </Animated.View>
      ) : null}
      <Animated.ScrollView ref={scroller} scrollEnabled={!(side && goingAside)} showsVerticalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16} refreshControl={Platform.OS === 'android' ? <RefreshControl refreshing={busy} onRefresh={() => { setBusy(true); load().finally(() => setBusy(false)); }} /> : undefined} contentContainerStyle={{ paddingBottom: foot }}>
        <Animated.View style={pull.spacer} />
        {/* (Measured by their heights: a browser says nothing when something only moves.) */}
        <View onLayout={(e) => { lowY.value = e.nativeEvent.layout.height; }}>
        {/* Background picture, fading into the page; pulling down stretches it (no empty gap above). */}
        <Pressable onPress={() => { if (data?.background) setBig({ kind: 'back', uri: data.background, name: a?.name || '' }); else if (data?.mine) backMenu.open(); }} accessibilityLabel={data?.background ? t('backgroundWord') : undefined} style={{ height: data?.mine ? top + (has ? 114 : 76) : headAt(top, has) }} />
        {data?.mine ? <>
        <View style={{ flexDirection: dir, paddingHorizontal: 22, gap: 16, alignItems: 'center' }}>
          <View ref={faceRef} collapsable={false}>
            {/* (One button either way, so the picture isn't put up again when a story turns out to be there.) */}
            <Press onPress={watch ? watchStories : openFace} onLongPress={watch ? openFace : undefined} disabled={!watch && data?.author.gone} scaleTo={0.96} accessibilityLabel={t(watch ? 'yourStory' : 'profilePhoto')}><ProfilePicture uri={a?.avatar || undefined} name={a?.name || ''} ring={watch} spinning={goingUp} who={a?.id} turn={ringTurn(ringKey, latest)} onDrawn={() => ringDrawn(ringKey, latest)} /></Press>
            {a?.id && !a.gone && !data?.blocked && !data?.locked && account.token ? <View pointerEvents="box-none" style={{ position: 'absolute', bottom: FACE_BOX - 7, [rtl ? 'right' : 'left']: -2, width: 180, alignItems: rtl ? 'flex-end' : 'flex-start' }}><ProfileNote account={a.id} name={a.name} mine={Boolean(data?.mine)} wide tail={rtl ? 'right' : 'left'} /></View> : null}
            {data?.mine ? (
              <Press onPress={() => router.push('/story-create')} hitSlop={6} accessibilityLabel={t('addStory')} style={{ position: 'absolute', right: -1, bottom: 0 }}>
                <OnEdge size={29} rim={3} color={colors.solid}><Icon name="w-plus-b" size={15} color={colors.solidText} /></OnEdge>
              </Press>
            ) : null}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Press onPress={() => setSwitcher(true)} disabled={!data?.mine} scaleTo={1} accessibilityLabel={data?.mine ? t('switchAccount') : a?.name || ''} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', maxWidth: '100%', flexDirection: dir, alignItems: 'center', gap: 6 }}>
              {data?.private ? <LockIcon size={18} /> : null}
              <T weight="bold" size={23} numberOfLines={2} style={{ flexShrink: 1, lineHeight: 29, textAlign: rtl ? 'right' : 'left' }}>{a?.name || ''}</T>
              {a?.verified ? <Press onPress={() => mark.open(a.id)} hitSlop={10} scaleTo={0.9}><VerifiedBadge tone={a.verified} size={18} owner={a.owner} /></Press> : null}
              {data?.mine ? <View><Icon name="caret-down" size={13} />{others ? <View style={{ position: 'absolute', top: -5, right: -5, width: 8, height: 8, borderRadius: 4, backgroundColor: UNREAD_ELSEWHERE }} /> : null}</View> : null}
            </Press>
            <View style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', maxWidth: '100%' }}><HandleTap onPress={aboutIt}><HandleLine username={a?.username} labels={a?.labels} of={a} onMain={toMain} size={14} /></HandleTap></View>
          </View>
        </View>
        <View style={{ flexDirection: dir, flexWrap: 'wrap', columnGap: four ? 16 : 22, rowGap: 6, paddingHorizontal: 22, marginTop: 17 }}>
          {stat(data?.stats.following || 0, t('followingTab'), a && a.id ? () => router.push({ pathname: '/people-list', params: { id: String(a.id), kind: 'following', waves: '1', name: a.name } }) : undefined)}
          {stat(data?.stats.followers || 0, t('followers'), a && a.id ? () => router.push({ pathname: '/people-list', params: { id: String(a.id), kind: 'followers', waves: '1', name: a.name } }) : undefined)}
          {four && !data?.blocked ? stat(theirs.length, t(theirs.length === 1 ? 'affiliateOne' : 'affiliatesWord'), () => router.push({ pathname: '/affiliates' as any, params: { id: String(a!.id) } })) : null}
          {stat(data?.stats.posts ?? ((data?.stats.followers ?? 0) < 0 ? -1 : data?.waves.length ?? 0), t('postsTab'), () => setTab('waves'))}
        </View>
        </> : data && a ? (
          <PersonHead of={a} onHandle={aboutIt} numbers={data.stats} tied={theirs.length} shut={data.blocked} locked={data.private} ring={watch} turn={ringTurn(ringKey, latest)} onDrawn={() => ringDrawn(ringKey, latest)} faceRef={faceRef} onMain={toMain} onMark={a.id ? () => mark.open(a.id) : undefined}
            onFace={a.gone ? undefined : watch ? watchStories : openFace} onHold={a.gone ? undefined : openFace} faceLabel={t(watch ? 'storyWord' : 'profilePhoto')}
            note={a.id && !a.gone && !data.blocked && !data.locked && account.token ? <ProfileNote account={a.id} name={a.name} mine={false} over tail={rtl ? 'right' : 'left'} /> : null}
            onFollowing={a.id ? () => people('following') : undefined} onFollowers={a.id ? () => people('followers') : undefined} onTied={() => router.push({ pathname: '/affiliates' as any, params: { id: String(a.id) } })} />
        ) : null}

        </View>
        <View style={{ opacity: whole ? 1 : 0 }} pointerEvents={whole ? 'auto' : 'none'}>
        <View onLayout={(e) => { tabsIn.value = e.nativeEvent.layout.height; boxY.value = e.nativeEvent.layout.height + tabsTall; }} style={{ paddingBottom: data?.mine ? 17 : rowed ? 9 : 14 }}>
        {a?.bio && !data?.locked ? <T size={15} style={{ paddingHorizontal: data?.mine ? 22 : 20, marginTop: data?.mine ? 11 : 14, lineHeight: 21, writingDirection: 'auto' as any }}>{a.bio}</T> : null}
        {!data?.locked && data?.links?.length ? (
          <View style={{ flexDirection: dir, flexWrap: 'wrap', columnGap: 16, rowGap: 8, paddingHorizontal: data?.mine ? 22 : 20, marginTop: data?.mine ? 13 : a?.bio ? 7 : 14 }}>
            {data.links.map((l) => (
              <Press key={l} onPress={() => Linking.openURL(l).catch(() => {})} hitSlop={5} words style={{ maxWidth: '100%', flexDirection: dir, alignItems: 'center', gap: 5 }}>
                <Icon name="w-link" size={16} /><T weight="semi" size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{l.replace(/^https?:\/\//, '')}</T>
              </Press>
            ))}
          </View>
        ) : null}
        {/* Someone else: what to do comes after what they say about themselves. Following stands first; once they're followed, writing to them is the big one. */}
        {data && !data.mine && !data.banned && (!data.blocked || data.youBlocked) ? (
          <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 16, marginTop: 18 }}>
            {data.blocked ? <View style={{ flex: 1 }}><MainButton label={t('unblockWord')} onPress={() => block(false)} style={BUTTON} /></View> : (
              <>
                {following && a?.id ? <MainButton label={t(data.followsMe ? 'friends' : 'followingBtn')} quiet end="w-down" onPress={follow} style={{ ...BUTTON, gap: 5, paddingHorizontal: 17 }} /> : <View style={{ flex: 1 }}><MainButton label={asked ? t('requestedWord') : following ? t(data.followsMe ? 'friends' : 'followingBtn') : t(data.followsMe ? 'followBack' : 'followBtn')} quiet={asked || following} end={following ? 'w-down' : undefined} onPress={follow} style={BUTTON} /></View>}
                {a?.id ? <View style={{ flex: 1 }}>{write(!following)}</View> : null}
                <Press haptic onPress={() => (account.token ? setSuggest(!suggest) : router.push('/account'))} scaleTo={0.9} accessibilityLabel={t('suggestedForYou')} accessibilityState={{ expanded: suggest }} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: suggest ? colors.solid : colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-add-person-on" size={23} color={suggest ? colors.solidText : colors.text} /></Press>
              </>
            )}
          </View>
        ) : null}
        {suggest && data && !data.mine && !data.blocked ? <SuggestedCards /> : null}
        {data?.mine ? (
          <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8, paddingHorizontal: 22, marginTop: 14 }}>
            {!a?.bio ? <Small icon="w-plus" label={t('addBio')} onPress={() => router.push({ pathname: '/wave-edit-profile', params: { what: 'bio' } })} /> : null}
            {waiting.scheduled ? <Small icon="w-clock" label={t('scheduledWaves')} n={waiting.scheduled} onPress={() => router.push('/wave-scheduled')} /> : null}
          </View>
        ) : null}
        {/* Highlights: stories kept on the profile. */}
        {id && !data?.blocked && !data?.locked ? <StoryHighlights kind={which} id={Number(id)} mine={Boolean(data?.mine)} above={data?.mine ? 17 : 16} /> : null}
        </View>
        <View>{rowed ? tabRow : null}</View>
        <GestureDetector gesture={sideways} touchAction="pan-y">
        <View collapsable={false} style={{ overflow: 'hidden', minHeight: room }}>
          {leaving && leaving.tab !== tab ? <Animated.View key={leaving.tab} pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, width }, goes]}>{inTab(leaving.tab, going)}</Animated.View> : null}
          <Animated.View key={tab} style={comes}>{inTab(tab, list)}</Animated.View>
        </View>
        </GestureDetector>
        </View>
      </Animated.ScrollView>
      {chip ? (
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={{ position: 'absolute', bottom: insets.bottom + 26, [rtl ? 'left' : 'right']: 12 }}>
          <Press onPress={toWatched} scaleTo={0.94} accessibilityLabel={t('justWatched')} style={{ flexDirection: dir, alignItems: 'center', gap: 5, height: 38, paddingHorizontal: 13, borderRadius: 19, backgroundColor: colors.raised, boxShadow: '0px 2px 10px rgba(0,0,0,0.28)' } as any}>
            <T weight="bold" size={13.5}>{t('justWatched')}</T>
            <View><Icon name="chevron-down" size={13} /><View style={{ marginTop: -7 }}><Icon name="chevron-down" size={13} /></View></View>
          </Press>
        </Animated.View>
      ) : null}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: barH + 2, paddingTop: top, backgroundColor: colors.bg }, topBar]}>
        <Animated.View style={[data?.mine ? { height: 44, alignItems: 'center', justifyContent: 'center', ...nameRoom } : nameSide, topName]}>{nameUp}</Animated.View>
      </Animated.View>
      <Animated.View pointerEvents={stuck && rowed ? 'auto' : 'none'} style={[{ position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.bg, paddingTop: top, display: rowed ? 'flex' : 'none' }, pinnedBar]}>
        <View style={data?.mine ? { height: 46, alignItems: 'center', justifyContent: 'center', paddingBottom: 2, marginBottom: 8, ...nameRoom } : { ...nameSide, height: 46, paddingBottom: 2, marginBottom: 8 }}>{nameUp}</View>
        {tabRow}
      </Animated.View>
      {data?.mine ? <SwitchAccount open={switcher} onClose={() => setSwitcher(false)} /> : null}
      <BigPicture open={big} mine={Boolean(data?.mine)} link={link} onClose={() => setBig(null)} onChange={changeBig} />
      {backMenu.sheet}{fitter.page}
      {mark.sheet}
      <MenuSheet open={Boolean(menu)} onClose={() => setMenu(null)} title={menu?.title} items={menu?.items || []} />
      {fullMenu.sheet}
      <PullSpinner y={pulled} hold={pull.hold} busy={pull.busy} refreshing={pull.refreshing} top={top + 42} light={Boolean(data?.background)} />
      {/* Top buttons over the background. */}
      <GlassMenu open={dots} onClose={() => setDots(false)} top={top + 42} from={{ x: rtl ? 16 : width - 62, width: 46 }} wide={236} page scheme={colors.dark ? 'dark' : 'light'} items={dotItems} />
      {data?.mine ? <WaveMenu open={tools} onClose={() => setTools(false)} songs={songs} /> : null}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: top + 1, [rtl ? 'right' : 'left']: data?.mine || has ? 16 : 6, [rtl ? 'left' : 'right']: data?.mine ? 16 : has ? 18 : 7, flexDirection: dir, alignItems: 'center', gap: 8 }}>
        {me ? null : <Tops over={has} plain={topBar} light={!data?.mine} items={[{ icon: 'w-back', flip: true, onPress: goBack, label: t('back') }]} />}
        {data?.mine ? <Tops over={has} plain={topBar} items={[{ icon: 'w-add-person-on', onPress: () => router.push('/find-people' as any), label: t('findPeople') }]} /> : null}
        <View pointerEvents="none" style={{ flex: 1 }} />
        <Tops over={has} plain={topBar} light={!data?.mine} items={data?.mine ? [
          { icon: 'w-pen-on', onPress: () => router.push('/wave-edit-profile'), label: t('editProfile') }, { icon: 'w-steps-on', onPress: () => router.push('/wave-viewers' as any), label: t('profileViewersWord') },
          { icon: 'w-menu', onPress: () => setTools(true), label: t('moreOptions') },
        ] : [...(bellThere ? [{ icon: data?.bell ? 'w-bell-on' : 'w-bell', onPress: ringBell, label: t('waveBell'), on: Boolean(data?.bell) }] : []), { icon: 'w-share', flip: true, onPress: share, label: t('share') }, ...(a?.id ? [{ icon: 'w-more', onPress: () => setDots(true), label: t('moreOptions') }] : [])]} />
      </View>
    </View>
  );
}

/** The top of the page while the wave is only beginning to move: the same name, picture, numbers and places as the page itself. */
export function ProfileFace({ wave }: { wave: Wave }) {
  const { colors, rtl } = useSettings(); const { token } = useAccount(); const insets = useSafeAreaInsets(); const a = orGone(wave.author); const top = insets.top + 4;
  const kind = a.artistId ? 'artist' : 'person'; const id = Number(a.artistId || a.id); const known = peek<Profile>(pathOf(kind, String(id)), token);
  const story = knownStories.get(kind + id + (token || '')); const tied = useAffiliates(Number(a.id) || 0);
  const behind = known ? (known.locked ? '' : known.background || '') : a.behind || ''; const nothing = { following: -1, followers: -1, likes: -1 };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {behind ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: bannerTall(top), overflow: 'hidden' }}><Image source={{ uri: behind }} style={{ width: '100%', height: '100%' }} contentFit="cover" /><BannerFade /></View> : null}
      <View style={{ height: headAt(top, Boolean(behind)) }} />
      <PersonHead of={known?.author && !known.author.gone ? known.author : a} numbers={known?.stats || nothing} tied={tied.length} shut={known?.blocked} locked={known?.private} ring={story?.length ? { fresh: !story[0].allSeen, close: story[0].closeFriends } : wave.author.story ? { fresh: wave.author.story === 'new' } : null} />
      <View style={{ position: 'absolute', top: top + 1, [rtl ? 'right' : 'left']: behind ? 16 : 6 }}><Tops over={Boolean(behind)} light plain={{ opacity: 0 }} items={[{ icon: 'w-back', flip: true, onPress: () => {}, label: '' }]} /></View>
    </View>
  );
}

/** The buttons at the top of the page: one is a circle, several share a capsule. Over a background picture they stand on a veil.
 *  On someone else's page (`light`) there's nothing round them, and the veil goes as the page's own bar comes. */
function Tops({ items, over, plain, light }: { light?: boolean; /** How far the page's own bar has come up behind them. */ plain: any; items: { icon: any; onPress: () => void; label: string; flip?: boolean; on?: boolean }[]; over: boolean }) {
  const { colors, rtl } = useSettings(); const many = items.length > 1; const size = light ? 26 : 22; const cell = !light ? 42 : over ? (many ? 47 : 42) : 48;
  return (
    <View style={{ height: 42, borderRadius: 21, backgroundColor: light ? undefined : over ? colors.veil : colors.raised, flexDirection: rtl ? 'row-reverse' : 'row', paddingHorizontal: many && (!light || over) ? 5 : 0 }}>
      {light && over ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 21, overflow: 'hidden' }]}><View style={{ flex: 1, backgroundColor: colors.veil }} /><Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.page }, plain]} /></Animated.View> : null}
      {over && !light ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 21, backgroundColor: colors.raised }, plain]} /> : null}
      {items.map((x) => <Press key={x.icon} haptic={x.on !== undefined} onPress={x.onPress} hitSlop={{ top: 6, bottom: 6 }} scaleTo={0.86} accessibilityLabel={x.label} accessibilityState={x.on === undefined ? undefined : { selected: x.on }} style={{ width: cell, height: 42, alignItems: 'center', justifyContent: 'center' }}><Icon name={x.icon} size={size} flip={x.flip} /></Press>)}
    </View>
  );
}
/** Your drafts, in front of your posts: the last one's cover, how many, and the room they take. */
function DraftTile({ last, n, bytes, width }: { last: Draft; n: number; bytes: number; width: number }) {
  const { t, colors, rtl } = useSettings(); const said = { color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 };
  return (
    <Press onPress={() => router.push('/wave-drafts' as any)} scaleTo={0.97} accessibilityLabel={t('draftsCount', { n })} style={{ width, height: width * SHAPE, backgroundColor: colors.raised, overflow: 'hidden' }}>
      <DraftCover draft={last} />
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.45)']} locations={[0, 0.3, 0.65, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <T weight="bold" size={14} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ position: 'absolute', left: 8, right: 8, top: 7, textAlign: rtl ? 'right' : 'left', ...said }}>{t('draftsCount', { n })}</T>
      {bytes ? <View pointerEvents="none" style={{ position: 'absolute', left: 8, right: 8, bottom: 7, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 4 }}><Icon name="w-archive" size={14} color="#fff" /><T weight="semi" size={13} maxFontSizeMultiplier={1.2} style={said}>{t('megas', { n: bytes < 1e5 ? '0.1' : (bytes / 1e6).toFixed(1) })}</T></View> : null}
    </Press>
  );
}
/** A short button with a number beside its word: Add bio, Scheduled. */
function Small({ icon, label, n, onPress }: { icon: any; label: string; n?: number; onPress: () => void }) {
  const { colors, rtl } = useSettings();
  return <Press onPress={onPress} scaleTo={0.95} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 6, height: 32, borderRadius: 16, paddingHorizontal: 12, backgroundColor: colors.raised }}><Icon name={icon} size={16} /><T weight="semi" size={13.5} maxFontSizeMultiplier={1.2}>{label}</T>{n ? <T muted size={13.5} maxFontSizeMultiplier={1.2}>{n}</T> : null}</Press>;
}

function Chip({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  const { colors } = useSettings();
  return (
    <Press onPress={onPress} scaleTo={0.95} style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: on ? colors.solid : colors.raised, justifyContent: 'center' }}>
      <T weight="bold" size={13} style={{ color: on ? colors.solidText : colors.text }}>{label}</T>
    </Press>
  );
}
