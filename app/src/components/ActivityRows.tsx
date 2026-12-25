// What happened: likes, comments, mentions and new followers, a kind at a time. The Inbox shows it under Activity; it's also a page
// of its own. New since you last looked is marked until you leave it.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { useStories } from '../lib/stories';
import { activitySeen } from '../lib/waves';
import { apart } from '../lib/words';
import { Empty } from './Empty';
import { GroupFace } from './GroupFace';
import { Count, FACE, InboxRow, InboxShapes, RoundIcon } from './InboxRow';
import { Pills } from './kit';
import { LoadFailed } from './LoadFailed';
import { StoryRing } from './StoryTray';
import { FollowButton, SuggestedRows } from './SuggestedPeople';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export type Item = { kind: 'like' | 'comment' | 'reply' | 'mention' | 'follow' | 'commentLike' | 'repost' | 'save' | 'likeRepost'; /** You follow them. */ known?: boolean; commentId?: number; /** Said under a repost, not in the comments. */ repost?: boolean; at: string; person: { id: number; artistId?: number; name: string; avatar: string; verified: boolean; owner?: boolean }; waveId?: number; cover?: string; text?: string; following?: boolean };
export type Filter = 'all' | 'like' | 'comment' | 'mention' | 'follow';
export type Requests = { count: number; faces: { id: number; name: string; avatar: string }[] };
// Likes (saves, reposts) on the same wave become one line, like TikTok: "Sara and 12 others liked your wave", with the
// two newest faces. The list is cut into Today, This week and Earlier.
export type Row = Item & { others: Item['person'][] };
export function grouped(list: Item[]): Row[] {
  const out: Row[] = [];
  const likes = new Map<string, Row>();
  for (const x of list) {
    if (['like', 'save', 'repost', 'likeRepost'].includes(x.kind) && x.waveId) {
      const had = likes.get(x.kind + x.waveId);
      if (had) { if (!had.others.some((p) => p.id === x.person.id) && had.person.id !== x.person.id) had.others.push(x.person); continue; }
      const row = { ...x, others: [] };
      likes.set(x.kind + x.waveId, row);
      out.push(row);
    } else out.push({ ...x, others: [] });
  }
  return out;
}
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

/** One of them, as a line of the Inbox. */
export function HappenedRow({ x, fresh, count, onPress }: { x: Row; fresh?: boolean; /** How many are new in it. */ count?: number; onPress?: () => void }) {
  const { t, colors } = useSettings(); const stories = useStories(); const many = x.others.length; const story = many ? undefined : stories.find((g) => !g.mine && g.owner.id === x.person.id);
  return (
    <InboxRow bold={fresh} lines={x.text || x.kind === 'follow' ? 2 : 1} onPress={onPress || (() => openRow(x))}
      face={many ? <Press onPress={() => openPerson(x.person)}><GroupFace faces={[x.person, x.others[0]]} size={FACE} /></Press>
        : story ? <Press onPress={() => router.push({ pathname: '/story', params: { key: story.key } })} accessibilityLabel={x.person.name}><StoryRing uri={x.person.avatar || undefined} name={x.person.name} size={FACE} fresh={!story.allSeen} close={story.closeFriends} /></Press>
        : <Press onPress={() => openPerson(x.person)} accessibilityLabel={x.person.name}><Avatar name={x.person.name} uri={x.person.avatar || undefined} size={FACE} /></Press>}
      title={many === 1 ? t('twoPeople', { a: apart(x.person.name), b: apart(x.others[0].name) }) : many ? t('andOthers', { a: apart(x.person.name), n: many }) : x.person.name}
      marks={x.person.verified && !many ? <VerifiedBadge of={x.person} tone={x.person.verified} size={14} owner={x.person.owner} /> : null}
      line={t((many ? DID_MANY : DID)[x.kind]) + (x.text ? ': ' + apart(x.text.replace(/\s+/g, ' ')) : '') + ' ·\u00a0' + ago(x.at)}
      end={count ? <Count n={count} /> : x.kind === 'follow' && !many ? <FollowButton person={{ username: '', ...x.person, following: x.following }} back pill /> : x.cover ? <Image source={{ uri: x.cover }} style={{ width: 52, height: 66, borderRadius: 13, backgroundColor: colors.raised }} contentFit="cover" /> : null} />
  );
}

