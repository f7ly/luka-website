// People to follow, like TikTok's Suggested accounts: a row of cards, each with why it's there and Follow.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api, peek, warm } from '../lib/api';
import { askedPerson, followPerson, followsPerson, noteAsked, usePeopleFollows } from '../lib/people';
import { useSettings } from '../lib/settings';
import { RowScroll } from './WaveSheets';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export type Suggested = { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean; owner?: boolean; reason?: string; /** Who you follow that follows them. */ by?: string; requested?: boolean; following?: boolean };

/** Follow, Following or Requested for anyone: the same button (and the same answer) on every list. */
export function FollowButton({ person, dark, wide, pill, card, row, back, onChange }: { /** In a list of people. */ row?: boolean; /** Across a card, in the page's own black and white. */ card?: boolean; person: Suggested; dark?: boolean; wide?: boolean; /** Round ends. */ pill?: boolean; /** They follow you: "Follow back". */ back?: boolean; onChange?: (on: boolean) => void }) {
  const { t, colors } = useSettings();
  const account = useAccount();
  usePeopleFollows();
  const on = person.artistId ? account.isFollowing(person.artistId) : followsPerson(person.id, person.following);
  const asked = !on && askedPerson(person.id, person.requested);
  if (!person.id && !person.artistId) return null;
  if (person.id === account.listener?.id) return null;
  const press = async () => {
    if (!account.token) { router.push('/account'); return; }
    onChange?.(!on);
    try {
      if (asked) { noteAsked(person.id, false); if (person.artistId) await api(`/api/app/follows/${person.artistId}`, { method: 'DELETE', token: account.token }); else await api(`/api/app/people/${person.id}/follow`, { method: 'DELETE', token: account.token }); return; }
      if (person.artistId) { if (await account.toggleFollow(person.artistId)) noteAsked(person.id, true); }
      else await followPerson(person.id, !on, account.token);
    } catch { onChange?.(on); }
  };
  const quiet = on || asked;
  if (row) return <Press haptic onPress={press} scaleTo={0.95} style={{ height: 38, borderRadius: 19, paddingHorizontal: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: quiet ? colors.raised : colors.solid }}><T weight="bold" size={14.5} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ color: quiet ? colors.text : colors.solidText }}>{asked ? t('requestedWord') : on ? (back ? t('friends') : t('followingBtn')) : back ? t('followBack') : t('followBtn')}</T></Press>;
  return (
    <Press haptic onPress={press} scaleTo={0.95} style={{ height: pill ? 36 : 34, minWidth: pill ? 0 : 92, alignSelf: wide || card ? 'stretch' : 'auto', paddingHorizontal: pill ? 15 : card ? 8 : 14, borderRadius: pill ? 18 : card ? 17 : 7, alignItems: 'center', justifyContent: 'center', backgroundColor: card ? (quiet ? colors.inSheet : colors.solid) : quiet ? (dark ? 'rgba(255,255,255,0.16)' : colors.raised) : dark ? colors.over : colors.brand }}>
      <T weight={pill ? 'semi' : 'bold'} size={pill || card ? 14 : 13} numberOfLines={1} style={{ color: card ? (quiet ? colors.text : colors.solidText) : quiet ? (dark ? '#fff' : colors.text) : dark ? colors.overText : colors.brandText }}>{asked ? t('requestedWord') : on ? (back ? t('friends') : t('followingBtn')) : back ? t('followBack') : t('followBtn')}</T>
    </Press>
  );
}

/** Why someone is suggested, naming who you follow when it's one person. */
export const whyThem = (p: Suggested, t: (k: any, v?: any) => string) => (p.reason === 'mutual:1' && p.by ? t('followedByName', { name: p.by }) : whySuggested(p.reason, t));
export function whySuggested(reason: string | undefined, t: (k: any, v?: any) => string) {
  if (reason === 'followsYou') return t('followsYou');
  if (reason === 'taste') return t('closeTaste');
  if (reason?.startsWith('mutual:')) return t('mutualFriends', { n: reason.slice(7) });
  return t('popularAccount');
}

