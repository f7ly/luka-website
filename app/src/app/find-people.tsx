// Find people to follow, like TikTok's Find friends: search by name or @username, then suggested accounts
// (those who follow you first), each with Follow.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Share, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FollowButton, whySuggested, type Suggested } from '../components/SuggestedPeople';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { inWaves, useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';

export default function FindPeople() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [q, setQ] = useState('');
  const [suggested, setSuggested] = useState<Suggested[]>(peek<{ people: Suggested[] }>('/api/app/w/suggested', account.token)?.people || []);
  const [found, setFound] = useState<Suggested[] | null>(null);
  useEffect(() => { api<{ people: Suggested[] }>('/api/app/w/suggested', { token: account.token }).then((r) => setSuggested(r.people || [])).catch(() => {}); }, [account.token]);
  useFresh(() => { api<{ people: Suggested[] }>('/api/app/w/suggested', { token: account.token }).then((r) => setSuggested(r.people || [])).catch(() => {}); }, { every: 60, mine: false });
  useEffect(() => {
    const n = q.trim(); if (!n) { setFound(null); return; }
    const id = setTimeout(() => { api<{ people: Suggested[] }>('/api/app/w/search?q=' + encodeURIComponent('@' + n.replace(/^@/, '')), { token: account.token }).then((r) => setFound((r.people || []).filter((p) => p.id !== account.listener?.id))).catch(() => {}); }, 220);
    return () => clearTimeout(id);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const me = account.listener;
  const invite = () => router.push({ pathname: '/wave-qr' as any, params: me?.artist ? { kind: 'artist', id: String(me.artist.id), name: inWaves(me.artist).name, username: inWaves(me.artist).username || me.username || '', avatar: inWaves(me.artist).avatar || '', verified: '1' } : { id: String(me?.id), name: me?.name || '', username: me?.username || '', avatar: me?.avatar || '' } });
  const list = found || suggested;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', gap: 8 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.raised }}>
          <Icon name="search" size={17} color={colors.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('findFriends')} placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} style={{ flex: 1, color: colors.text, ...font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left', outlineStyle: 'none' } as any} />
          {q ? <Press onPress={() => setQ('')} hitSlop={8}><Icon name="close-circle" size={17} color={colors.muted} /></Press> : null}
        </View>
      </View>
      <FlatList showsVerticalScrollIndicator={false} data={list} keyExtractor={(p) => (p.artistId ? 'a' + p.artistId : 'p' + p.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 10, paddingBottom: insets.bottom + 40 }}
        ListHeaderComponent={found ? null : (
          <View>
            {me ? <Press onPress={invite} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
              <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="qr-code-outline" size={22} color={colors.solidText} /></View>
              <T weight="bold" size={15} style={{ flex: 1 }}>{t('shareProfile')}</T><Icon name="chevron-forward" flip size={17} color={colors.muted} />
            </Press> : null}
            <Press onPress={() => { const u = me?.artist ? inWaves(me.artist).username : me?.username; Share.share({ message: t('inviteWords') + '\nhttps://app.lukahere.com' + (u ? '/@' + u : '') }).catch(() => {}); }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
              <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="paper-plane" size={21} color={colors.brandText} /></View>
              <T weight="bold" size={15} style={{ flex: 1 }}>{t('inviteFriendsWord')}</T><Icon name="chevron-forward" flip size={17} color={colors.muted} />
            </Press>
            {suggested.length ? <T muted weight="bold" size={14} style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>{t('suggestedAccounts')}</T> : null}
          </View>
        )}
        ListEmptyComponent={found ? <T muted style={{ textAlign: 'center', marginTop: 50 }}>{t('noResultsFor', { q: q.trim() } as any)}</T> : null}
        renderItem={({ item: p }) => (
          <Press onPress={() => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } })} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 }}>
            <Avatar name={p.name} uri={p.avatar || undefined} size={50} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} owner={p.owner} /> : null}</View>
              <T muted size={13} numberOfLines={1}>{found || !p.reason ? '@' + p.username : whySuggested(p.reason, t)}</T>
            </View>
            <FollowButton person={p} back={p.reason === 'followsYou'} />
          </Press>
        )} />
    </View>
  );
}
