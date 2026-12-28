// The listener's own page: name, counts, edit and share, then their playlists.
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Platform, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { Page } from '../components/Page';
import { PlaylistArt } from '../components/PlaylistArt';
import { ProfileExtras } from '../components/ProfileExtras';
import { shareArtist } from '../components/ShareSheet';
import { Avatar, Glass, GlassIcon, HandleLine, Icon, PictureGlow, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { countsCache, preloadProfileCounts } from '../lib/profileCounts';
import { useAccount } from '../lib/account';
import { useEffect, useState } from 'react';
import { api, API_BASE } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';
import { ground } from '../lib/themes';

export default function Profile() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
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
  const [headHeight, setHeadHeight] = useState(0);
  if (!me) { router.replace('/account'); return null; }
  // Using the app as the artist: the profile shows the artist's picture, name, @username and badge,
  // and Edit opens the artist's studio.
  const asArtist = Boolean(account.asArtist && me.artist);
  const face = asArtist && me.artist
    ? { name: me.artist.name, avatar: me.artist.avatar || undefined, username: me.artist.username, verified: me.artist.verified || me.artist.owner, owner: me.artist.owner }
    : { name: me.name, avatar: me.avatar, username: me.username, verified: me.verified, owner: false };
  const editPath = asArtist ? '/studio' : '/edit-profile';

  return (
    <Page inTabs={false} top={false} backdropHeight={headHeight} backdrop={(
      // Behind the page: scrolls with it, stretches when pulled (no gap), the refresh spinner on top.
      <LinearGradient colors={[ground(colors, '#3a3d44', '#cfd1d6'), colors.bg]} style={{ flex: 1 }}>
        <PictureGlow uri={face.avatar} />
      </LinearGradient>
    )}>
      <View onLayout={(e) => setHeadHeight(Math.round(e.nativeEvent.layout.height))} style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 18 }}>
        <View style={[row, { justifyContent: 'space-between' }]}>
          <GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} />
        </View>
        <View style={[row, { gap: 16, marginTop: 22 }]}>
          <Press onPress={() => router.push(editPath)} scaleTo={0.95}>
            <Avatar name={face.name} uri={face.avatar} size={110} />
          </Press>
          <View style={{ flex: 1, gap: 4 }}>
            {/* The blue badge, when LuKa Studio verified this listener. */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <T weight="bold" size={26} numberOfLines={2} style={{ flexShrink: 1 }}>{face.name}</T>
              {face.verified ? <VerifiedBadge tone={face.verified} size={20} owner={face.owner} /> : null}
            </View>
            <HandleLine username={face.username || undefined} labels={counts?.labels} size={13} of={{ id: account.listener?.id }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Press onPress={() => router.push({ pathname: '/people-list', params: { id: String(me.id), kind: 'followers' } })} hitSlop={6}>
                <T muted size={13}><T weight="bold" size={13}>{counts?.followers ?? 0}</T> {t('followers')}</T>
              </Press>
              <T muted size={13}>•</T>
              <Press onPress={() => router.push({ pathname: '/people-list', params: { id: String(me.id), kind: 'following' } })} hitSlop={6}>
                <T muted size={13}><T weight="bold" size={13}>{counts?.following ?? 0}</T> {t('followingList')}</T>
              </Press>
            </View>
          </View>
        </View>
        <View style={[row, { gap: 10, marginTop: 18, alignItems: 'center' }]}>
          <Press onPress={() => router.push(editPath)} hitSlop={6} scaleTo={0.92}>
            <Glass radius={18} interactive style={{ height: 36, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={14}>{t('edit')}</T>
            </Glass>
          </Press>
          <GlassIcon icon="share-outline" size={36} iconSize={17} label={t('share')} onPress={() => { if (asArtist && me.artist) { shareArtist(me.artist); return; } const link = `${API_BASE}/u/${me.id}`; Share.share(Platform.OS === 'ios' ? { message: `${me.name} — LuKaWaves`, url: link } : { message: `${me.name} — LuKaWaves\n${link}` }).catch(() => {}); }} />
          <GlassIcon icon="settings-outline" size={36} iconSize={18} label={t('settings')} onPress={() => router.push('/settings')} />
        </View>
      </View>

      {account.listener ? <ProfileExtras personId={account.listener.id} pageId={Number(me.artist?.id || account.listener.uploadsPage) || 0} mine hasPhoto={Boolean(face.avatar)} hasUsername={Boolean(face.username)} /> : null}
      <View style={[row, { justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 8, marginBottom: 6 }]}>
        <T weight="bold" size={20}>{t('playlists')}</T>
        <Press onPress={() => router.push('/profile-playlists')} hitSlop={8} style={[row, { gap: 6 }]}><Icon name="pencil" size={15} color={colors.muted} /><T muted weight="bold" size={13}>{t('manage')}</T></Press>
      </View>
      <Press onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: 'liked' } })} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 8 }]}>
        <LinearGradient colors={['#4a4d55', '#0d0e10']} style={{ width: 56, height: 56, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="heart" size={22} color="#fff" />
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={15}>{t('liked')}</T>
          <T muted size={13}>{t('tracks', { n: account.likes.length })}</T>
        </View>
      </Press>
      {onProfile.map((list) => (
        <Press key={list.id} onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: String(list.id) } })} scaleTo={0.98} style={[row, { gap: 14, paddingHorizontal: 16, paddingVertical: 8 }]}>
          <PlaylistArt items={list.items} size={56} />
          <View style={{ flex: 1 }}>
            <T weight="bold" size={15} numberOfLines={1}>{list.name}</T>
            <T muted size={13}>{t('tracks', { n: list.items.length })}</T>
          </View>
        </Press>
      ))}
    </Page>
  );
}
