// What happened: followers, then likes, then comments, then LuKaWaves itself, each with its latest and the rest behind See all.
// Who asks to follow you stands over them. New since you last looked is marked until you leave it.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { smallPicture } from '../lib/coverSize';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { byTime, latest, under, type Sort, type Item, type Row, type Section } from '../lib/happened';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { useStories } from '../lib/stories';
import { saidOf } from '../lib/systemNotes';
import { activitySeen, loadBadge, useBadge } from '../lib/waves';
import { apart } from '../lib/words';
import { Empty } from './Empty';
import { GroupFace } from './GroupFace';
import { Count, InboxRow, InboxShapes, PartTitle, RoundIcon, useFit } from './InboxRow';
import { Band, Pills } from './kit';
import { LoadFailed } from './LoadFailed';
import { StoryRing } from './StoryTray';
import { FollowButton, SuggestedRows } from './SuggestedPeople';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export type Requests = { count: number; faces: { id: number; name: string; avatar: string }[] };
const sectionOf = (at: string) => {
  const hours = (Date.now() - new Date(at).getTime()) / 36e5;
  return hours < 24 ? 'todayWord' : hours < 24 * 7 ? 'thisWeekWord' : 'earlierWord';
};

export const ACTIVITY = '/api/app/w/activity';
export type Happened = { items: Item[]; seenAt?: string | null; requests?: Requests };
export const openPerson = (p: Item['person']) => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } });
export const openRow = (x: Row) => (x.waveId ? router.push({ pathname: '/wave', params: { id: String(x.waveId), ...(x.repost ? { reposts: '1' } : x.commentId ? { comment: String(x.commentId) } : {}) } }) : openPerson(x.person));
const DID = { commentLike: 'likedYourComment', repost: 'repostedYourWave', save: 'savedYourWave', likeRepost: 'likedYourRepost', like: 'likedYourWave', comment: 'commentedOnWave', reply: 'repliedToYou', mention: 'mentionedYou', follow: 'startedFollowing' } as const;
const DID_MANY = { ...DID, like: 'likedYourWaveMany', repost: 'repostedYourWaveMany', save: 'savedYourWaveMany', likeRepost: 'likedYourRepostMany', follow: 'startedFollowingMany' } as const;
const WAVES = { like: 'likedNWaves', save: 'savedNWaves', repost: 'repostedNWaves', likeRepost: 'likedNReposts' } as const;
const WAVES_MANY = { like: 'likedNWavesMany', save: 'savedNWavesMany', repost: 'repostedNWavesMany', likeRepost: 'likedNRepostsMany' } as const;

const Next = () => { const { colors } = useSettings(); return <Icon name="w-next" flip size={19} color={colors.muted} />; };

/** One of them. */
export function HappenedRow({ x, fresh }: { x: Row; fresh?: boolean }) {
  const { t, colors } = useSettings(); const { face, k } = useFit(); const stories = useStories(); const many = x.others.length; const story = many ? undefined : stories.find((g) => !g.mine && g.owner.id === x.person.id);
  const n = x.waves.length; const did = n > 1 && x.kind in WAVES ? t((many ? WAVES_MANY : WAVES)[x.kind as keyof typeof WAVES], { n }) : t((many ? DID_MANY : DID)[x.kind]);
  return (
    <InboxRow bold={fresh} lines={2} onPress={() => openRow(x)}
      face={many ? <Press onPress={() => openPerson(x.person)}><GroupFace faces={[x.person, x.others[0]]} size={face} /></Press>
        : story ? <Press onPress={() => router.push({ pathname: '/story', params: { key: story.key } })} accessibilityLabel={x.person.name}><StoryRing uri={x.person.avatar || undefined} name={x.person.name} size={face} fresh={!story.allSeen} close={story.closeFriends} who={x.person.id} /></Press>
        : <Press onPress={() => openPerson(x.person)} accessibilityLabel={x.person.name}><Avatar name={x.person.name} uri={x.person.avatar || undefined} size={face} /></Press>}
      title={many === 1 ? t('twoPeople', { a: apart(x.person.name), b: apart(x.others[0].name) }) : many ? t('andOthers', { a: apart(x.person.name), n: many }) : x.person.name}
      marks={x.person.verified && !many ? <VerifiedBadge of={x.person} tone={x.person.verified} size={14} owner={x.person.owner} /> : null}
      line={did + (x.text ? ': ' + apart(x.text.replace(/\s+/g, ' ')) : '') + '\u00a0·\u00a0' + ago(x.at)}
      end={x.kind === 'follow' ? <FollowButton person={{ username: '', ...x.person, following: x.following }} back pill /> : x.cover ? <Image source={smallPicture(x.cover)} style={{ width: 50 * k, height: 64 * k, borderRadius: 14, backgroundColor: colors.raised }} contentFit="cover" /> : null} />
  );
}

