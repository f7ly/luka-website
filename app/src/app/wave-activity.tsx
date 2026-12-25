// Waves activity, like TikTok's inbox: who liked or commented on your waves, replied to you,
// or mentioned you, with what matters most first; a tap on the title picks one kind. New followers sit beside it.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Press, T, VerifiedBadge } from '../components/ui';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Empty } from '../components/Empty';
import { GroupFace } from '../components/GroupFace';
import { Count, InboxRow, InboxShapes, RoundIcon } from '../components/InboxRow';
import { StoryRing } from '../components/StoryTray';
import { useStories } from '../lib/stories';
import { apart } from '../lib/words';
import { LoadFailed } from '../components/LoadFailed';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { FollowButton, SuggestedRows } from '../components/SuggestedPeople';
import { activitySeen } from '../lib/waves';
import { Icon } from '../components/ui';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';

type Item = { kind: 'like' | 'comment' | 'reply' | 'mention' | 'follow' | 'commentLike' | 'repost' | 'save' | 'likeRepost'; /** You follow them. */ known?: boolean; commentId?: number; /** Said under a repost, not in the comments. */ repost?: boolean; at: string; person: { id: number; artistId?: number; name: string; avatar: string; verified: boolean; owner?: boolean }; waveId?: number; cover?: string; text?: string; following?: boolean };
type Filter = 'all' | 'like' | 'comment' | 'mention' | 'follow';
const FEW = 6;
type Requests = { count: number; faces: { id: number; name: string; avatar: string }[] };
// Likes on the same wave become one line, like TikTok: "Sara and 12 others liked your wave", with the
// two newest faces. The list is cut into Today, This week and Earlier.
type Row = Item & { others: Item['person'][] };
function grouped(list: Item[]): Row[] {
  const out: Row[] = [];
  const likes = new Map<number, Row>();
  for (const x of list) {
    if (x.kind === 'like' && x.waveId) {
      const had = likes.get(x.waveId);
      if (had) { if (!had.others.some((p) => p.id === x.person.id) && had.person.id !== x.person.id) had.others.push(x.person); continue; }
      const row = { ...x, others: [] };
      likes.set(x.waveId, row);
      out.push(row);
    } else out.push({ ...x, others: [] });
  }
  return out;
}
const sectionOf = (at: string) => {
  const hours = (Date.now() - new Date(at).getTime()) / 36e5;
  return hours < 24 ? 'todayWord' : hours < 24 * 7 ? 'thisWeekWord' : 'earlierWord';
};

