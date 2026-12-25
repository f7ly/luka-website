// Find people to follow: a search, your code, an invite and your link, then suggested accounts
// (those who follow you first), each with Follow.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FollowButton, whyThem, type Suggested } from '../components/SuggestedPeople';
import { PageHead, SearchBox } from '../components/kit';
import { PartName, PersonLine } from '../components/PeopleParts';
import { Icon, Press, T } from '../components/ui';
import { inWaves, useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';

export default function FindPeople() {
  const { t, colors, rtl } = useSettings();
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
  const code = () => router.push({ pathname: '/wave-qr' as any, params: me?.artist ? { kind: 'artist', id: String(me.artist.id), name: inWaves(me.artist).name, username: inWaves(me.artist).username || me.username || '', avatar: inWaves(me.artist).avatar || '', verified: '1' } : { id: String(me?.id), name: me?.name || '', username: me?.username || '', avatar: me?.avatar || '' } });
  const link = () => { const u = me?.artist ? inWaves(me.artist).username : me?.username; return 'https://app.lukahere.com' + (u ? '/@' + u : ''); };
  const [gone, setGone] = useState<string[]>([]); const keyOf = (p: Suggested) => (p.artistId ? 'a' + p.artistId : 'p' + p.id);
  const list = found || suggested.filter((p) => !gone.includes(keyOf(p)));
  const cards = [{ icon: 'w-qr', label: t('myCode'), go: code }, { icon: 'w-link', label: t('inviteWord'), go: () => { Share.share({ message: t('inviteWords') + '\n' + link() }).catch(() => {}); } }, { icon: 'w-share-on', label: t('shareProfile'), go: () => { Share.share({ message: link() }).catch(() => {}); } }] as const;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={t('findPeople')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <SearchBox value={q} onChange={setQ} placeholder={t('searchNameHint')} style={{ marginHorizontal: 14, marginTop: 10, marginBottom: 13 }} />
      <FlatList showsVerticalScrollIndicator={false} data={list} keyExtractor={keyOf} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        ListHeaderComponent={found ? null : (
          <View>
            {me ? <View style={{ flexDirection: dir, gap: 9, paddingHorizontal: 14 }}>{cards.map((x) => (
              <Press key={x.icon} onPress={x.go} scaleTo={0.96} style={{ flex: 1, minHeight: 92, borderRadius: 26, paddingHorizontal: 6, paddingVertical: 10, gap: 8, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name={x.icon} size={26} /><T weight="semi" size={14} numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ textAlign: 'center' }}>{x.label}</T></Press>
            ))}</View> : null}
            {list.length ? <PartName>{t('suggestedWord')}</PartName> : null}
          </View>
        )}
        ListEmptyComponent={found ? <T muted style={{ textAlign: 'center', marginTop: 50 }}>{t('noResultsFor', { q: q.trim() } as any)}</T> : null}
        renderItem={({ item: p }) => (
          <PersonLine person={p} size={58} tall={76} under={found || !p.reason ? undefined : whyThem(p, t)} onPress={() => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } })}
            end={<View style={{ flexDirection: dir, alignItems: 'center', gap: 13 }}><FollowButton row person={p} back={p.reason === 'followsYou'} />{found ? null : <Press onPress={() => setGone((g) => [...g, keyOf(p)])} hitSlop={12} accessibilityLabel={t('removeWord')}><Icon name="w-close" size={19} color={colors.muted} /></Press>}</View>} />
        )} />
    </View>
  );
}
