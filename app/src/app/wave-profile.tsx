// A Waves profile, like TikTok's: a background picture on top, the name big with @username under it,
// Following / Followers / Likes in a row, the picture on the right (with + on your own), Add bio /
// Follow and Message, the bio and links, then tabs: Waves, Private (yours), Reposts, Saved (yours)
// and Liked (yours, or theirs when they show it).
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, RefreshControl, ScrollView, Share, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { WaveTiles } from '../components/WaveGrid';
import { useAccount } from '../lib/account';
import { followPerson } from '../lib/people';
import { API_BASE, api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { short, type Wave, type WaveAuthor } from '../lib/waves';
import { StoryRing } from '../components/StoryTray';
import { handStories, storiesOf, type StoryGroup } from '../lib/stories';
import { listDrafts } from '../lib/waveDraft';
import { startWave } from '../lib/waveDraft';
import { PullSpinner, usePullToRefresh } from '../components/PullSpinner';
import { StoryHighlights } from '../components/StoryHighlights';

type Profile = {
  author: WaveAuthor & { bio?: string }; mine: boolean; stats: { following: number; followers: number; likes: number };
  waves: Wave[]; privateWaves?: Wave[]; reposts?: Wave[]; saved?: Wave[]; liked: Wave[];
  showLiked?: boolean; locked?: boolean; private?: boolean; background?: string; links?: string[];
  /** Blocked either way; youBlocked when it was you (then you can unblock). */
  blocked?: boolean; youBlocked?: boolean;
};
type Tab = 'waves' | 'private' | 'reposts' | 'saved' | 'liked';

export default function WaveProfile() {
  const { kind, id } = useLocalSearchParams<{ kind?: string; id: string }>();
  const which = kind === 'artist' ? 'artist' : 'person';
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const path = `/api/app/w/profile/${which}/${Number(id)}`;
  const [data, setData] = useState<Profile | null>(peek<Profile>(path, account.token) || null);
  const [tab, setTab] = useState<Tab>('waves');
  const [busy, setBusy] = useState(false);
  const load = () => api<Profile>(path, { token: account.token }).then(setData).catch(() => {});
  useEffect(() => { load(); }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // Their stories: a ring around the picture, tap to watch (like Instagram).
  const [stories, setStories] = useState<StoryGroup[]>([]);
  useEffect(() => { if (account.token && id) storiesOf(which, Number(id), account.token).then(setStories); }, [which, id, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // Yours: drafts on this phone and waves waiting for their time, like TikTok's Drafts tile.
  const [waiting, setWaiting] = useState({ drafts: 0, scheduled: 0 });
  useEffect(() => {
    if (!data?.mine) return;
    listDrafts().then((d) => setWaiting((w) => ({ ...w, drafts: d.length }))).catch(() => {});
    api<{ waves: unknown[] }>('/api/app/w/scheduled', { token: account.token }).then((r) => setWaiting((w) => ({ ...w, scheduled: r.waves.length }))).catch(() => {});
  }, [data?.mine, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const watchStories = () => { if (!stories.length) return; handStories(stories); router.push({ pathname: '/story', params: { key: stories[0].key, from: 'profile' } }); };

  const a = data?.author;
  const follow = async () => {
    if (!data || !a) return;
    if (!account.token) { router.push('/account'); return; }
    const on = !a.following;
    setData({ ...data, author: { ...a, following: on }, stats: { ...data.stats, followers: Math.max(0, data.stats.followers + (on ? 1 : -1)) } });
    try {
      if (a.artistId) { if (account.isFollowing(a.artistId) !== on) await account.toggleFollow(a.artistId); }
      else await followPerson(a.id, on, account.token);
    } catch { load(); }
  };
  const share = () => {
    const link = a?.artistId ? `${API_BASE}/a/${a.artistId}` : `${API_BASE}/u/${a?.id}`;
    Share.share({ message: (a?.name || '') + '\n' + link, url: link }).catch(() => {});
  };
  // Someone else's profile, like TikTok's "…": share, block (or unblock) and report.
  const block = (on: boolean) => {
    if (!a?.id || !account.token) { router.push('/account'); return; }
    const go = () => api(`/api/app/s/messages/${a.id}/block`, { method: on ? 'POST' : 'DELETE', token: account.token }).then(load).catch(() => Alert.alert(t('somethingWrong')));
    if (!on) { go(); return; }
    Alert.alert(t('blockConfirmName').replace('{name}', a.name), t('blockHint'), [{ text: t('cancel'), style: 'cancel' }, { text: t('blockWord'), style: 'destructive', onPress: go }]);
  };
  const reportUser = () => {
    if (!a?.id || !account.token) { router.push('/account'); return; }
    const send = (reason: string) => api(`/api/app/s/messages/${a.id}/report`, { method: 'POST', body: { reasons: [reason] }, token: account.token }).then(() => Alert.alert(t('reportSent'))).catch(() => {});
    Alert.alert(t('reportAccount'), '', [
      { text: t('reportSpam'), onPress: () => send('spam') }, { text: t('reportAbuse'), onPress: () => send('abuse') },
      { text: t('reportNudity'), onPress: () => send('nudity') }, { text: t('reportOther'), onPress: () => send('other') },
      { text: t('cancel'), style: 'cancel' },
    ]);
  };
  const moreMenu = () => Alert.alert(a?.name || '', '', [
    { text: t('share'), onPress: share },
    { text: data?.youBlocked ? t('unblockWord') : t('blockWord'), style: data?.youBlocked ? 'default' : 'destructive', onPress: () => block(!data?.youBlocked) },
    { text: t('reportAccount'), onPress: reportUser },
    { text: t('cancel'), style: 'cancel' },
  ]);
  const stat = (n: number, label: string, onPress?: () => void) => (
    <Press onPress={onPress} disabled={!onPress} style={{ gap: 2 }}>
      <T weight="bold" size={19}>{short(n)}</T>
      <T muted size={14}>{label}</T>
    </Press>
  );
  const tabs: [Tab, any][] = [
    ['waves', 'grid-outline'],
    ...(data?.mine ? [['private', 'lock-closed-outline'] as [Tab, any]] : []),
    ['reposts', 'repeat-outline'],
    ...(data?.mine ? [['saved', 'bookmark-outline'] as [Tab, any]] : []),
    ...(data?.showLiked ? [['liked', 'heart-outline'] as [Tab, any]] : []),
  ];
  const list = (tab === 'liked' ? data?.liked : tab === 'private' ? data?.privateWaves : tab === 'reposts' ? data?.reposts : tab === 'saved' ? data?.saved : data?.waves) || [];
  const listKey = tab === 'liked' ? 'liked' : tab === 'saved' ? 'saved' : tab === 'waves' ? (a?.artistId ? `artist:${a.artistId}` : `person:${a?.id}`) : '';
  const empty = tab === 'waves' ? (data?.mine ? t('shareYourDay') : t('noWavesTheirs')) : tab === 'private' ? t('noPrivateWaves') : tab === 'reposts' ? t('noReposts') : tab === 'saved' ? t('noSavedWaves') : t('noLikedWaves');
  const top = insets.top + 6;
  const pulled = useSharedValue(0);
  const pull = usePullToRefresh(() => load());
  const onScroll = useAnimatedScrollHandler({ onScroll: (e) => { pulled.value = e.contentOffset.y; pull.onScroll(e.contentOffset.y); }, onEndDrag: (e) => { pull.onEnd(e.contentOffset.y); } });
  // The background sits behind the page: it scrolls with it and stretches when pulled down, so there is
  // no empty gap and the system's refresh spinner shows on top of it, like every other app.
  const BG = top + 150;
  const back = useAnimatedStyle(() => { const v = pulled.value - pull.hold.value; return (v < 0 ? { height: BG - v, transform: [{ translateY: 0 }] } : { height: BG, transform: [{ translateY: -v }] }) as any; });
  // Still loading: a spinner, not an empty profile with a Follow button.
  if (!data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.muted} />
        <View style={{ position: 'absolute', top: insets.top + 6, left: 12 }}>
          <GlassIcon icon="chevron-back" size={36} flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t('back')} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {data?.background ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' }, back]}>
          <Image source={{ uri: data.background }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          <LinearGradient colors={['rgba(0,0,0,0)', colors.bg]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 131 }} />
        </Animated.View>
      ) : null}
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} refreshControl={Platform.OS === 'android' ? <RefreshControl refreshing={busy} onRefresh={() => { setBusy(true); load().finally(() => setBusy(false)); }} /> : undefined} contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}>
        <Animated.View style={pull.spacer} />
        {/* Background picture, fading into the page; pulling down stretches it (no empty gap above), like TikTok. */}
        <View style={{ height: top + 60, marginBottom: -10 }} />
        <View style={{ flexDirection: dir, paddingHorizontal: 16, gap: 12, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>
              <T weight="bold" size={30} numberOfLines={2} style={{ flexShrink: 1 }}>{a?.name || ''}</T>
              {a?.verified ? <VerifiedBadge size={22} owner={a.owner} /> : null}
            </View>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
              {data?.private ? <Icon name="lock-closed" size={12} color={colors.muted} /> : null}
              {a?.username ? <T muted size={15}>@{a.username}</T> : null}
            </View>
            <View style={{ flexDirection: dir, gap: 26, marginTop: 14 }}>
              {stat(data?.stats.following || 0, t('followingTab'), a && a.id ? () => router.push({ pathname: '/people-list', params: { id: String(a.id), kind: 'following' } }) : undefined)}
              {stat(data?.stats.followers || 0, t('followers'), a && a.id ? () => router.push({ pathname: '/people-list', params: { id: String(a.id), kind: 'followers' } }) : undefined)}
              {stat(data?.stats.likes || 0, t('likesWord'))}
            </View>
          </View>
          <View>
            {stories.length ? (
              <Press onPress={watchStories} scaleTo={0.96} accessibilityLabel={t('yourStory')}><StoryRing uri={a?.avatar || undefined} name={a?.name || ''} size={120} fresh={!stories[0].allSeen} close={stories[0].closeFriends} /></Press>
            ) : <Avatar name={a?.name || ''} uri={a?.avatar || undefined} size={116} />}
            {data?.mine ? (
              <Press onPress={() => startWave(router.push)} style={{ position: 'absolute', right: 0, bottom: 4, width: 32, height: 32, borderRadius: 16, backgroundColor: '#20b8f0', borderWidth: 3, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="add" size={18} color="#fff" />
              </Press>
            ) : null}
          </View>
        </View>

        {a?.bio ? <T size={14} style={{ paddingHorizontal: 16, marginTop: 14, writingDirection: 'auto' as any }}>{a.bio}</T> : null}
        {(data?.links || []).map((l) => (
          <Press key={l} onPress={() => Linking.openURL(l).catch(() => {})} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 16, marginTop: 6 }}>
            <Icon name="link-outline" size={14} /><T weight="bold" size={13} numberOfLines={1}>{l.replace(/^https?:\/\//, '')}</T>
          </Press>
        ))}

        <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 16, marginTop: 16 }}>
          {data?.mine ? (
            <>
              {!a?.bio ? (
                <Press onPress={() => router.push('/wave-edit-profile')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 40, borderRadius: 20, backgroundColor: colors.raised }}>
                  <Icon name="add" size={18} /><T weight="bold" size={14}>{t('addBio')}</T>
                </Press>
              ) : null}
              {/* Your story archive (only you see it). */}
              <Press onPress={() => router.push('/story-archive')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 40, borderRadius: 20, backgroundColor: colors.raised }} accessibilityLabel={t('storyArchive')}>
                <Icon name="time-outline" size={17} /><T weight="bold" size={14}>{t('archiveWord')}</T>
              </Press>
            </>
          ) : data?.blocked ? (
            // Blocked: no follow or message; the one who blocked can unblock here.
            data.youBlocked ? (
              <Press onPress={() => block(false)} style={{ flex: 1, height: 42, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={15}>{t('unblockWord')}</T>
              </Press>
            ) : null
          ) : (
            <>
              <Press onPress={follow} style={{ flex: 1, height: 42, borderRadius: 6, backgroundColor: a?.following ? colors.raised : '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={15} style={{ color: a?.following ? colors.text : '#fff' }}>{a?.following ? t('followingBtn') : t('followBtn')}</T>
              </Press>
              {a?.id ? (
                <Press onPress={() => router.push({ pathname: '/chat', params: { id: String(a.id) } })} style={{ flex: 1, height: 42, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                  <T weight="bold" size={15}>{t('message')}</T>
                </Press>
              ) : null}
              <Press onPress={() => (a?.artistId ? router.push({ pathname: '/artist', params: { id: String(a.artistId) } }) : router.push({ pathname: '/person', params: { id: String(a?.id) } }))} style={{ width: 42, height: 42, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="musical-notes-outline" size={19} />
              </Press>
            </>
          )}
        </View>

        {/* Highlights: stories kept on the profile. */}
        {id ? <View style={{ marginTop: 8 }}><StoryHighlights kind={which} id={Number(id)} mine={Boolean(data?.mine)} /></View> : null}
        <View style={{ flexDirection: dir, marginTop: 10, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
          {tabs.map(([k, icon]) => (
            <Press key={k} onPress={() => setTab(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: tab === k ? colors.text : 'transparent' }}>
              <Icon name={icon} size={22} color={tab === k ? colors.text : colors.muted} />
            </Press>
          ))}
        </View>
        {data?.blocked ? (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 40, paddingHorizontal: 40 }}>
            <Icon name="ban-outline" size={40} color={colors.muted} />
            <T weight="bold" size={16} style={{ textAlign: 'center' }}>{data.youBlocked ? t('youBlockedThem') : t('accountUnavailable')}</T>
          </View>
        ) : data?.locked ? (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 40, paddingHorizontal: 40 }}>
            <Icon name="lock-closed-outline" size={40} color={colors.muted} />
            <T weight="bold" size={16}>{t('privateAccountTitle')}</T>
            <T muted size={13} style={{ textAlign: 'center' }}>{t('privateAccountFollow')}</T>
          </View>
        ) : list.length || (data?.mine && tab === 'waves' && (waiting.drafts || waiting.scheduled)) ? (
          <>
            {data?.mine && tab === 'waves' && (waiting.drafts || waiting.scheduled) ? (
              <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 12, paddingVertical: 10 }}>
                {waiting.drafts ? (
                  <Press onPress={() => router.push({ pathname: '/wave-gallery', params: { tab: 'drafts' } })} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: colors.raised }}>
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
            {list.length ? <WaveTiles waves={list} list={listKey} width={width} /> : null}
          </>
        ) : data ? (
          <View style={{ alignItems: 'center', gap: 14, paddingTop: 50 }}>
            <Icon name="images-outline" size={44} color={colors.muted} />
            <T weight="bold" size={17}>{empty}</T>
            {data.mine && tab === 'waves' ? (
              <Press onPress={() => startWave(router.push)} style={{ paddingHorizontal: 34, height: 44, borderRadius: 22, backgroundColor: '#fe2c55', justifyContent: 'center' }}>
                <T weight="bold" style={{ color: '#fff' }}>{t('upload')}</T>
              </Press>
            ) : null}
          </View>
        ) : null}
      </Animated.ScrollView>
      <PullSpinner y={pulled} hold={pull.hold} busy={pull.busy} refreshing={pull.refreshing} top={top + 42} light={Boolean(data?.background)} />
      {/* Top buttons over the background. */}
      <View style={{ position: 'absolute', top, left: 12, right: 12, flexDirection: dir, alignItems: 'center', gap: 6 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} size={36} label={t('back')} />
        {data?.mine ? <GlassIcon icon="pencil" onPress={() => router.push('/wave-edit-profile')} size={36} label={t('editProfile')} /> : null}
        <View style={{ flex: 1 }} />
        {data?.mine ? (
          <>
            <GlassIcon icon="notifications-outline" onPress={() => router.push('/wave-activity')} size={36} label={t('activity')} />
            <GlassIcon icon="person-add-outline" onPress={() => router.push('/wave-search')} size={36} label={t('findPeople')} />
            <GlassIcon icon="menu" onPress={() => router.push('/wave-settings')} size={36} label={t('privacyTitle')} />
          </>
        ) : (
          <>
            <GlassIcon icon="share-outline" onPress={share} size={36} label={t('share')} />
            {a?.id ? <GlassIcon icon="ellipsis-horizontal" onPress={moreMenu} size={36} label={t('moreOptions')} /> : null}
          </>
        )}
      </View>
    </View>
  );
}
