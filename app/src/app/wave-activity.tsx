// Waves activity, like TikTok's inbox: who liked or commented on your waves, replied to you,
// mentioned you, or followed you (with Follow back). Filters on top: All, Likes, Comments, Mentions, Followers.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Press, T, VerifiedBadge } from '../components/ui';
import { RowScroll } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { FollowButton, SuggestedPeople } from '../components/SuggestedPeople';
import { activitySeen } from '../lib/waves';
import { Icon } from '../components/ui';
import { onLive } from '../lib/live';
import { useSettings } from '../lib/settings';
import { ago , useUnread } from '../lib/social';

type Item = { kind: 'like' | 'comment' | 'reply' | 'mention' | 'follow' | 'commentLike' | 'repost'; commentId?: number; at: string; person: { id: number; artistId?: number; name: string; avatar: string; verified: boolean; owner?: boolean }; waveId?: number; cover?: string; text?: string; following?: boolean };
type Filter = 'all' | 'like' | 'comment' | 'mention' | 'follow' | 'repost';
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
  const [filter, setFilter] = useState<Filter>('all');
  // New since you last looked: marked, until you leave this page.
  const [seenAt, setSeenAt] = useState<string | null | undefined>(undefined);
  const [requests, setRequests] = useState<Requests>({ count: 0, faces: [] });
  const [busy, setBusy] = useState(false);
  const unread = Number(useUnread()) || 0;
  const load = () => api<{ items: Item[]; seenAt?: string | null; requests?: Requests }>('/api/app/w/activity', { token: account.token }).then((r) => { setItems(r.items); setSeenAt((x) => (x === undefined ? r.seenAt || null : x)); setRequests(r.requests || { count: 0, faces: [] }); activitySeen(account.token); }).catch(() => setItems((x) => x || []));
  useEffect(() => { load(); }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new like, comment or follower shows here the moment it happens.
  useEffect(() => onLive((note) => { if (note.t === 'alert') load(); }), [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = grouped((items || []).filter((x) => filter === 'all' || x.kind === filter || (filter === 'comment' && x.kind === 'reply') || (filter === 'like' && x.kind === 'commentLike')));
  const line = (x: Row) => x.kind === 'commentLike' ? t('likedYourComment') : x.kind === 'repost' ? t('repostedYourWave') : x.kind === 'like' ? t(x.others.length ? 'likedYourWaveMany' : 'likedYourWave') : x.kind === 'comment' ? t('commentedOnWave') : x.kind === 'reply' ? t('repliedToYou') : x.kind === 'mention' ? t('mentionedYou') : t('startedFollowing');
  const openPerson = (p: Item['person']) => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } });
  const filters: [Filter, string][] = [['all', t('allActivity')], ['like', t('likesWord')], ['comment', t('commentsWord')], ['mention', t('mentionsWord')], ['follow', t('followers')], ['repost', t('repostsWord')]];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('inboxWord')}</T>
        <GlassIcon icon="chatbubbles-outline" onPress={() => router.push('/wave-comments-inbox' as any)} label={t('commentsInbox')} />
      </View>
      <RowScroll style={{ flexGrow: 0, marginTop: 10 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 8, flexDirection: dir }}>
        {filters.map(([k, label]) => (
          <Press key={k} onPress={() => setFilter(k)} style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: filter === k ? colors.text : colors.raised, justifyContent: 'center' }}>
            <T weight="bold" size={13} style={{ color: filter === k ? colors.bg : colors.text }}>{label}</T>
          </Press>
        ))}
      </RowScroll>
      <ScrollView refreshControl={<RefreshControl tintColor={colors.text} refreshing={busy} onRefresh={() => { setBusy(true); load().finally(() => setBusy(false)); }} />} contentContainerStyle={{ padding: 16, gap: 4, paddingBottom: insets.bottom + 60 }}>
        {filter === 'all' ? (
          <Press onPress={() => router.push('/messages')} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 9 }}>
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' }}><Icon name="paper-plane" size={20} color={colors.bg} /></View>
            <T weight="bold" size={15} style={{ flex: 1 }}>{t('messages')}</T>
            {unread ? <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={12} style={{ color: '#fff' }}>{unread}</T></View> : null}
            <Icon name="chevron-forward" flip size={17} color={colors.muted} />
          </Press>
        ) : null}
        {requests.count && filter === 'all' ? (
          <Press onPress={() => router.push('/wave-requests')} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 9, marginBottom: 6 }}>
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}><Icon name="person-add" size={21} color="#fff" /></View>
            <View style={{ flex: 1, gap: 2 }}><T weight="bold" size={15}>{t('followRequests')}</T><T muted size={13} numberOfLines={1}>{requests.faces.map((f) => f.name).join('، ')}{requests.count > requests.faces.length ? ` +${requests.count - requests.faces.length}` : ''}</T></View>
            <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={12} style={{ color: '#fff' }}>{requests.count}</T></View>
            <Icon name="chevron-forward" flip size={17} color={colors.muted} />
          </Press>
        ) : null}
        {items && !shown.length ? <T muted style={{ textAlign: 'center', marginTop: 40 }}>{t('noActivity')}</T> : shown.map((x, i) => (
          <View key={i}>
          {i === 0 || sectionOf(shown[i - 1].at) !== sectionOf(x.at) ? <T weight="bold" size={15} style={{ marginTop: i ? 14 : 0, marginBottom: 4 }}>{t(sectionOf(x.at) as any)}</T> : null}
          <Press onPress={() => (x.waveId ? router.push({ pathname: '/wave', params: { id: String(x.waveId), ...(x.commentId ? { comment: String(x.commentId) } : {}) } }) : openPerson(x.person))} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 9 }}>
            {seenAt && x.at > seenAt ? <View style={{ position: 'absolute', [rtl ? 'right' : 'left']: -10, width: 6, height: 6, borderRadius: 3, backgroundColor: '#fe2c55' }} /> : null}
            {x.others.length ? (
              // Two faces, one over the other.
              <Press onPress={() => openPerson(x.person)} style={{ width: 46, height: 46 }}>
                <View style={{ position: 'absolute', top: 0, [rtl ? 'left' : 'right']: 0 }}><Avatar name={x.others[0].name} uri={x.others[0].avatar || undefined} size={32} /></View>
                <View style={{ position: 'absolute', bottom: 0, [rtl ? 'right' : 'left']: 0, borderRadius: 18, borderWidth: 2, borderColor: colors.bg }}><Avatar name={x.person.name} uri={x.person.avatar || undefined} size={32} /></View>
              </Press>
            ) : <Press onPress={() => openPerson(x.person)}><Avatar name={x.person.name} uri={x.person.avatar || undefined} size={46} /></Press>}
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
                <T weight="bold" size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{x.others.length === 1 ? t('twoPeople', { a: x.person.name, b: x.others[0].name }) : x.others.length > 1 ? t('andOthers', { a: x.person.name, n: x.others.length }) : x.person.name}</T>
                {x.person.verified && !x.others.length ? <VerifiedBadge size={12} owner={x.person.owner} /> : null}
              </View>
              <T muted size={13} numberOfLines={2}>{line(x)}{x.text ? ': ' + x.text : ''} · {ago(x.at)}</T>
            </View>
            {x.kind === 'follow' ? (
              <FollowButton person={{ username: '', ...x.person, following: x.following }} back />
            ) : x.cover ? <Image source={{ uri: x.cover }} style={{ width: 44, height: 58, borderRadius: 3 }} contentFit="cover" /> : null}
          </Press>
          </View>
        ))}
        {items ? <View style={{ marginHorizontal: -16 }}><SuggestedPeople /></View> : null}
      </ScrollView>
    </View>
  );
}
