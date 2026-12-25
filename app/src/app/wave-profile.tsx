// A Waves profile, like TikTok's: a background picture on top, the name big with @username under it,
// Following / Followers / Likes in a row, the picture on the right (with + on your own), Add bio /
// Follow and Message, the bio and links, then tabs: Waves, Private (yours), Reposts, Saved (yours)
// and Liked (yours, or theirs when they show it).
import * as Clipboard from 'expo-clipboard';
import { GlassMenu, type GlassItem } from '../components/GlassMenu';
import { useCatalog } from '../lib/catalog';
import { WaveMenu } from '../components/WaveMenu';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useEffect, useRef, useMemo, useState, useCallback } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, RefreshControl, ScrollView, Share, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, interpolate, runOnJS, useAnimatedRef, useAnimatedReaction, useDerivedValue, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, Extrapolation } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, HandleLine, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { tileRow, WaveTiles } from '../components/WaveGrid';
import { useAccount } from '../lib/account';
import { askedPerson, followPerson, followsPerson, forgetFollows, onFollowMoved, noteAsked, usePeopleFollows } from '../lib/people';
import { CollectionGrid } from '../components/Collections';
import { ArtistMusic } from '../components/ArtistMusic';
import { PlaylistRow } from '../components/WavePlaylists';
import { Count } from '../components/Count';
import { LockIcon } from '../components/LockIcon';
import { TabIcon, TabLine } from '../components/Moving';
import { SuggestedPeople } from '../components/SuggestedPeople';
import { useFullMenu, type Full } from '../components/FullMenu';
import { MenuSheet, reportReasons, toast, type MenuItem } from '../components/WaveSheets';
import { useAffiliates, type Tied } from '../lib/affiliates';
import { API_BASE, ApiError, api, keepAnswer, making, peek } from '../lib/api';
import { SwitchAccount } from '../components/SwitchAccount';
import { BigPicture, type Big } from '../components/BigPicture';
import { changePicture } from '../lib/profilePhotos';
import { useFitter } from '../components/PhotoCropper';
import { useBackgroundMenu } from '../components/BackgroundMenu';
import { useFresh } from '../lib/fresh';
import { useWavesPlace } from '../lib/wavesNav';
import { orGone } from '../lib/gone';
import { dropWavesBy, waveById, wavesBy } from '../lib/wavesDb';
import { appear } from '../lib/motion';
import { sayWhy } from '../lib/sayWhy';
import { useSettings, Wearing } from '../lib/settings';
import { monthYear } from '../lib/saudiDate';
import { paletteOf, wornAs, type MyTheme } from '../lib/themes';
import { Ground } from '../components/Backdrop';
import { short, type Wave, type WaveAuthor } from '../lib/waves';
import { FACE_BOX, FACE_EDGE, ProfilePicture, type FaceRing } from '../components/StoryTray';
import { ProfileNote } from '../components/Notes';
import { ringDrawn, ringTurn } from '../lib/ring';
import { useSideways } from '../lib/seeking';
import { handStories, storiesOf, type StoryGroup } from '../lib/stories';
import { listDrafts } from '../lib/waveDraft';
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
  /** What you may do to this account, each naming what a tap does; the server says, and checks again. */
  powers?: { ban?: 'ban' | 'unban'; verify?: 'verify' | 'unverify'; label?: 'label' | 'unlabel' } | null; banned?: boolean; full?: Full | null;
};
/** Never opened before: their name, face and the waves the phone has, until the server's answer comes
 *  (numbers show as a dash meanwhile). */
function sketch(kind: 'artist' | 'person', id: number, token: string | null): Profile | null {
  const waves = wavesBy(token, kind, id);
  if (!waves.length) return null;
  return { author: waves[0].author, mine: waves[0].mine, stats: { following: -1, followers: -1, likes: -1 }, waves: waves.filter((w) => !w.visibility || w.visibility === 'everyone'), liked: [] };
}
const gone = (p?: Profile | null) => (p?.author?.gone ? { ...p, author: orGone(p.author) } : p || null);
type Tab = 'music' | 'waves' | 'private' | 'reposts' | 'tagged' | 'saved' | 'liked';

/** Opened beside a wave, by drawing it to the left. */ type Side = { wave: Wave; back: () => void };
type Way = { side?: Side; me?: { kind: string; id: string }; who?: { kind: string; id: string } };
/** A friend's profile wears their theme, when they let friends see it. */
/** The stories each profile had when it was last open: its ring is there from the first moment the next time. */
const knownStories = new Map<string, StoryGroup[]>();