/** Asked again by itself; what was new when the page opened stays marked until it's left. */
function useHappened(again?: number) {
  const { token } = useAccount(); const kept = peek<Happened>(ACTIVITY, token);
  const [items, setItems] = useState<Item[] | null>(() => kept?.items || null); const [failed, setFailed] = useState(false);
  const [seenAt, setSeenAt] = useState<string | null | undefined>(undefined); const [requests, setRequests] = useState<Requests>(kept?.requests || { count: 0, faces: [] });
  const load = () => { loadBadge(token); api<Happened>(ACTIVITY, { token }).then((r) => { setItems(r.items); setSeenAt((x) => (x === undefined ? r.seenAt || null : x)); setRequests(r.requests || { count: 0, faces: [] }); setFailed(false); activitySeen(token); }).catch(() => setFailed(true)); };
  useEffect(() => { load(); }, [token, again]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new like, comment or follower shows here the moment it happens.
  useFresh(load, { mine: false });
  return { items, failed, seenAt: seenAt === undefined ? kept?.seenAt : seenAt, requests, load };
}
const keyOf = (x: Row) => x.kind + x.person.id + ':' + (x.commentId || x.waveId || 0) + x.at;
const TITLE = { follow: 'followers', like: 'likesTitle', comment: 'comments' } as const;
export const titleOf = (s: Section) => TITLE[s];

/** The page behind the bell: a part for each kind. */
export function ActivityParts({ again }: { /** Another number: read once more (a pull down). */ again?: number }) {
  const { t, colors } = useSettings(); const { items, failed, seenAt, requests, load } = useHappened(again); const { system } = useBadge(); const { face, line } = useFit();
  if (!items) return failed ? <LoadFailed again={load} /> : <InboxShapes />;
  const parts = (['follow', 'like', 'comment'] as const).map((s) => ({ s, rows: under(s, items) })).filter((p) => p.rows.length); const last = system.last; const [one] = requests.faces;
  return (
    <View style={{ gap: 7 }}>
      {requests.count ? <InboxRow bold face={requests.faces.length ? <GroupFace faces={requests.faces} size={face} /> : <RoundIcon icon="person-add" />} title={t('followRequests')}
        line={!one ? t(requests.count === 1 ? 'oneAsksFollow' : 'someAskFollow', { n: requests.count }) : requests.count === 1 ? one.name : requests.count === 2 && requests.faces[1] ? t('twoPeople', { a: apart(one.name), b: apart(requests.faces[1].name) }) : t('andOthers', { a: apart(one.name), n: requests.count - 1 })}
        end={<Ends a={<Count n={requests.count} />} b={<Next />} />} onPress={() => router.push('/wave-requests')} /> : null}
      {parts.map(({ s, rows }) => (
        <View key={s}>
          <PartTitle title={t(TITLE[s])} end={<Press onPress={() => router.push({ pathname: '/wave-activity', params: { only: s } })} hitSlop={12} accessibilityLabel={t('seeAllShort') + ' ' + t(TITLE[s])}><T muted weight="semi" size={line}>{t('seeAllShort')}</T></Press>} />
          {latest(rows, seenAt).map((x) => <HappenedRow key={keyOf(x)} x={x} fresh={Boolean(seenAt && x.at > seenAt)} />)}
        </View>
      ))}
      {last ? <View>
        <PartTitle title="LuKaWaves" />
        <InboxRow bold={system.unread > 0} onPress={() => router.push('/system' as any)} title="LuKaWaves" marks={<VerifiedBadge tone={'official' as any} size={16} />} line={saidOf(last, t).title + '\u00a0·\u00a0' + ago(last.at)} lines={2}
          face={<View style={{ width: face, height: face, borderRadius: face / 2, overflow: 'hidden', backgroundColor: '#000' }}><Image source={require('../../assets/icon-lukawaves-dark.png')} style={{ width: '100%', height: '100%' }} /><View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: face / 2, borderWidth: 1, borderColor: colors.dark ? 'rgba(255,255,255,0.18)' : 'transparent' }} /></View>}
          end={<Ends a={system.unread ? <Count n={system.unread} /> : null} b={<Next />} />} />
      </View> : null}
      {!parts.length && !last && !requests.count ? <><Empty icon="notifications-outline" title={t('noActivity')} /><SuggestedRows /></> : null}
    </View>
  );
}
function Ends({ a, b }: { a: React.ReactNode; b: React.ReactNode }) { const { rtl } = useSettings(); return <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>{a}{b}</View>; }

