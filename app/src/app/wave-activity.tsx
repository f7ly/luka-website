// Waves activity, like TikTok's inbox: who liked or commented on your waves, replied to you,
// mentioned you, or followed you (with Follow back). Filters on top: All, Likes, Comments, Mentions, Followers.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { followPerson } from '../lib/people';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';

type Item = { kind: 'like' | 'comment' | 'reply' | 'mention' | 'follow'; at: string; person: { id: number; artistId?: number; name: string; avatar: string; verified: boolean; owner?: boolean }; waveId?: number; cover?: string; text?: string; following?: boolean };
type Filter = 'all' | 'like' | 'comment' | 'mention' | 'follow';

export default function WaveActivity() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [items, setItems] = useState<Item[] | null>(peek<{ items: Item[] }>('/api/app/w/activity', account.token)?.items || null);
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState(false);
  const load = () => api<{ items: Item[] }>('/api/app/w/activity', { token: account.token }).then((r) => setItems(r.items)).catch(() => setItems((x) => x || []));
  useEffect(() => { load(); }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = (items || []).filter((x) => filter === 'all' || x.kind === filter || (filter === 'comment' && x.kind === 'reply'));
  const line = (x: Item) => x.kind === 'like' ? t('likedYourWave') : x.kind === 'comment' ? t('commentedOnWave') : x.kind === 'reply' ? t('repliedToYou') : x.kind === 'mention' ? t('mentionedYou') : t('startedFollowing');
  const openPerson = (p: Item['person']) => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } });
  const followBack = async (x: Item) => {
    setItems((list) => (list || []).map((y) => (y === x ? { ...y, following: true } : y)));
    await followPerson(x.person.id, true, account.token).catch(() => {});
  };
  const filters: [Filter, string][] = [['all', t('allActivity')], ['like', t('likesWord')], ['comment', t('commentsWord')], ['mention', t('mentionsWord')], ['follow', t('followers')]];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('activity')}</T>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 10 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 8, flexDirection: dir }}>
        {filters.map(([k, label]) => (
          <Press key={k} onPress={() => setFilter(k)} style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: filter === k ? colors.text : colors.raised, justifyContent: 'center' }}>
            <T weight="bold" size={13} style={{ color: filter === k ? colors.bg : colors.text }}>{label}</T>
          </Press>
        ))}
      </ScrollView>
      <ScrollView refreshControl={<RefreshControl refreshing={busy} onRefresh={() => { setBusy(true); load().finally(() => setBusy(false)); }} />} contentContainerStyle={{ padding: 16, gap: 4, paddingBottom: insets.bottom + 60 }}>
        {items && !shown.length ? <T muted style={{ textAlign: 'center', marginTop: 40 }}>{t('noActivity')}</T> : shown.map((x, i) => (
          <Press key={i} onPress={() => (x.waveId ? router.push({ pathname: '/wave', params: { id: String(x.waveId) } }) : openPerson(x.person))} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 9 }}>
            <Press onPress={() => openPerson(x.person)}><Avatar name={x.person.name} uri={x.person.avatar || undefined} size={46} /></Press>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
                <T weight="bold" size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{x.person.name}</T>
                {x.person.verified ? <VerifiedBadge size={12} owner={x.person.owner} /> : null}
              </View>
              <T muted size={13} numberOfLines={2}>{line(x)}{x.text ? ': ' + x.text : ''} · {ago(x.at)}</T>
            </View>
            {x.kind === 'follow' ? (
              x.following ? <View style={{ paddingHorizontal: 14, height: 32, borderRadius: 4, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={13}>{t('friends')}</T></View>
                : <Press onPress={() => followBack(x)} style={{ paddingHorizontal: 14, height: 32, borderRadius: 4, backgroundColor: '#fe2c55', justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: '#fff' }}>{t('followBack')}</T></Press>
            ) : x.cover ? <Image source={{ uri: x.cover }} style={{ width: 44, height: 58, borderRadius: 3 }} contentFit="cover" /> : null}
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