export default function WaveProfile(way: Way) {
  const { colors } = useSettings(); const { token } = useAccount();
  const params = useLocalSearchParams<{ kind?: string; id: string }>(); const { kind, id } = way.me || way.who || params;
  const [theirs, setTheirs] = useState(() => wornAs(peek<Profile>(pathOf(kind, id), token)?.theme));
  const own = way.me ? null : paletteOf(theirs);
  // (The page stays the same one when their theme comes on.)
  return <Wearing colors={own || colors}><Ground own={!own}><Page {...way} onTheme={setTheirs} /></Ground></Wearing>;
}
const pathOf = (kind: string | undefined, id: string) => `/api/app/w/profile/${kind === 'artist' ? 'artist' : 'person'}/${Number(id)}`;

function Page({ me, who, side, onTheme }: { side?: Side; onTheme: (worn: string) => void; /** This one, whatever the address says (opened by @name). */ who?: { kind: string; id: string }; /** Your own, standing behind Waves' bar: no way back, room for the bar. */ me?: { kind: string; id: string } }) {
  const params = useLocalSearchParams<{ kind?: string; id: string; tab?: string; /** The wave they came from. */ from?: string }>();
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
  const goBack = () => (side ? side.back() : router.canGoBack() ? router.back() : router.replace('/'));
  const [data, setRaw] = useState<Profile | null>(() => gone(peek<Profile>(path, account.token)) || sketch(which, Number(id), account.token) || (came ? { author: came.author, mine: came.mine, stats: { following: -1, followers: -1, likes: -1 }, waves: [], liked: [] } as Profile : null));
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
  const [tab, setTab] = useState<Tab>(!me && !who && params.tab === 'saved' ? 'saved' : 'waves');
  const [busy, setBusy] = useState(false);
  const [folders, setFolders] = useState(false);
  const [menu, setMenu] = useState<{ title?: string; items: MenuItem[] } | null>(null);
  const [suggest, setSuggest] = useState(false);
  usePeopleFollows();
  // Waves they're tagged in, asked for when that tab opens.
  const [tagged, setTagged] = useState<Wave[] | null>(null);
  const tagId = Number(data?.author.id) || 0;
  useEffect(() => { if (tab === 'tagged' && tagId) api<{ waves: Wave[] }>(`/api/app/w/tagged/${tagId}`, { token: account.token }).then((r) => setTagged(r.waves)).catch(() => setTagged((l) => l || [])); }, [tab, tagId, account.token]);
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
  const [stories, setStories] = useState<StoryGroup[]>(() => knownStories.get(which + id + (account.token || '')) || []); const [asked1, setAsked1] = useState(false);
  // Asked again each time the profile is back on screen, so the ring goes grey once you've watched.
  useFocusEffect(useCallback(() => { if (account.token && id) storiesOf(which, Number(id), account.token).then((l) => { knownStories.set(which + id + (account.token || ''), l); setStories(l); setAsked1(true); }); }, [which, id, account.token])); // eslint-disable-line react-hooks/exhaustive-deps
  // Yours: drafts on this phone and waves waiting for their time, like TikTok's Drafts tile.
  const [waiting, setWaiting] = useState({ drafts: 0, scheduled: 0 });
  useEffect(() => {
    if (!data?.mine) return;
    listDrafts().then((d) => setWaiting((w) => ({ ...w, drafts: d.length }))).catch(() => {});
    api<{ waves: unknown[] }>('/api/app/w/scheduled', { token: account.token }).then((r) => setWaiting((w) => ({ ...w, scheduled: r.waves.length }))).catch(() => {});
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
  const openFace = () => { faceRef.current?.measureInWindow((x: number, y: number, w: number) => setBig({ kind: 'face', uri: a?.avatar || '', name: a?.name || '', from: { x: x + FACE_EDGE, y: y + FACE_EDGE, size: (w || FACE_BOX) - FACE_EDGE * 2 } })); };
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
    setMenu({ title: t('reportAccount'), items: reportReasons(t as any, (reason) => { api(`/api/app/s/messages/${a.id}/report`, { method: 'POST', body: { reasons: [reason] }, token: account.token }).then(() => toast(t('reportSent'))).catch(() => {}); }) });
  };
  const [limited, setLimited] = useState(false); const theirId = data?.mine ? 0 : a?.id || 0;
  useEffect(() => { if (!theirId || !account.token) return; const w = setTimeout(() => { api<{ on: boolean }>('/api/app/w/restrict/' + theirId, { token: account.token }).then((r) => setLimited(r.on)).catch(() => {}); }, 900); return () => clearTimeout(w); }, [theirId, account.token]);
  const limit = () => {
    const go = (on: boolean) => { setLimited(on); api('/api/app/w/restrict/' + theirId, { method: on ? 'PUT' : 'DELETE', token: account.token }).then(() => toast(t(on ? 'restrictedNow' : 'restrictOff'))).catch((e: any) => { setLimited(!on); toast(e?.message || t('somethingWrong')); }); };
    if (limited) go(false); else setTimeout(() => setMenu({ title: t('restrictHint', { name: a?.name || '' }), items: [{ icon: 'eye-off-outline', label: t('restrictWord'), onPress: () => go(true) }] }), 320);
  };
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
  // "…": what you do about them, then their link, then what only some accounts may do. (Share has its own button beside it.)
  const [dots, setDots] = useState(false);
  const dotItems = [
    ...(theirId && account.token && !data?.youBlocked ? [{ icon: 'eye-off-outline', label: t(limited ? 'unrestrictWord' : 'restrictWord'), onPress: limit }] : []),
    { icon: 'ban-outline', label: data?.youBlocked ? t('unblockWord') : t('blockWord'), onPress: () => block(!data?.youBlocked) },
    { icon: 'flag-outline', label: t('reportAccount'), danger: true, onPress: reportUser },
    ...(data?.followsMe ? [{ icon: 'person-remove-outline', label: t('removeFollower'), onPress: () => { api(`/api/app/w/followers/${a!.id}`, { method: 'DELETE', token: account.token }).then(load).catch((e: any) => toast(e?.message || t('somethingWrong'))); } }] : []),
    { icon: 'link-outline', label: t('copyLink'), line: true, onPress: () => { Clipboard.setStringAsync(link).then(() => toast(t('linkCopied'))).catch(() => toast(t('somethingWrong'))); } },
    { icon: 'qr-code-outline', label: t('qrCode'), onPress: () => router.push({ pathname: '/wave-qr' as any, params: { kind: which, id: String(Number(id)), name: a?.name || '', username: a?.username || '', avatar: a?.avatar || '', verified: typeof (a?.verified as unknown) === 'string' ? String(a?.verified) : a?.verified ? '1' : '', owner: a?.owner ? '1' : '' } }) },
    ...[...powerItems, ...fullMenu.items(theirId ? data?.full : null)].map((x, i) => ({ ...x, line: i === 0 })),
  ] as GlassItem[];
  const theirs = useAffiliates(Number(a?.id) || 0); const four = theirs.length > 0;
  const toMain = (m: Tied) => router.push({ pathname: '/wave-profile', params: m.artistId ? { kind: 'artist', id: String(m.artistId) } : { kind: 'person', id: String(m.id) } });
  const ringed: FaceRing = stories.length ? { fresh: !stories[0].allSeen, close: stories[0].closeFriends } : !asked1 && came?.author.story ? { fresh: came.author.story === 'new', close: false } : null;
  const watch = data?.locked ? null : ringed; const ringKey = which + id + (account.token || ''); const latest = stories[0]?.latest;
  const stat = (n: number, label: string, onPress?: () => void) => (
    <Press onPress={onPress} disabled={!onPress} style={{ gap: 2 }}>
      {n < 0 ? <T weight="bold" size={19}>-</T> : !data?.mine ? <T weight="bold" size={19}>{short(n)}</T> : <Count value={n} format={short} weight="bold" size={19} />}
      <T muted size={four ? 12.5 : 14}>{label}</T>
    </Press>
  );
  const catalog = useCatalog();
  const songs = Boolean(a?.artistId && a.labels?.length && (data?.mine || catalog.songsOf(a.artistId).length));
  const tabs: [Tab, any][] = [
    // An artist with the label: their trdds, like TikTok's ♫.
    ...(songs ? [['music', 'musical-notes'] as [Tab, any]] : []),
    ['waves', 'grid-outline'],
    ...(data?.mine ? [['private', 'lock-closed-outline'] as [Tab, any]] : []),
    // Only when there's something in them: they reposted, or someone tagged them.
    ...(data?.reposts?.length ? [['reposts', 'repeat-outline'] as [Tab, any]] : []),
    ...(data?.tagged ? [['tagged', 'person-outline'] as [Tab, any]] : []),
    ...(data?.mine ? [['saved', 'bookmark-outline'] as [Tab, any]] : []),
    ...(data?.showLiked ? [['liked', 'heart-outline'] as [Tab, any]] : []),
  ];
  const lost = Boolean(data) && !tabs.some(([k]) => k === tab);
  useEffect(() => { if (lost) setTab('waves'); }, [lost]);
  const found = useMemo(() => (tab === 'tagged' ? tagged || [] : tab === 'liked' ? data?.liked : tab === 'private' ? data?.privateWaves : tab === 'reposts' ? data?.reposts : tab === 'saved' ? data?.saved : data?.waves) || [], [tab, tagged, data]);
  const list = useMemo(() => {
    const rest = parts[tab]?.waves || []; if (!rest.length) return found;
    const have = new Set(found.map((w) => w.id));
    return [...found, ...rest.filter((w) => !have.has(w.id))];
  }, [found, parts, tab]);
  const empty = tab === 'waves' ? (data?.mine ? t('shareYourDay') : t('noWavesTheirs')) : tab === 'private' ? t('noPrivateWaves') : tab === 'tagged' ? t('noTagged') : tab === 'reposts' ? t('noReposts') : tab === 'saved' ? t('noSavedWaves') : t('noLikedWaves');
  const top = insets.top + 6;
  const pulled = useSharedValue(0);
  const pull = usePullToRefresh(() => load());
  const onScroll = useAnimatedScrollHandler({ onScroll: (e) => { pulled.value = e.contentOffset.y; pull.onScroll(e.contentOffset.y); const at = Date.now(); if (at - askedAt.value > 300 && e.contentOffset.y + e.layoutMeasurement.height * 2 > e.contentSize.height) { askedAt.value = at; runOnJS(nearEnd)(); } }, onEndDrag: (e) => { pull.onEnd(e.contentOffset.y); } });
  // The background sits behind the page: it scrolls with it and stretches when pulled down, so there is
  // no empty gap and the system's refresh spinner shows on top of it, like every other app.
  const BG = top + 150;
  // Scrolled past the tabs: they stay at the top with the name, like TikTok. The kept row shows only from the moment the
  // page's own reaches its place, so there's never one over the other.
  const lowY = useSharedValue(0); const tabsIn = useSharedValue(9999); const boxY = useSharedValue(0); const gridY = useSharedValue(-1);
  const tabsAt = useDerivedValue(() => lowY.value + tabsIn.value);
  const [stuck, setStuck] = useState(false);
  // The wave they came from, further down than the screen: a button that goes to it, until it's in sight.
  const goingAside = useSideways();
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const line = came && tab === 'waves' && whole && !data?.locked && !data?.blocked ? Math.floor(list.findIndex((w) => w.id === came.id) / 3) : -1; const tall = tileRow(width);
  const [chip, setChip] = useState(false);
  useAnimatedReaction(() => line >= 0 && gridY.value >= 0 && lowY.value + boxY.value + gridY.value + line * tall + tall * 0.6 > pulled.value + height, (on, was) => { if (on !== was) runOnJS(setChip)(on); }, [line, tall, height]);
  const toWatched = () => scroller.current?.scrollTo({ y: Math.max(0, lowY.value + boxY.value + gridY.value + line * tall - (height - tall) / 2), animated: true });
  const barH = top + 42;
  useAnimatedReaction(() => pulled.value > tabsAt.value - barH, (on, was) => { if (on !== was) runOnJS(setStuck)(on); }, [barH]);
  const pinnedBar = useAnimatedStyle(() => ({ opacity: pulled.value >= tabsAt.value - barH ? 1 : 0 }));
  // Moved up: the buttons and the clock stand on a plain bar, never on the name or the picture; the name comes into it.
  const topBar = useAnimatedStyle(() => ({ opacity: interpolate(pulled.value, [6, 34], [0, 1], Extrapolation.CLAMP) }));
  const topName = useAnimatedStyle(() => ({ opacity: interpolate(pulled.value, [64, 96], [0, 1], Extrapolation.CLAMP), transform: [{ translateY: interpolate(pulled.value, [64, 96], [8, 0], Extrapolation.CLAMP) }] }));
  // A swipe sideways over the waves goes to the next tab.
  const step = (left: boolean) => { const i = tabs.findIndex(([k]) => k === tab); const to = tabs[i + ((left !== rtl) ? 1 : -1)]; if (to) setTab(to[0]); };
  const sideways = Gesture.Pan().activeOffsetX(side ? [-30, 9999] : [-30, 30]).failOffsetY([-14, 14]).hitSlop({ left: -34 }).onEnd((e) => { if (Math.abs(e.translationX) > 50 || Math.abs(e.velocityX) > 600) runOnJS(step)(e.translationX < 0); });
  const back = useAnimatedStyle(() => { const v = pulled.value - pull.hold.value; return (v < 0 ? { height: BG - v, transform: [{ translateY: 0 }] } : { height: BG, transform: [{ translateY: -v }] }) as any; });
  const tabRow = (
    <View style={{ flexDirection: dir, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
      {tabs.map(([k, icon]) => (
        <Press key={k} onPress={() => { setTab(k); }} style={{ flex: 1, alignItems: 'center', paddingVertical: 12 }}>
          <TabIcon on={tab === k} name={icon} off={icon} size={22} color={tab === k ? colors.text : colors.muted}>
            {k === 'private' ? <LockIcon line size={23} color={tab === k ? colors.text : colors.muted} />
              // The same arrows as on the wave.
              : k === 'reposts' ? <Image source={require('../../assets/repost.png')} tintColor={colors.text} style={{ width: 26, height: 26, margin: -2, opacity: tab === k ? 1 : 0.55 }} /> : null}
          </TabIcon>
        </Press>
      ))}
      <TabLine at={Math.max(0, tabs.findIndex(([k]) => k === tab))} count={tabs.length} rtl={rtl} color={colors.text} />
    </View>
  );
  // Still on its way: the page's own shape, not a wheel in the middle of nothing.
  if (missing === 'gone' || (!data && missing)) return (
    <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Icon name={missing === 'gone' ? 'person-outline' : 'cloud-offline-outline'} size={42} color={colors.muted} />
      {missing === 'gone' ? <T weight="bold" size={17}>{t('accountGone')}</T> : <Press onPress={() => { setMissing(''); load(); }}><T weight="bold" size={16}>{t('tryAgain')}</T></Press>}
      {me ? null : <View style={{ position: 'absolute', top, left: 12 }}><TopIcon icon="chevron-back" flip onPress={goBack} label={t('back')} /></View>}
    </View>
  );
  if (!data) {
    const bar = (w: any, h: number, more = {}) => <View style={{ width: w, height: h, borderRadius: h / 2.4, backgroundColor: colors.raised, ...more }} />;
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: top + 60 }}>
        <View style={{ flexDirection: dir, paddingHorizontal: 16, gap: 12 }}>
          <View style={{ flex: 1, gap: 12, alignItems: rtl ? 'flex-end' : 'flex-start' }}>{bar('62%', 28)}{bar('34%', 14)}<View style={{ flexDirection: dir, gap: 26, marginTop: 8 }}>{[0, 1, 2].map((i) => <View key={i} style={{ gap: 7 }}>{bar(40, 18)}{bar(56, 12)}</View>)}</View></View>
          <View style={{ width: 116, height: 116, borderRadius: 58, backgroundColor: colors.raised }} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 1.5, marginTop: 90 }}>{Array.from({ length: 9 }, (_, i) => <View key={i} style={{ width: Math.floor((width - 3) / 3), height: ((width - 3) / 3) * 1.33, backgroundColor: colors.raised, opacity: 0.6 }} />)}</View>
        {me ? null : <View style={{ position: 'absolute', top, left: 12 }}><TopIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t('back')} /></View>}
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {data?.background && !data.locked ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' }, back]}>
          <Image source={{ uri: data.background }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          <LinearGradient colors={['rgba(0,0,0,0)', colors.bg]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 131 }} />
        </Animated.View>
      ) : null}
      <Animated.ScrollView ref={scroller} scrollEnabled={!(side && goingAside)} showsVerticalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16} refreshControl={Platform.OS === 'android' ? <RefreshControl refreshing={busy} onRefresh={() => { setBusy(true); load().finally(() => setBusy(false)); }} /> : undefined} contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}>
        <Animated.View style={pull.spacer} />
        {/* Background picture, fading into the page; pulling down stretches it (no empty gap above), like TikTok. */}
        <Pressable onPress={() => { if (data?.background) setBig({ kind: 'back', uri: data.background, name: a?.name || '' }); else if (data?.mine) backMenu.open(); }} accessibilityLabel={data?.background ? t('backgroundWord') : undefined} style={{ height: top + 60, marginBottom: -10 }} />
        <View style={{ flexDirection: dir, paddingHorizontal: 16, gap: 12, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>
              <Press onPress={() => setSwitcher(true)} disabled={!data?.mine} scaleTo={0.97} accessibilityLabel={data?.mine ? t('switchAccount') : a?.name || ''} style={{ flexShrink: 1, flexDirection: dir, alignItems: 'center', gap: 6 }}>
                {data?.private ? <LockIcon size={21} /> : null}
                <T weight="bold" size={30} numberOfLines={2} style={{ flexShrink: 1 }}>{a?.name || ''}</T>
                {a?.verified ? <VerifiedBadge tone={a.verified} size={22} owner={a.owner} /> : null}
                {data?.mine ? <View><Icon name="caret-down" size={14} />{others ? <View style={{ position: 'absolute', top: -5, right: -5, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand }} /> : null}</View> : null}
              </Press>
            </View>
            <View style={{ marginTop: rtl ? 0 : -3 }}><HandleLine username={a?.username} labels={a?.labels} of={a} onMain={toMain} /></View>
            <View style={{ flexDirection: dir, gap: four ? 12 : 26, marginTop: rtl ? 0 : 3 }}>
              {stat(data?.stats.following || 0, t('followingTab'), a && a.id ? () => router.push({ pathname: '/people-list', params: { id: String(a.id), kind: 'following', waves: '1', name: a.name } }) : undefined)}
              {stat(data?.stats.followers || 0, t('followers'), a && a.id ? () => router.push({ pathname: '/people-list', params: { id: String(a.id), kind: 'followers', waves: '1', name: a.name } }) : undefined)}
              {four && !data?.blocked ? stat(theirs.length, t(theirs.length === 1 ? 'affiliateOne' : 'affiliatesWord'), () => router.push({ pathname: '/affiliates' as any, params: { id: String(a!.id) } })) : null}
              {stat(data?.stats.posts ?? ((data?.stats.followers ?? 0) < 0 ? -1 : data?.waves.length ?? 0), t('postsTab'), () => setTab('waves'))}
            </View>
          </View>
          <View ref={faceRef} collapsable={false}>
            {/* (One button either way, so the picture isn't put up again when a story turns out to be there.) */}
            <Press onPress={watch ? watchStories : openFace} onLongPress={watch ? openFace : undefined} disabled={!watch && data?.author.gone} scaleTo={0.96} accessibilityLabel={t(watch ? 'yourStory' : 'profilePhoto')}><ProfilePicture uri={a?.avatar || undefined} name={a?.name || ''} ring={watch} turn={ringTurn(ringKey, latest)} onDrawn={() => ringDrawn(ringKey, latest)} /></Press>
            {a?.id && !a.gone && !data?.blocked && !data?.locked && account.token ? <View pointerEvents="box-none" style={{ position: 'absolute', top: -10, left: -10, right: -10, alignItems: 'center' }}><ProfileNote account={a.id} name={a.name} mine={Boolean(data?.mine)} /></View> : null}
            {data?.mine ? (
              <Press onPress={() => startWave(router.push)} style={{ position: 'absolute', right: 0, bottom: 4, width: 32, height: 32, borderRadius: 16, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="w-plus-b" size={20} color={colors.solidText} />
              </Press>
            ) : null}
          </View>
        </View>

        <View onLayout={(e) => { lowY.value = e.nativeEvent.layout.y; }} style={{ opacity: whole ? 1 : 0 }} pointerEvents={whole ? 'auto' : 'none'}>
        {a?.bio && !data?.locked ? <T size={14} style={{ paddingHorizontal: 16, marginTop: 14, writingDirection: 'auto' as any }}>{a.bio}</T> : null}
        {(data?.locked ? [] : data?.links || []).map((l) => (
          <Press key={l} onPress={() => Linking.openURL(l).catch(() => {})} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 16, marginTop: 6 }}>
            <Icon name="link-outline" size={14} /><T weight="bold" size={13} numberOfLines={1}>{l.replace(/^https?:\/\//, '')}</T>
          </Press>
        ))}

        {data?.joinedAt && a?.id ? (
          <Press onPress={() => router.push({ pathname: '/account-about' as any, params: { id: String(a.id) } })} hitSlop={6} accessibilityLabel={t('aboutAccount')} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', flexDirection: dir, alignItems: 'center', gap: 5, paddingHorizontal: 16, marginTop: 8 }}>
            <Icon name="calendar-outline" size={14} color={colors.muted} /><T muted size={13.5}>{t('joinedWhen', { when: monthYear(data.joinedAt, lang) })}</T><Icon name="chevron-forward" flip size={12} color={colors.muted} />
          </Press>
        ) : null}

        <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 16, marginTop: 16 }}>
          {data?.mine ? (
            <>
              {!a?.bio ? (
                <Press onPress={() => router.push({ pathname: '/wave-about' as any, params: { what: 'bio' } })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 40, borderRadius: 20, backgroundColor: colors.raised }}>
                  <Icon name="add" size={18} /><T weight="bold" size={14}>{t('addBio')}</T>
                </Press>
              ) : null}
            </>
          ) : data?.banned ? null : data?.blocked ? (
            // Blocked: no follow or message; the one who blocked can unblock here.
            data.youBlocked ? (
              <Press onPress={() => block(false)} style={{ flex: 1, height: 42, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={15}>{t('unblockWord')}</T>
              </Press>
            ) : null
          ) : (
            <>
              <Press onPress={follow} style={{ flex: 1, height: 42, borderRadius: 6, backgroundColor: following || asked ? colors.raised : colors.brand, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={15} style={{ color: following || asked ? colors.text : colors.brandText }}>{asked ? t('requestedWord') : following ? (data?.followsMe ? t('friends') : t('followingBtn')) : data?.followsMe ? t('followBack') : t('followBtn')}</T>
                {following ? <Icon name="chevron-down" size={14} /> : null}
              </Press>
              {a?.id ? (
                <Press onPress={() => router.push({ pathname: '/chat', params: { id: String(a.id) } })} style={{ flex: 1, height: 42, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                  <T weight="bold" size={15}>{t('message')}</T>
                </Press>
              ) : null}
            </>
          )}
        </View>

        {suggest && !data?.mine ? <SuggestedPeople /> : null}
        {/* Highlights: stories kept on the profile. */}
        {id && !data?.blocked && !data?.locked ? <View style={{ marginTop: 8 }}><StoryHighlights kind={which} id={Number(id)} mine={Boolean(data?.mine)} /></View> : null}
        <View onLayout={(e) => { tabsIn.value = e.nativeEvent.layout.y; }} style={{ marginTop: 10 }}>{data?.locked ? null : tabRow}</View>
        <GestureDetector gesture={sideways} touchAction="pan-y">
        <View collapsable={false} onLayout={(e) => { boxY.value = e.nativeEvent.layout.y; }} style={{ minHeight: Math.max(420, height - barH - 47 - (insets.bottom + 120)) }}>
        {tab === 'music' && !data?.locked && !data?.blocked && a?.artistId ? <ArtistMusic id={a.artistId} name={a.name} rows={songRows} /> : null}
        {tab === 'waves' && !data?.locked && !data?.blocked && id ? <PlaylistRow kind={which} id={Number(id)} /> : null}
        {tab === 'saved' && data?.mine ? (
          <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 12, paddingVertical: 10 }}>
            <Chip on={!folders} label={t('postsWordTab')} onPress={() => setFolders(false)} />
            <Chip on={folders} label={t('collectionsWord')} onPress={() => setFolders(true)} />
          </View>
        ) : null}
        {tab === 'saved' && folders && data?.mine ? <CollectionGrid width={width} /> : null}
        {data?.blocked ? (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 40, paddingHorizontal: 40 }}>
            {data.youBlocked ? <Icon name="ban-outline" size={40} color={colors.muted} /> : null}
            <T weight="bold" size={17} style={{ textAlign: 'center' }}>{data.youBlocked ? t('youBlockedThem') : t('noPostsWord')}</T>
            {data.youBlocked ? null : <T muted size={14}>{t('accountGone')}</T>}
          </View>
        ) : data?.banned ? (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 40, paddingHorizontal: 40 }}>
            <Icon name="hand-left-outline" size={40} color={colors.muted} />
            <T weight="bold" size={17} style={{ textAlign: 'center' }}>{t('bannedNow')}</T>
          </View>
        ) : data?.locked ? (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 40, paddingHorizontal: 40 }}>
            <LockIcon size={44} color={colors.muted} />
            <T weight="bold" size={16}>{t('privateAccountTitle')}</T>
            <T muted size={13} style={{ textAlign: 'center' }}>{t('privateAccountFollow')}</T>
          </View>
        ) : (tab === 'saved' && folders) || tab === 'music' ? null : list.length || (data?.mine && tab === 'waves' && (waiting.drafts || waiting.scheduled)) ? (
          <>
            {data?.mine && tab === 'waves' && (waiting.drafts || waiting.scheduled) ? (
              <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 12, paddingVertical: 10 }}>
                {waiting.drafts ? (
                  <Press onPress={() => router.push('/wave-drafts' as any)} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: colors.raised }}>
                    <Icon name="document-text-outline" size={16} />
                    <T weight="bold" size={13}>{t('drafts')} · {waiting.drafts}</T>
                  </Press>
                ) : null}
                {waiting.scheduled ? (
                  <Press onPress={() => router.push('/wave-scheduled')} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: colors.raised }}>
                    <Icon name="time-outline" size={16} />
                    <T weight="bold" size={13}>{t('scheduledWaves')} · {waiting.scheduled}</T>
                  </Press>
                ) : null}
              </View>
            ) : null}
            {list.length ? <Animated.View key={tab} entering={came ? undefined : appear} onLayout={(e) => { gridY.value = e.nativeEvent.layout.y; }}><WaveTiles waves={list} list="" width={width} watched={tab === 'waves' ? came?.id : undefined} /></Animated.View> : null}
          </>
        ) : tab === 'tagged' && !tagged ? <ActivityIndicator color={colors.muted} style={{ marginTop: 50 }} /> : data ? (
          <View style={{ alignItems: 'center', gap: 14, paddingTop: 50 }}>
            <Icon name="images-outline" size={44} color={colors.muted} />
            <T weight="bold" size={17}>{empty}</T>
            {data.mine && tab === 'waves' ? (
              <Press onPress={() => startWave(router.push)} style={{ paddingHorizontal: 34, height: 44, borderRadius: 22, backgroundColor: colors.brand, justifyContent: 'center' }}>
                <T weight="bold" style={{ color: colors.brandText }}>{t('upload')}</T>
              </Press>
            ) : null}
          </View>
        ) : null}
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
        <Animated.View style={[{ height: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: data?.mine ? 140 : 104 }, topName]}><T weight="bold" size={16} numberOfLines={1}>{a?.name}</T></Animated.View>
      </Animated.View>
      <Animated.View pointerEvents={stuck && !data?.locked ? 'auto' : 'none'} style={[{ position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.bg, paddingTop: top, display: data?.locked ? 'none' : 'flex' }, pinnedBar]}>
        <View style={{ height: 42, alignItems: 'center', justifyContent: 'center', paddingBottom: 4, paddingHorizontal: data?.mine ? 140 : 104 }}><T weight="bold" size={16} numberOfLines={1}>{a?.name}</T></View>
        {tabRow}
      </Animated.View>
      {data?.mine ? <SwitchAccount open={switcher} onClose={() => setSwitcher(false)} /> : null}
      <BigPicture open={big} mine={Boolean(data?.mine)} link={link} onClose={() => setBig(null)} onChange={changeBig} />
      {backMenu.sheet}{fitter.page}
      <MenuSheet open={Boolean(menu)} onClose={() => setMenu(null)} title={menu?.title} items={menu?.items || []} />
      {fullMenu.sheet}
      <PullSpinner y={pulled} hold={pull.hold} busy={pull.busy} refreshing={pull.refreshing} top={top + 42} light={Boolean(data?.background)} />
      {/* Top buttons over the background. */}
      <GlassMenu open={dots} onClose={() => setDots(false)} top={top + 42} from={{ x: rtl ? 12 : width - 50, width: 38 }} wide={236} page scheme={colors.dark ? 'dark' : 'light'} items={dotItems} />
      {data?.mine ? <WaveMenu open={tools} onClose={() => setTools(false)} /> : null}
      <View pointerEvents="box-none" style={{ position: 'absolute', top, left: 12, right: 12, flexDirection: dir, alignItems: 'center', gap: data?.background ? 8 : 4 }}>
        {me ? null : <TopIcon over={Boolean(data?.background)} icon="chevron-back" flip onPress={goBack} label={t('back')} />}
        {data?.mine ? <TopIcon over={Boolean(data?.background)} icon="pencil" onPress={() => router.push('/wave-edit-profile')} label={t('editProfile')} /> : null}
        <View pointerEvents="none" style={{ flex: 1 }} />
        {data?.mine ? (
          <>
            <TopIcon over={Boolean(data?.background)} icon="footsteps-outline" onPress={() => router.push('/wave-viewers' as any)} label={t('profileViewersWord')} />
            {me ? null : <TopIcon over={Boolean(data?.background)} icon="notifications-outline" onPress={() => router.push('/wave-activity')} label={t('activity')} />}
            <TopIcon over={Boolean(data?.background)} icon="person-add-outline" onPress={() => router.push('/find-people' as any)} label={t('findPeople')} />
            <TopIcon over={Boolean(data?.background)} icon="menu" onPress={() => setTools(true)} label={t('moreOptions')} />
          </>
        ) : (
          <>
            <TopIcon over={Boolean(data?.background)} icon="share-outline" onPress={share} label={t('share')} />
            {a?.id ? <TopIcon over={Boolean(data?.background)} icon="ellipsis-horizontal" onPress={() => setDots(true)} label={t('moreOptions')} /> : null}
          </>
        )}
      </View>
    </View>
  );
}

