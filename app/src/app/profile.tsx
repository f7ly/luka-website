// The listener's own page: name, counts, edit and share, then their playlists.
import { router } from 'expo-router';
import { View } from 'react-native';
import { FaceCounts, faceTop, MyButtons, sharePerson } from '../components/FaceTop';
import { IconTile, PlaceRow } from '../components/MusicParts';
import { Page } from '../components/Page';
import { PlaylistArt } from '../components/PlaylistArt';
import { ProfileExtras, useProfileExtra } from '../components/ProfileExtras';
import { shareArtist } from '../components/ShareSheet';
import { HandleLine, Press, RowPlace, T, VerifiedBadge } from '../components/ui';
import { countsCache, preloadProfileCounts } from '../lib/profileCounts';
import { useAccount } from '../lib/account';
import { useEffect, useState } from 'react';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';

export default function Profile() {
  const { t } = useSettings();
  const account = useAccount();
  const me = account.listener;
  const onProfile = account.playlists.filter((x) => x.on_profile !== 0);
  // Followers and following, like Spotify (read again each time the page opens).
  // The last numbers show straight away; fresh ones replace them a moment later.
  const [counts, setCounts] = useState<{ followers: number; following: number; labels?: string[] } | null>(me ? countsCache.get(me.id) || null : null);
  useEffect(() => {
    if (!me) return;
    preloadProfileCounts(me.id).then((next) => { if (next) setCounts(next); });
  }, [me?.id, account.follows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(() => { if (me) preloadProfileCounts(me.id).then((next) => { if (next) setCounts(next); }); });
  const x = useProfileExtra(me?.id || 0);
  if (!me) { router.replace('/account'); return null; }
  // Using the app as the artist: the profile shows the artist's picture, name, @username and badge,
  // and Edit opens the artist's studio.
  const asArtist = Boolean(account.asArtist && me.artist);
  const face = asArtist && me.artist
    ? { name: me.artist.name, avatar: me.artist.avatar || undefined, username: me.artist.username, verified: me.artist.verified || me.artist.owner, owner: me.artist.owner }
    : { name: me.name, avatar: me.avatar, username: me.username, verified: me.verified, owner: false };
  const editPath = asArtist ? '/studio' : '/edit-profile';

  const badge = (size: number) => (face.verified ? <VerifiedBadge tone={face.verified} size={size} owner={face.owner} /> : null);

  return (
    <Page inTabs={false} wave={faceTop({
      name: face.name, picture: face.avatar, badge: badge(24), smallBadge: badge(18), bio: x.bio, city: x.city, onPicture: () => router.push(editPath),
      handle: <HandleLine username={face.username || undefined} labels={counts?.labels} size={14.5} of={{ id: me.id }} />,
      counts: <FaceCounts id={me.id} followers={counts?.followers ?? 0} following={counts?.following ?? 0} />,
      buttons: <MyButtons onEdit={() => router.push(editPath)} onShare={() => (asArtist && me.artist ? shareArtist(me.artist) : sharePerson(me.id, me.name))} />,
    })}>
      <View style={{ height: 15 }} />
      <ProfileExtras personId={me.id} pageId={Number(me.artist?.id || me.uploadsPage) || 0} name={face.name} x={x} mine />
      <PlaceRow art={<RowPlace high={60}><IconTile full icon="w-t-heart-on" size={60} radius={16} /></RowPlace>} title={t('liked')} under={t('songsCount', { n: account.likes.length })} onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: 'liked' } })}
        end={<Press onPress={() => router.push('/profile-playlists')} hitSlop={12}><T muted weight="semi" size={15}>{t('manage')}</T></Press>} />
      {onProfile.map((list) => (
        <PlaceRow key={list.id} art={<PlaylistArt items={list.items} size={60} radius={16} />} title={list.name} under={t('songsCount', { n: list.items.length })} onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: String(list.id) } })} />
      ))}
    </Page>
  );
}
