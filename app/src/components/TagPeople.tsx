// Tagging people in a wave: picking them (who you follow first, then a search), and who's tagged once it's posted.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { patchWave, type Wave } from '../lib/waves';
import { MainButton, SearchBox } from './kit';
import { Check } from './PublishSheets';
import { FollowButton } from './SuggestedPeople';
import { Sheet, toast } from './WaveSheets';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export type Tagged = { id: number; artistId?: number; name: string; username: string; avatar: string; verified?: boolean };
const MAX = 10;

export function TagPeople({ value, onChange, onDone, most = MAX, plain }: { /** How many at most. */ most?: number; /** They're asked to join, not tagged: the button is only Done. */ plain?: boolean; value: Tagged[]; onChange: (l: Tagged[]) => void; onDone: () => void }) {
  const { t, colors, rtl } = useSettings(); const { width: W, height: H } = useWindowDimensions();
  const account = useAccount(); const mine = Number(account.listener?.id);
  const others = (r: any): Tagged[] => (r?.people || []).filter((p: any) => p.id && p.id !== mine);
  const following = `/api/app/people/${mine}/following`; const known = peek<any>(following, account.token);
  const [q, setQ] = useState(''); const term = q.trim();
  const [list, setList] = useState<Tagged[] | null>(known ? others(known) : null);
  // Those already in it come first, as they were when this opened, wherever they were found.
  const [were] = useState(value);
  useEffect(() => {
    let old = false;
    const id = setTimeout(() => {
      api<any>(term ? '/api/app/w/search?q=' + encodeURIComponent('@' + term) : following, { token: account.token })
        .then((r) => { if (!old) setList(others(r)); }).catch(() => { if (!old) setList((l) => l || []); });
    }, term ? 200 : 0);
    return () => { old = true; clearTimeout(id); };
  }, [term]); // eslint-disable-line react-hooks/exhaustive-deps
  const has = (p: Tagged) => value.some((x) => x.id === p.id);
  const flip = (p: Tagged) => { if (has(p)) onChange(value.filter((x) => x.id !== p.id)); else if (value.length >= most) toast(t('tagLimit', { n: most })); else onChange([...value, p]); };
  const first = term ? [] : [...were, ...value.filter((p) => !were.some((x) => x.id === p.id) && !(list || []).some((x) => x.id === p.id))];
  const all = [...first, ...(list || []).filter((p) => !first.some((x) => x.id === p.id))];
  const cell = Math.min(112, Math.floor((Math.min(W, 560) - 16 - 28) / 3));
  return (
    <View style={{ flexShrink: 1 }}>
      <SearchBox value={q} onChange={setQ} placeholder={t('searchPeopleToTag')} style={{ marginHorizontal: 14, marginBottom: 8, backgroundColor: colors.card }} />
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ height: Math.min(238, H * 0.36), flexShrink: 1 }} contentContainerStyle={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', alignSelf: 'center', width: cell * 3, rowGap: 16, paddingTop: 10, paddingBottom: 14 }}>
        {!list && !all.length ? <ActivityIndicator color={colors.muted} style={{ width: '100%', marginTop: 24 }} /> : all.length ? all.map((p) => {
          const on = has(p);
          return (
            <Press key={p.id + '-' + (p.artistId || 0)} haptic onPress={() => flip(p)} scaleTo={0.95} accessibilityLabel={`${p.name}${p.username ? ', @' + p.username : ''}`} accessibilityState={{ selected: on }} style={{ width: cell, alignItems: 'center', gap: 6 }}>
              <View style={{ width: 74, height: 74, borderRadius: 37, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: on ? colors.solid : 'transparent' }}>
                <Avatar name={p.name} uri={p.avatar || undefined} size={64} />
                {on ? <View style={{ position: 'absolute', right: -5.5, bottom: -5.5 }}><Check size={25} /></View> : null}
              </View>
              <T weight="semi" size={12.5} numberOfLines={1} style={{ maxWidth: cell - 8, textAlign: 'center', color: on ? colors.text : colors.muted }}>{p.name}</T>
            </Press>
          );
        }) : <T muted style={{ width: '100%', textAlign: 'center', marginTop: 24 }}>{term ? t('noResultsFor', { q: term }) : t('typeANameToTag')}</T>}
      </ScrollView>
      <MainButton label={value.length && !plain ? t('tagSome', { n: value.length }) : t('done')} onPress={onDone} style={{ height: 56, borderRadius: 28, marginHorizontal: 14 }} />
    </View>
  );
}

/** Who's in the wave: one name, or "Sara and 2 others"; a tap opens them all. */
export function TaggedPill({ wave }: { wave: Wave }) {
  const { t, rtl } = useSettings();
  const [open, setOpen] = useState(false);
  const people = wave.people || [];
  if (!people.length) return null;
  return (
    <>
      <Press onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 24, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.18)', alignSelf: rtl ? 'flex-end' : 'flex-start' }}>
        <Icon name="person" size={11} color="#fff" />
        <T weight="bold" size={12} style={{ color: '#fff' }} numberOfLines={1}>{people.length > 1 ? t('taggedMany', { name: people[0].name, n: people.length - 1 }) : people[0].name}</T>
      </Press>
      <TaggedSheet wave={wave} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function TaggedSheet({ wave, open, onClose }: { wave: Wave; open: boolean; onClose: () => void }) {
  const { t, rtl, colors } = useSettings();
  const account = useAccount();
  const people = wave.people || [];
  const me = Number(account.listener?.id) || 0;
  const leave = () => {
    onClose(); patchWave(wave.id, { people: people.filter((p) => p.id !== me) });
    api(`/api/app/w/waves/${wave.id}/tagged`, { method: 'DELETE', token: account.token }).then(() => toast(t('tagRemoved'))).catch(() => patchWave(wave.id, { people }));
  };
  return (
    <Sheet open={open} onClose={onClose} title={t('inThisWave')}>
      <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 360 }}>
        {people.map((p) => (
          <Press key={p.id} onPress={() => { onClose(); router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } }); }} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <Avatar name={p.name} uri={p.avatar || undefined} size={46} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 4 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} /> : null}</View>
              {p.username ? <T muted size={12}>@{p.username}</T> : null}
            </View>
            {p.id === me ? <Press onPress={leave} style={{ paddingHorizontal: 12, height: 34, justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: colors.red }}>{t('removeMyTag')}</T></Press> : <FollowButton person={p as any} />}
          </Press>
        ))}
      </ScrollView>
    </Sheet>
  );
}