/** The top of the page while the wave is only beginning to move: the same name, picture and places as the page itself. */
export function ProfileFace({ wave }: { wave: Wave }) {
  const { t, colors, rtl } = useSettings(); const insets = useSafeAreaInsets(); const a = orGone(wave.author); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ height: insets.top + 56 }} />
      <View style={{ flexDirection: dir, paddingHorizontal: 16, gap: 12, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}><T weight="bold" size={30} numberOfLines={2} style={{ flexShrink: 1 }}>{a.name}</T>{a.verified ? <VerifiedBadge tone={a.verified} size={22} owner={a.owner} /> : null}</View>
          <View style={{ marginTop: rtl ? 0 : -3 }}><HandleLine username={a.username} labels={a.labels} of={a} /></View>
          <View style={{ flexDirection: dir, gap: 26, marginTop: rtl ? 0 : 3 }}>{(['followingTab', 'followers', 'postsTab'] as const).map((k) => <View key={k} style={{ gap: 2 }}><T weight="bold" size={19}>-</T><T muted size={14}>{t(k)}</T></View>)}</View>
        </View>
        <ProfilePicture uri={a.avatar || undefined} name={a.name} ring={wave.author.story ? { fresh: wave.author.story === 'new' } : null} />
      </View>
    </View>
  );
}

/** A button at the top of the page: the icon alone, clean and full size. Over a background picture it gets a quiet dark
 *  circle so it always reads. */
function TopIcon({ icon, onPress, label, flip, over }: { icon: any; onPress: () => void; label: string; flip?: boolean; over?: boolean }) {
  const { colors } = useSettings();
  return (
    <Press onPress={onPress} hitSlop={6} scaleTo={0.86} accessibilityLabel={label} style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: over ? 'rgba(0,0,0,0.42)' : 'transparent' }}>
      <Icon name={icon} size={icon === 'menu' ? (over ? 25 : 29) : icon === 'chevron-back' ? (over ? 24 : 28) : over ? 21 : 25} flip={flip} color={over ? '#fff' : colors.text} />
    </Press>
  );
}

function Chip({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  const { colors } = useSettings();
  return (
    <Press onPress={onPress} scaleTo={0.95} style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: on ? colors.solid : colors.raised, justifyContent: 'center' }}>
      <T weight="bold" size={13} style={{ color: on ? colors.solidText : colors.text }}>{label}</T>
    </Press>
  );
}
