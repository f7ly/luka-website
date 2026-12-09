// A Waves profile, like TikTok's: the picture in the middle, the name and @username, Following /
// Followers / Likes, Follow and Message (or Edit profile and Share on your own), the bio, then the
// waves in a grid, and on your own a second tab with the waves you liked. Opens from a wave.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Share, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { WaveTiles } from '../components/WaveGrid';
import { useAccount } from '../lib/account';
import { API_BASE, api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { short, type Wave, type WaveAuthor } from '../lib/waves';

type Profile = { author: WaveAuthor & { bio?: string }; mine: boolean; stats: { following: number; followers: number; likes: number }; waves: Wave[]; liked: Wave[]; showLiked?: boolean; locked?: boolean; private?: boolean };

export default function WaveProfile() {
  const { kind, id } = useLocalSearchParams<{ kind?: string; id: string }>();
  const which = kind === 'artist' ? 'artist' : 'person';
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const path = `/api/app/w/profile/${which}/${Number(id)}`;
  const [data, setData] = useState<Profile | null>(peek<Profile>(path, account.token) || null);
  const [tab, setTab] = useState<'waves' | 'liked'>('waves');
  const [busy, setBusy] = useState(false);
  const load = () => api<Profile>(path, { token: account.token }).then(setData).catch(() => {});
  useEffect(() => { load(); }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const a = data?.author;
  const follow = async () => {
    if (!data || !a) return;
    if (!account.token) { router.push('/account'); return; }
    const on = !a.following;
    setData({ ...data, author: { ...a, following: on }, stats: { ...data.stats, followers: Math.max(0, data.stats.followers + (on ? 1 : -1)) } });
    try {
      if (a.artistId) { if (account.isFollowing(a.artistId) !== on) await account.toggleFollow(a.artistId); }
      else await api(`/api/app/people/${a.id}/follow`, { method: on ? 'PUT' : 'DELETE', token: account.token });
    } catch { load(); }
  };
  const share = () => {
    const link = a?.artistId ? `${API_BASE}/a/${a.artistId}` : `${API_BASE}/u/${a?.id}`;
    Share.share({ message: (a?.name || '') + '\n' + link, url: link }).catch(() => {});
  };
  const stat = (n: number, label: string, onPress?: () => void) => (
    <Press onPress={onPress} disabled={!onPress} style={{ alignItems: 'center', minWidth: 76 }}>
      <T weight="bold" size={17}>{short(n)}</T>
      <T muted size={13}>{label}</T>
    </Press>
  );
  const list = tab === 'liked' ? data?.liked || [] : data?.waves || [];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 6, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={16} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{a?.name || ''}</T>
        {data?.mine ? <GlassIcon icon="menu-outline" onPress={() => router.push('/wave-settings')} label={t('privacyTitle')} /> : <GlassIcon icon="share-outline" onPress={share} label={t('share')} />}
      </View>
      <ScrollView refreshControl={<RefreshControl refreshing={busy} onRefresh={() => { setBusy(true); load().finally(() => setBusy(false)); }} />} contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}>
        <View style={{ alignItems: 'center', gap: 8, paddingTop: 10 }}>
          <Avatar name={a?.name || ''} uri={a?.avatar || undefined} size={96} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {data?.private ? <Icon name="lock-closed" size={14} /> : null}
            <T weight="bold" size={17}>{a?.username ? '@' + a.username : a?.name || ''}</T>
            {a?.verified ? <VerifiedBadge size={15} owner={a.owner} /> : null}
          </View>
          <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', marginTop: 6 }}>
            {stat(data?.stats.following || 0, t('followingTab'), a && !a.artistId ? () => router.push({ pathname: '/people-list', params: { id: String(a.id), kind: 'following' } }) : undefined)}
            <View style={{ width: 1, height: 14, backgroundColor: colors.line }} />
            {stat(data?.stats.followers || 0, t('followers'), a && !a.artistId ? () => router.push({ pathname: '/people-list', params: { id: String(a.id), kind: 'followers' } }) : undefined)}
            <View style={{ width: 1, height: 14, backgroundColor: colors.line }} />
            {stat(data?.stats.likes || 0, t('likesWord'))}
          </View>
          <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 8, marginTop: 8 }}>
            {data?.mine ? (
              <>
                <Press onPress={() => router.push(a?.artistId ? '/studio' : '/edit-profile')} style={{ paddingHorizontal: 28, height: 42, borderRadius: 6, backgroundColor: colors.raised, justifyContent: 'center' }}>
                  <T weight="bold" size={15}>{t('editProfile')}</T>
                </Press>
                <Press onPress={() => router.push('/wave-post')} style={{ width: 42, height: 42, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="add" size={22} />
                </Press>
              </>
            ) : (
              <>
                <Press onPress={follow} style={{ paddingHorizontal: 40, height: 42, borderRadius: 6, backgroundColor: a?.following ? colors.raised : '#fe2c55', justifyContent: 'center' }}>
                  <T weight="bold" size={15} style={{ color: a?.following ? colors.text : '#fff' }}>{a?.following ? t('followingBtn') : t('followBtn')}</T>
                </Press>
                {a?.id ? (
                  <Press onPress={() => router.push({ pathname: '/chat', params: { id: String(a.id) } })} style={{ width: 42, height: 42, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="paper-plane-outline" size={19} />
                  </Press>
                ) : null}
                <Press onPress={() => (a?.artistId ? router.push({ pathname: '/artist', params: { id: String(a.artistId) } }) : router.push({ pathname: '/person', params: { id: String(a?.id) } }))} style={{ width: 42, height: 42, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="musical-notes-outline" size={19} />
                </Press>
              </>
            )}
          </View>
          {a?.bio ? <T size={14} style={{ textAlign: 'center', paddingHorizontal: 30, marginTop: 4, writingDirection: 'auto' as any }}>{a.bio}</T> : null}
        </View>
        <View style={{ flexDirection: 'row', marginTop: 16, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
          {(['waves', ...(data?.showLiked ? ['liked'] : [])] as ('waves' | 'liked')[]).map((k) => (
            <Press key={k} onPress={() => setTab(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: tab === k ? colors.text : 'transparent' }}>
              <Icon name={k === 'waves' ? 'grid-outline' : 'heart-outline'} size={22} color={tab === k ? colors.text : colors.muted} />
            </Press>
          ))}
        </View>
        {data?.locked ? (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 40, paddingHorizontal: 40 }}>
            <Icon name="lock-closed-outline" size={40} color={colors.muted} />
            <T weight="bold" size={16}>{t('privateAccountTitle')}</T>
            <T muted size={13} style={{ textAlign: 'center' }}>{t('privateAccountFollow')}</T>
          </View>
        ) : list.length ? (
          <WaveTiles waves={list} list={tab === 'liked' ? 'liked' : a?.artistId ? `artist:${a.artistId}` : `person:${a?.id}`} width={width} />
        ) : data ? (
          <View style={{ alignItems: 'center', gap: 12, paddingTop: 40 }}>
            <T muted size={14}>{tab === 'liked' ? t('noLikedWaves') : data.mine ? t('noWavesMine') : t('noWavesTheirs')}</T>
            {data.mine && tab === 'waves' ? (
              <Press onPress={() => router.push('/wave-post')} style={{ paddingHorizontal: 22, height: 42, borderRadius: 21, backgroundColor: '#fe2c55', justifyContent: 'center' }}>
                <T weight="bold" style={{ color: '#fff' }}>{t('postWave')}</T>
              </Press>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