export default function WaveActivity() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [items, setItems] = useState<Item[] | null>(peek<{ items: Item[] }>('/api/app/w/activity', account.token)?.items || null);
  const [filter, setFilter] = useState<Filter>(useLocalSearchParams<{ only?: Filter }>().only || 'all');
  // New since you last looked: marked, until you leave this page.
  const [seenAt, setSeenAt] = useState<string | null | undefined>(undefined);
  const [requests, setRequests] = useState<Requests>({ count: 0, faces: [] });
  const [busy, setBusy] = useState(false); const stories = useStories();
  const [failed, setFailed] = useState(false);
  const load = () => api<{ items: Item[]; seenAt?: string | null; requests?: Requests }>('/api/app/w/activity', { token: account.token }).then((r) => { setItems(r.items); setSeenAt((x) => (x === undefined ? r.seenAt || null : x)); setRequests(r.requests || { count: 0, faces: [] }); activitySeen(account.token); }).then(() => setFailed(false)).catch(() => setFailed(true));
  useEffect(() => { load(); }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new like, comment or follower shows here the moment it happens.
  useFresh(load, { mine: false });
  const all = items || [];
  const shown = grouped(all.filter((x) => (filter === 'follow' ? x.kind === 'follow' : filter === 'like' ? ['like', 'save', 'commentLike', 'likeRepost'].includes(x.kind) : filter === 'comment' ? x.kind === 'comment' || x.kind === 'reply' : filter === 'mention' ? x.kind === 'mention' : true)));
  // The few that matter most, first: what's new, from people you follow, and words over likes. The rest behind View all.
  const [open, setOpen] = useState(false); const [picking, setPicking] = useState(false);
  const weight = (x: Row) => (seenAt && x.at > seenAt ? 4 : 0) + (x.known ? 2 : 0) + (['comment', 'reply', 'mention'].includes(x.kind) ? 1 : 0);
  const few = filter === 'all' && !open && shown.length > FEW;
  const week = Date.now() - 7 * 864e5;
  const rows = few ? shown.map((x, i) => ({ x, i, w: Date.parse(x.at) > week ? weight(x) : -1 })).sort((a, b) => b.w - a.w || a.i - b.i).slice(0, FEW).map((r) => r.x) : shown;
  const line = (x: Row) => t(({ commentLike: 'likedYourComment', repost: 'repostedYourWave', save: 'savedYourWave', likeRepost: 'likedYourRepost', like: x.others.length ? 'likedYourWaveMany' : 'likedYourWave', comment: 'commentedOnWave', reply: 'repliedToYou', mention: 'mentionedYou', follow: 'startedFollowing' } as const)[x.kind]);
  const openPerson = (p: Item['person']) => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } });
  const kinds: [Filter, string, any][] = [['all', t('activity'), 'chatbox-ellipses'], ['like', t('likesAndSaves'), 'heart'], ['comment', t('comments'), 'chatbubble-ellipses'], ['mention', t('mentionsWord'), 'at']];
  const people = filter === 'follow';
  const last = useRef<Filter>('all'); if (!people) last.current = filter;
  const named = kinds.find(([k]) => k === last.current)![1];
  const side = { textAlign: rtl ? 'right' as const : 'left' as const, writingDirection: rtl ? 'rtl' as const : 'ltr' as const };
  const under = (on: boolean) => <View style={{ height: 2.5, width: 24, borderRadius: 2, marginTop: 7, backgroundColor: on ? colors.solid : 'transparent' }} />;
  const face = (p: Item['person']) => {
    const story = stories.find((g) => !g.mine && g.owner.id === p.id);
    return story ? <Press onPress={() => router.push({ pathname: '/story', params: { key: story.key } })} style={{ margin: -4 }}><StoryRing uri={p.avatar || undefined} name={p.name} size={64} fresh={!story.allSeen} close={story.closeFriends} /></Press>
      : <Press onPress={() => openPerson(p)}><Avatar name={p.name} uri={p.avatar || undefined} size={56} /></Press>;
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: dir, zIndex: 3, backgroundColor: picking ? colors.surface : colors.bg }}>
        <Press onPress={() => (router.canGoBack() ? router.back() : router.replace('/waves' as any))} hitSlop={12} accessibilityLabel={t('back')} style={{ width: 32, height: 34, justifyContent: 'center', alignItems: rtl ? 'flex-end' : 'flex-start' }}><Icon name="chevron-back" flip size={26} /></Press>
        <View style={{ flex: 1, flexDirection: dir, justifyContent: 'space-evenly' }}>
          <Press onPress={() => (people ? setFilter(last.current) : setPicking((x) => !x))} accessibilityState={{ selected: !people, expanded: picking }} style={{ alignItems: 'center', paddingTop: 5 }}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={17} muted={people} numberOfLines={1}>{named}</T><Icon name={picking ? 'caret-up' : 'caret-down'} size={10} color={people ? colors.muted : colors.text} /></View>{under(!people)}
          </Press>
          <Press onPress={() => { setPicking(false); setFilter('follow'); }} accessibilityState={{ selected: people }} style={{ alignItems: 'center', paddingTop: 5 }}><T weight="bold" size={17} muted={!people}>{t('newFollowersWord')}</T>{under(people)}</Press>
        </View>
        <View style={{ width: 32, height: 34, justifyContent: 'center', alignItems: 'center' }}>{filter === 'comment' ? <Press onPress={() => router.push('/wave-comments-inbox' as any)} hitSlop={12} accessibilityLabel={t('commentsInbox')}><Icon name="chatbubbles-outline" size={23} /></Press> : null}</View>
      </View>
      <View style={{ flex: 1 }}>
      <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl tintColor={colors.text} refreshing={busy} onRefresh={() => { setBusy(true); load().finally(() => setBusy(false)); }} />} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 60 }}>
        {requests.count && (filter === 'all' || people) ? <InboxRow face={<RoundIcon icon="person-add" color="#4b4d58" />} title={t('followRequests')} line={requests.faces.map((f) => apart(f.name)).join('، ') + (requests.count > requests.faces.length ? ` +${requests.count - requests.faces.length}` : '')} bold end={<Count n={requests.count} />} onPress={() => router.push('/wave-requests')} /> : null}
        {few ? <T muted size={14} style={{ marginTop: 6, marginBottom: 4 }}>{t('priorityWord')}</T> : null}
        {!items && failed ? <LoadFailed again={load} /> : !items ? <InboxShapes /> : !shown.length ? <Empty icon={people ? 'people-outline' : 'flash-outline'} title={t('noActivity')} /> : rows.map((x, i) => (
          <View key={x.kind + x.person.id + ':' + (x.waveId || 0) + x.at}>
          {!few && (i === 0 || sectionOf(rows[i - 1].at) !== sectionOf(x.at)) ? <T muted size={14} style={{ marginTop: i ? 14 : 6, marginBottom: 4 }}>{t(sectionOf(x.at) as any)}</T> : null}
          <Press onPress={() => (x.waveId ? router.push({ pathname: '/wave', params: { id: String(x.waveId), ...(x.repost ? { reposts: '1' } : x.commentId ? { comment: String(x.commentId) } : {}) } }) : openPerson(x.person))} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 12, minHeight: 75, paddingVertical: 6 }}>
            {seenAt && x.at > seenAt ? <View style={{ position: 'absolute', [rtl ? 'right' : 'left']: -11, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /> : null}
            {x.others.length ? <Press onPress={() => openPerson(x.person)}><GroupFace faces={[x.others[0], x.person]} size={56} /></Press> : face(x.person)}
            <T size={15.5} numberOfLines={3} style={{ flex: 1, lineHeight: 21, ...side }}>
              <T weight="bold" size={15.5}>{x.others.length === 1 ? t('twoPeople', { a: apart(x.person.name), b: apart(x.others[0].name) }) : x.others.length > 1 ? t('andOthers', { a: apart(x.person.name), n: x.others.length }) : apart(x.person.name)}</T>
              {x.person.verified && !x.others.length ? <T size={15.5}> <VerifiedBadge of={x.person} tone={x.person.verified} size={13} owner={x.person.owner} /></T> : null}
              {' ' + line(x) + (x.text ? ': ' + apart(x.text) : '') + ' '}<T muted size={14}>{apart(ago(x.at))}</T>
            </T>
            {x.kind === 'follow' ? <FollowButton person={{ username: '', ...x.person, following: x.following }} back pill />
              : x.cover ? <Image source={{ uri: x.cover }} style={{ width: 56, height: 56, borderRadius: 10, backgroundColor: colors.raised }} contentFit="cover" /> : null}
          </Press>
          </View>
        ))}
        {few ? <Press onPress={() => setOpen(true)} style={{ flexDirection: dir, alignSelf: 'center', alignItems: 'center', gap: 6, paddingVertical: 14, paddingHorizontal: 20 }}><T muted weight="medium" size={14.5}>{t('viewAll')}</T><Icon name="chevron-down" size={16} color={colors.muted} /></Press> : null}
        {items ? <SuggestedRows /> : null}
      </ScrollView>
      {picking ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' }}><Pressable style={{ flex: 1 }} onPress={() => setPicking(false)} accessibilityLabel={t('closeWord')} /></Animated.View>
          <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} style={{ backgroundColor: colors.surface, paddingVertical: 10, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 }}>
            {kinds.map(([k, label, icon]) => (
              <Press key={k} onPress={() => { setFilter(k); setPicking(false); }} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 14, height: 48, paddingHorizontal: 17 }}>
                <Icon name={icon} size={19} /><T weight="medium" size={16} style={{ flex: 1 }}>{label}</T>{filter === k ? <Icon name="checkmark" size={23} color={colors.brandInk} /> : null}
              </Press>
            ))}
          </Animated.View>
        </View>
      ) : null}
      </View>
    </View>
  );
}