/** The whole of it, with a row of kinds over it. */
export function ActivityRows({ start = 'all', again }: { start?: Filter; /** Another number: read once more (a pull down). */ again?: number }) {
  const { t, colors, rtl } = useSettings(); const { token } = useAccount();
  const [items, setItems] = useState<Item[] | null>(() => peek<Happened>(ACTIVITY, token)?.items || null);
  const [filter, setFilter] = useState<Filter>(start); const [failed, setFailed] = useState(false);
  const [seenAt, setSeenAt] = useState<string | null | undefined>(undefined); const [requests, setRequests] = useState<Requests>({ count: 0, faces: [] });
  const load = () => api<Happened>(ACTIVITY, { token }).then((r) => { setItems(r.items); setSeenAt((x) => (x === undefined ? r.seenAt || null : x)); setRequests(r.requests || { count: 0, faces: [] }); setFailed(false); activitySeen(token); }).catch(() => setFailed(true));
  useEffect(() => { load(); }, [token, again]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new like, comment or follower shows here the moment it happens.
  useFresh(load, { mine: false });
  const KINDS: Record<Filter, Item['kind'][] | null> = { all: null, follow: ['follow'], like: ['like', 'save', 'commentLike', 'likeRepost'], comment: ['comment', 'reply'], mention: ['mention'] };
  const rows = grouped((items || []).filter((x) => !KINDS[filter] || KINDS[filter]!.includes(x.kind)));
  return (
    <View>
      <Pills<Filter> small pad={16} style={{ marginHorizontal: -16, marginBottom: 6 }} value={filter} onPick={setFilter} items={[{ key: 'all', label: t('all') }, { key: 'follow', label: t('newFollowersWord') }, { key: 'like', label: t('likesAndSaves') }, { key: 'comment', label: t('comments') }, { key: 'mention', label: t('mentionsWord') }]} />
      {filter === 'comment' ? <InboxRow face={<RoundIcon icon="chatbubbles-outline" />} title={t('commentsInbox')} line="" onPress={() => router.push('/wave-comments-inbox' as any)} end={<Icon name="w-next-b" flip size={17} color={colors.muted} />} /> : null}
      {requests.count && (filter === 'all' || filter === 'follow') ? <InboxRow face={requests.faces.length ? <GroupFace faces={requests.faces} size={FACE} /> : <RoundIcon icon="person-add" />} title={t('followRequests')} line={requests.faces.map((f) => apart(f.name)).join('، ') + (requests.count > requests.faces.length ? ` +${requests.count - requests.faces.length}` : '')} bold end={<Count n={requests.count} />} onPress={() => router.push('/wave-requests')} /> : null}
      {!items && failed ? <LoadFailed again={load} /> : !items ? <InboxShapes /> : !rows.length ? <Empty icon={filter === 'follow' ? 'people-outline' : 'heart-outline'} title={t('noActivity')} /> : rows.map((x, i) => (
        <View key={x.kind + x.person.id + ':' + (x.waveId || 0) + x.at}>
          {i === 0 || sectionOf(rows[i - 1].at) !== sectionOf(x.at) ? <T weight="bold" size={18} style={{ marginTop: i ? 14 : 8, marginBottom: 4, textAlign: rtl ? 'right' : 'left' }}>{t(sectionOf(x.at) as any)}</T> : null}
          <HappenedRow x={x} fresh={Boolean(seenAt && x.at > seenAt)} />
        </View>
      ))}
      {items ? <SuggestedRows /> : null}
    </View>
  );
}