/** All of one kind, by time. */
export function ActivityRows({ only, again }: { only: Section; again?: number }) {
  const { t, rtl } = useSettings(); const { items, failed, seenAt, load } = useHappened(again); const { part } = useFit();
  const [named, setNamed] = useState(false);
  const all = items || []; const rows = under(only, only === 'comment' && named ? all.filter((x) => x.kind === 'mention') : all);
  return (
    <View>
      {only === 'comment' ? <>
        <Pills<'all' | 'mention'> small pad={16} style={{ marginHorizontal: -16, marginBottom: 6 }} value={named ? 'mention' : 'all'} onPick={(k) => setNamed(k === 'mention')} items={[{ key: 'all', label: t('all') }, { key: 'mention', label: t('mentionsWord') }]} />
        {named ? null : <InboxRow face={<RoundIcon icon="chatbubbles-outline" />} title={t('commentsInbox')} line="" onPress={() => router.push('/wave-comments-inbox' as any)} end={<Next />} />}
      </> : null}
      {!items && failed ? <LoadFailed again={load} /> : !items ? <InboxShapes /> : !rows.length ? <Empty icon={only === 'follow' ? 'people-outline' : only === 'like' ? 'heart-outline' : 'chatbubble-outline'} title={t('noActivity')} /> : rows.map((x, i) => (
        <View key={keyOf(x)}>
          {i === 0 || sectionOf(rows[i - 1].at) !== sectionOf(x.at) ? <T weight="bold" size={part} style={{ marginTop: i ? 14 : 6, marginBottom: 4, paddingHorizontal: 2, textAlign: rtl ? 'right' : 'left' }}>{t(sectionOf(x.at) as any)}</T> : null}
          <HappenedRow x={x} fresh={Boolean(seenAt && x.at > seenAt)} />
        </View>
      ))}
      {items && only === 'follow' ? <SuggestedRows /> : null}
    </View>
  );
}

const FIRST = 8;
/** Opened from Settings: all of it by time with its filters, what's new over the line and the rest under it. */
export function ActivityByTime({ again }: { again?: number }) {
  const { t } = useSettings(); const { items, failed, seenAt, requests, load } = useHappened(again); const { face } = useFit(); const [sort, setSort] = useState<Sort>('all'); const [whole, setWhole] = useState(false);
  const rows = byTime(sort, items || []); const shown = whole ? rows : rows.slice(0, FIRST); const fresh = shown.filter((x) => seenAt && x.at > seenAt); const old = shown.filter((x) => !fresh.includes(x)); const one = requests.faces[0];
  const inside = { paddingHorizontal: 14 };
  return (
    <View>
      <Pills<Sort> style={{ marginBottom: 8 }} value={sort} onPick={(k) => { setSort(k); setWhole(false); }} items={[{ key: 'all', label: t('all') }, { key: 'like', label: t('likesTitle') }, { key: 'comment', label: t('comments') }, { key: 'mention', label: t('mentionsWord') }, { key: 'follow', label: t('followers') }]} />
      {requests.count && (sort === 'all' || sort === 'follow') ? <View style={inside}><InboxRow bold face={one ? <GroupFace faces={requests.faces} size={face} /> : <RoundIcon icon="person-add" />} title={t('followRequests')} line={t(requests.count === 1 ? 'oneAsksFollow' : 'someAskFollow', { n: requests.count })} end={<Ends a={<Count n={requests.count} />} b={<Next />} />} onPress={() => router.push('/wave-requests')} /></View> : null}
      {!items && failed ? <LoadFailed again={load} /> : !items ? <View style={inside}><InboxShapes /></View> : !rows.length ? <Empty icon="notifications-outline" title={t('noActivity')} /> : <>
        <View style={inside}>{fresh.map((x) => <HappenedRow key={keyOf(x)} x={x} fresh />)}</View>
        {fresh.length && old.length ? <Band /> : null}
        <View style={inside}>{old.map((x) => <HappenedRow key={keyOf(x)} x={x} />)}</View>
        {rows.length > shown.length ? <Press onPress={() => setWhole(true)} style={{ height: 52, alignItems: 'center', justifyContent: 'center' }}><T muted weight="semi" size={16}>{t('seeAll')}</T></Press> : null}
      </>}
    </View>
  );
}
