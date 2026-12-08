// The listener's own page: name, counts, edit and share, then their playlists.
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Platform, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '../components/Page';
import { PlaylistArt } from '../components/PlaylistArt';
import { Uploads } from '../components/Uploads';
import { ProfileExtras } from '../components/ProfileExtras';
import { Avatar, GlassIcon, Icon, PictureGlow, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { countsCache, preloadProfileCounts } from '../lib/profileCounts';
import { useAccount } from '../lib/account';
import { useEffect, useState } from 'react';
import { api, API_BASE } from '../lib/api';
import { useSettings } from '../lib/settings';

export default function Profile() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const me = account.listener;
  const onProfile = account.playlists.filter((x) => x.on_profile !== 0);
  // Followers and following, like Spotify (read again each time the page opens).
  // The last numbers show straight away; fresh ones replace them a moment later.
  const [counts, setCounts] = useState<{ followers: number; following: number } | null>(me ? countsCache.get(me.id) || null : null);
  useEffect(() => {
    if (!me) return;
    preloadProfileCounts(me.id).then((next) => { if (next) setCounts(next); });
  }, [me?.id, account.follows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!me) { router.replace('/account'); return null; }
  // As the artist, "profile" is the artist's own page.
  if (me.artist) { router.replace({ pathname: '/artist', params: { id: String(me.artist.id) } }); return null; }

  return (
    <Page inTabs={false} top={false}>
      <LinearGradient colors={[colors.dark ? '#3a3d44' : '#cfd1d6', colors.bg]} style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 18 }}>
        <PictureGlow uri={me.avatar} />
        <View style={[row, { justifyContent: 'space-between' }]}>
          <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        </View>
        <View style={[row, { gap: 16, marginTop: 22 }]}>
          <Press onPress={() => router.push('/edit-profile')} scaleTo={0.95}>
            <Avatar name={me.name} uri={me.avatar} size={110} />
          </Press>
          <View style={{ flex: 1, gap: 4 }}>
            {/* The blue badge, when LuKa Studio verified this listener. */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <T weight="bold" size={26} numberOfLines={2} style={{ flexShrink: 1 }}>{me.name}</T>
              {me.verified ? <VerifiedBadge size={20} /> : null}
            </View>
            {me.username ? <T muted size={13}>@{me.username}</T> : null}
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
        <View style={[row, { gap: 14, marginTop: 18 }]}>
          <Press onPress={() => router.push('/edit-profile')} scaleTo={0.94}
            style={{ paddingHorizontal: 16, paddingVertical: 7, borderRadius: 18, borderWidth: 1, borderColor: colors.faint }}>
            <T weight="medium" size={13}>{t('edit')}</T>
          </Press>
          <Press onPress={() => { const link = `${API_BASE}/u/${me.id}`; Share.share(Platform.OS === 'ios' ? { message: `${me.name} — LuKaMusic`, url: link } : { message: `${me.name} — LuKaMusic\n${link}` }).catch(() => {}); }} hitSlop={10}><Icon name="share-outline" size={22} /></Press>
          <Press onPress={() => router.push('/settings')} hitSlop={10}><Icon name="settings-outline" size={22} /></Press>
        </View>
      </LinearGradient>

      {account.listener ? <ProfileExtras personId={account.listener.id} pageId={Number(account.listener.uploadsPage) || 0} mine hasPhoto={Boolean(account.listener.avatar)} hasUsername={Boolean(account.listener.username)} /> : null}
      <Uploads pageId={Number(account.listener?.uploadsPage) || 0} mine />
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
