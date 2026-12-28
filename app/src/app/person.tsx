// Another listener's profile, opened from search: their picture (a GIF moves), name, blue badge,
// and the playlists they chose to show on their profile.
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { goBack } from '../lib/goBack';
import { PageScroll } from '../lib/pageScroll';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaylistArt } from '../components/PlaylistArt';
import { TrackRow } from '../components/TrackRow';
import { ProfileExtras } from '../components/ProfileExtras';
import { useTrackMenu } from '../components/TrackMenu';
import { Avatar, Glass, HandleLine, Icon, PictureGlow, Press, T, useRow, VerifiedBadge, GlassIcon } from '../components/ui';
import { api, peek } from '../lib/api';
import { useAccount } from '../lib/account';
import { followPerson, followsPerson, usePeopleFollows } from '../lib/people';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';
import { ground } from '../lib/themes';

type Person = { id: number; name: string; username?: string; avatar: string; verified: boolean; labels?: string[]; followers?: number; following?: number; isFollowing?: boolean; uploadsPage?: number };
type List = { id: number; name: string; items: number[] };

export default function PersonScreen() {
  usePeopleFollows();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, rtl } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const account = useAccount();
  const seen = peek<{ person: Person; playlists: List[] }>(`/api/app/people/${Number(id)}`, account.token);
  const [person, setPerson] = useState<Person | null>(seen?.person || null);
  const [lists, setLists] = useState<List[]>(seen?.playlists || []);
  const [open, setOpen] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  const read = () => {
    api<{ person: Person; playlists: List[] }>(`/api/app/people/${Number(id)}`, { token: account.token })
      .then((data) => { setPerson(data.person); setLists(data.playlists || []); })
      .catch(() => setFailed((f) => f || !person));
  };
  useEffect(read, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(read);

  // Pulling down: the blurred picture at the top stretches up (no empty gap).
  const pull = useSharedValue(0);
  const onPull = useAnimatedScrollHandler((e) => { pull.value = e.contentOffset.y; });
  const songsOf = (list: List) => list.items.map((x) => catalog.byId(x)).filter((x): x is Track => Boolean(x));

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageScroll.Provider value={pull}>
      <Animated.ScrollView showsVerticalScrollIndicator={false} onScroll={onPull} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}>
        <LinearGradient colors={[ground(colors, '#3a3b40', '#d9d9de'), colors.bg]} style={{ paddingTop: insets.top + 56, paddingBottom: 22, alignItems: 'center', gap: 14 }}>
          <PictureGlow uri={person?.avatar} />
          {person ? <Avatar name={person.name} uri={person.avatar} size={150} /> : <View style={{ width: 150, height: 150 }} />}
          {person ? (
            <View style={[row, { gap: 5, paddingHorizontal: 24 }]}>
              <T weight="bold" size={28} numberOfLines={2} style={{ textAlign: 'center', flexShrink: 1 }}>{person.name}</T>
              {person.verified ? <VerifiedBadge tone={person.verified} size={20} /> : null}
            </View>
          ) : null}
          {person ? <View style={{ maxWidth: '100%', paddingHorizontal: 24 }}><HandleLine username={person.username} labels={person.labels} size={14} of={person} /></View> : null}
          {person ? (
            <View style={[row, { gap: 6, alignItems: 'center' }]}>
              <Press onPress={() => router.push({ pathname: '/people-list', params: { id: String(person.id), kind: 'followers' } })} hitSlop={6}>
                <T muted size={13}><T weight="bold" size={13}>{person.followers || 0}</T> {t('followers')}</T>
              </Press>
              <T muted size={13}>•</T>
              <Press onPress={() => router.push({ pathname: '/people-list', params: { id: String(person.id), kind: 'following' } })} hitSlop={6}>
                <T muted size={13}><T weight="bold" size={13}>{person.following || 0}</T> {t('followingList')}</T>
              </Press>
            </View>
          ) : null}
          {person && account.listener && account.listener.id !== person.id ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Press haptic scaleTo={0.94} onPress={async () => {
              const on = !followsPerson(person.id, person.isFollowing);
              setPerson({ ...person, isFollowing: on, followers: Math.max(0, (person.followers || 0) + (on ? 1 : -1)) });
              try { await followPerson(person.id, on, account.token); }
              catch { setPerson((p) => (p ? { ...p, isFollowing: !on, followers: Math.max(0, (p.followers || 0) + (on ? -1 : 1)) } : p)); }
            }} style={{ paddingHorizontal: 22, height: 34, borderRadius: 17, borderWidth: 1, borderColor: followsPerson(person.id, person.isFollowing) ? colors.faint : colors.text, justifyContent: 'center' }}>
              <T weight="bold" size={14}>{followsPerson(person.id, person.isFollowing) ? t('following') : t('followArtist')}</T>
            </Press>
              <GlassIcon icon="git-merge-outline" size={36} iconSize={17} onPress={() => router.push({ pathname: '/blend' as any, params: { id: String(person.id) } })} label={t('blendWord')} />
              <GlassIcon icon="paper-plane-outline" size={36} iconSize={17} onPress={() => router.push({ pathname: '/chat', params: { id: String(person.id) } })} label={t('message')} />
            </View>
          ) : null}
        </LinearGradient>

        {!person && !failed ? <ActivityIndicator style={{ marginTop: 30 }} color={colors.muted} /> : null}
        {failed ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('accountGone')}</T> : null}

        {person ? <ProfileExtras personId={person.id} pageId={person.uploadsPage || 0} mine={Number(account.listener?.id) === Number(person.id)} hasPhoto={Boolean(person.avatar)} hasUsername={Boolean(person.username)} /> : null}
        {person ? (
          <View style={{ paddingTop: 6 }}>
            <T weight="bold" size={20} style={{ paddingHorizontal: 16, marginBottom: 8 }}>{t('publicPlaylists')}</T>
            {!lists.length ? <T muted size={14} style={{ paddingHorizontal: 16 }}>{t('noPublicPlaylists')}</T> : null}
            {lists.map((list) => {
              const songs = songsOf(list);
              const shown = open === list.id;
              return (
                <View key={list.id}>
                  <Press onPress={() => router.push({ pathname: '/list/[id]', params: { id: String(list.id) } })} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 8 }]}>
                    <PlaylistArt items={list.items} size={56} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T weight="medium" size={16} numberOfLines={1}>{list.name}</T>
                      <T muted size={13}>{t('songsCount', { n: songs.length })}</T>
                    </View>
                    {songs.length ? (
                      <Press haptic onPress={() => player.playList(songs)} hitSlop={8} scaleTo={0.85}
                        style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name="play" size={20} color={colors.accentText} />
                      </Press>
                    ) : null}
                    <Icon name={shown ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
                  </Press>
                  {shown ? songs.map((track) => <TrackRow key={track.id} track={track} list={songs} onMenu={menu.open} />) : null}
                </View>
              );
            })}
          </View>
        ) : null}
      </Animated.ScrollView>
      </PageScroll.Provider>

      <Press onPress={() => goBack()} style={{ position: 'absolute', top: insets.top + 8, ...(rtl ? { right: 14 } : { left: 14 }) }} hitSlop={10} accessibilityLabel={t('back')}>
        <Glass radius={22} interactive style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" size={22} flip /></Glass>
      </Press>
    </View>
  );
}