/** On someone's profile, under its buttons: the same people on bigger cards. */
export function SuggestedCards() {
  const { width } = useWindowDimensions();
  const { t, colors, rtl } = useSettings(); const { token } = useAccount(); const path = '/api/app/w/suggested'; const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [people, setPeople] = useState<Suggested[] | null>(peek<{ people: Suggested[] }>(path, token)?.people || null); const [gone, setGone] = useState<number[]>([]);
  useEffect(() => { if (token) api<{ people: Suggested[] }>(path, { token }).then((r) => setPeople(r.people || [])).catch(() => setPeople((l) => l || [])); }, [token]);
  const list = (people || []).filter((p) => !gone.includes(p.id));
  const why = (p: Suggested) => (p.by ? t('followedByName', { name: p.by }) : p.artistId && (!p.reason || p.reason === 'popular') ? t('labelArtist') : whySuggested(p.reason, t));
  return (
    <Animated.View entering={FadeIn.duration(180)} style={{ marginTop: 16 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 11 }}>
        <T weight="bold" size={16.5}>{t('suggestedForYou')}</T>
        <Press onPress={() => router.push('/find-people' as any)} hitSlop={10}><T muted weight="semi" size={14}>{t('seeAll')}</T></Press>
      </View>
      {people && !list.length ? <T muted size={14} style={{ textAlign: 'center', paddingVertical: 22 }}>{t('noSuggestions')}</T> : (
        <RowScroll contentContainerStyle={{ minWidth: width, minHeight: 188, paddingHorizontal: 16, gap: 8, flexDirection: dir }}>
          {list.map((p) => (
            <Press key={p.id} onPress={() => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } })} scaleTo={0.98}
              style={{ width: 138, borderRadius: 24, backgroundColor: colors.raised, paddingTop: 16, paddingHorizontal: 12, paddingBottom: 12, alignItems: 'center' }}>
              <Avatar name={p.name} uri={p.avatar || undefined} size={74} />
              <View style={{ maxWidth: '100%', flexDirection: dir, alignItems: 'center', gap: 4, marginTop: 10 }}><T weight="semi" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} owner={p.owner} /> : null}</View>
              <T muted size={12.5} numberOfLines={1} style={{ marginTop: 2, marginBottom: 11 }}>{why(p)}</T>
              <FollowButton person={p} card back={p.reason === 'followsYou'} />
              <Press onPress={() => setGone((g) => [...g, p.id])} hitSlop={8} accessibilityLabel={t('removeWord')} style={{ position: 'absolute', top: 8, [rtl ? 'left' : 'right']: 8, width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={15} color={colors.muted} /></Press>
            </Press>
          ))}
        </RowScroll>
      )}
    </Animated.View>
  );
}

export function SuggestedPeople({ dark, title = true, onFollowed }: { dark?: boolean; title?: boolean; onFollowed?: () => void }) {
  const { t, colors } = useSettings();
  const account = useAccount();
  const path = '/api/app/w/suggested';
  const [people, setPeople] = useState<Suggested[]>(peek<{ people: Suggested[] }>(path, account.token)?.people || []);
  const [gone, setGone] = useState<number[]>([]);
  useEffect(() => { if (account.token) api<{ people: Suggested[] }>(path, { token: account.token }).then((r) => setPeople(r.people || [])).catch(() => {}); }, [account.token]);
  const list = people.filter((p) => !gone.includes(p.id));
  if (!list.length) return null;
  const ink = dark ? '#fff' : colors.text;
  return (
    <View style={{ gap: 10, marginVertical: 12, alignSelf: 'stretch', marginHorizontal: dark ? -30 : 0 }}>
      {title ? <T weight="bold" size={15} style={{ paddingHorizontal: 16, color: ink }}>{t('suggestedAccounts')}</T> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, alignItems: 'flex-start' }}>
        {list.map((p) => (
          <Press key={p.id} onPressIn={() => warm(`/api/app/w/profile/${p.artistId ? 'artist' : 'person'}/${p.artistId || p.id}`, account.token)} onPress={() => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } })} scaleTo={0.98}
            style={{ width: 154, padding: 12, gap: 8, borderRadius: 12, alignItems: 'center', backgroundColor: dark ? 'rgba(255,255,255,0.08)' : colors.surface }}>
            <Press onPress={() => setGone((g) => [...g, p.id])} hitSlop={10} style={{ position: 'absolute', top: 6, right: 6 }}><Icon name="close" size={16} color={dark ? 'rgba(255,255,255,0.6)' : colors.muted} /></Press>
            <Avatar name={p.name} uri={p.avatar || undefined} size={74} />
            <View style={{ alignItems: 'center', gap: 2, alignSelf: 'stretch' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><T weight="bold" size={14} numberOfLines={1} style={{ flexShrink: 1, color: ink }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={12} owner={p.owner} /> : null}</View>
              <T size={12} numberOfLines={1} style={{ color: dark ? 'rgba(255,255,255,0.6)' : colors.muted }}>{whySuggested(p.reason, t)}</T>
            </View>
            <FollowButton person={p} dark={dark} wide back={p.reason === 'followsYou'} onChange={(on) => { if (on) setTimeout(() => onFollowed?.(), 700); }} />
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}

/** The same people one under the other, as they sit under Activity. */
export function SuggestedRows() {
  const { t, colors, rtl } = useSettings();
  const { token } = useAccount();
  const path = '/api/app/w/suggested';
  const [people, setPeople] = useState<Suggested[]>(peek<{ people: Suggested[] }>(path, token)?.people || []);
  const [gone, setGone] = useState<number[]>([]);
  useEffect(() => { if (token) api<{ people: Suggested[] }>(path, { token }).then((r) => setPeople(r.people || [])).catch(() => {}); }, [token]);
  const list = people.filter((p) => !gone.includes(p.id)).slice(0, 12);
  if (!list.length) return null;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ marginTop: 14 }}>
      <T weight="bold" size={16} style={{ marginBottom: 6 }}>{t('suggestedAccounts')}</T>
      {list.map((p) => (
        <Press key={p.id} onPress={() => router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } })} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 12, height: 72 }}>
          <Avatar name={p.name} uri={p.avatar || undefined} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="medium" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={14} owner={p.owner} /> : null}</View>
            <T muted size={14} numberOfLines={1}>{whySuggested(p.reason, t)}</T>
          </View>
          <FollowButton person={p} pill back={p.reason === 'followsYou'} />
          <Press onPress={() => setGone((g) => [...g, p.id])} hitSlop={10} accessibilityLabel={t('removeWord')} style={{ width: 24, alignItems: 'center' }}><Icon name="close" size={20} color={colors.muted} /></Press>
        </Press>
      ))}
    </View>
  );
}
