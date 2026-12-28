// Another listener's profile, opened from search: their picture (a GIF moves), name, blue badge,
// and the playlists they chose to show on their profile.
import { useMark } from '../components/VerifiedSheet';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { FaceCounts, faceTop, MyButtons, Pill, sharePerson } from '../components/FaceTop';
import { PartTitle, PlaceRow, SIDE } from '../components/MusicParts';
import { Page } from '../components/Page';
import { PlaylistArt } from '../components/PlaylistArt';
import { TrackRow } from '../components/TrackRow';
import { ProfileExtras, useProfileExtra } from '../components/ProfileExtras';
import { useTrackMenu } from '../components/TrackMenu';
import { HandleLine, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { api, peek } from '../lib/api';
import { useAccount } from '../lib/account';
import { followPerson, followsPerson, usePeopleFollows } from '../lib/people';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';

type Person = { id: number; name: string; username?: string; avatar: string; verified: boolean; labels?: string[]; followers?: number; following?: number; isFollowing?: boolean; uploadsPage?: number };
type List = { id: number; name: string; items: number[] };

export default function PersonScreen() {
  usePeopleFollows();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
  const account = useAccount();
  const x = useProfileExtra(Number(id) || 0);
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

  const songsOf = (list: List) => list.items.map((x) => catalog.byId(x)).filter((x): x is Track => Boolean(x));

  const mark = useMark(); const mine = Boolean(person && Number(account.listener?.id) === Number(person.id));
  const badge = (size: number) => (person?.verified ? <Press onPress={() => mark.open(person.id)} hitSlop={10} scaleTo={0.9}><VerifiedBadge tone={person.verified} size={size} /></Press> : null);
  const follow = async () => {
    if (!person) return;
    const on = !followsPerson(person.id, person.isFollowing);
    setPerson({ ...person, isFollowing: on, followers: Math.max(0, (person.followers || 0) + (on ? 1 : -1)) });
    try { await followPerson(person.id, on, account.token); }
    catch { setPerson((p) => (p ? { ...p, isFollowing: !on, followers: Math.max(0, (p.followers || 0) + (on ? -1 : 1)) } : p)); }
  };
  const followed = Boolean(person && followsPerson(person.id, person.isFollowing));

  return (
    <Page inTabs={false} wave={faceTop({
      name: person?.name || '', picture: person?.avatar, badge: badge(24), smallBadge: badge(18), bio: person ? x.bio : '', city: person ? x.city : '',
      handle: person ? <HandleLine username={person.username} labels={person.labels} size={14.5} of={person} /> : null,
      counts: person ? <FaceCounts id={person.id} followers={person.followers || 0} following={person.following || 0} /> : null,
      buttons: !person || !account.listener ? null : mine ? <MyButtons onEdit={() => router.push('/edit-profile')} onShare={() => sharePerson(person.id, person.name)} /> : (
        <>
          <Pill full={!followed} words={followed ? t('following') : t('followArtist')} onPress={follow} />
          <Pill words={t('message')} onPress={() => router.push({ pathname: '/chat', params: { id: String(person.id) } })} />
          <Pill icon="git-merge-outline" words={t('blendWord')} onPress={() => router.push({ pathname: '/blend' as any, params: { id: String(person.id) } })} />
        </>
      ),
    })}>
      <View style={{ height: 15 }} />
      {!person && !failed ? <ActivityIndicator style={{ marginTop: 30 }} color={colors.muted} /> : null}
      {failed ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('accountGone')}</T> : null}
      {person ? <ProfileExtras personId={person.id} pageId={person.uploadsPage || 0} name={person.name} x={x} mine={mine} /> : null}
      {person ? (
        <View>
          <PartTitle title={t('publicPlaylists')} />
          <View style={{ height: 6 }} />
          {!lists.length ? <T muted size={14} style={{ paddingHorizontal: SIDE }}>{t('noPublicPlaylists')}</T> : null}
          {lists.map((list) => {
            const songs = songsOf(list);
            const shown = open === list.id;
            return (
              <View key={list.id}>
                <PlaceRow art={<PlaylistArt items={list.items} size={60} radius={16} />} title={list.name} under={t('songsCount', { n: songs.length })} onPress={() => router.push({ pathname: '/list/[id]', params: { id: String(list.id) } })} end={(
                  <>
                    {songs.length ? (
                      <Press haptic onPress={() => player.playList(songs)} hitSlop={8} scaleTo={0.85} accessibilityLabel={t('play')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name="play" size={20} color={colors.solidText} />
                      </Press>
                    ) : null}
                    <Press onPress={() => setOpen(shown ? null : list.id)} hitSlop={12} accessibilityLabel={t('songs')}><Icon name={shown ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} /></Press>
                  </>
                )} />
                {shown ? songs.map((track) => <TrackRow key={track.id} track={track} list={songs} onMenu={menu.open} />) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      {mark.sheet}
    </Page>
  );
}
