// Tagging people in a wave: picking them (who you follow first, then a search), and who's tagged once it's posted.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { patchWave, type Wave } from '../lib/waves';
import { FollowButton } from './SuggestedPeople';
import { Sheet, toast } from './WaveSheets';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export type Tagged = { id: number; artistId?: number; name: string; username: string; avatar: string; verified?: boolean };
const MAX = 10;

export function TagPeople({ value, onChange, onDone, most = MAX }: { /** How many at most. */ most?: number; value: Tagged[]; onChange: (l: Tagged[]) => void; onDone: () => void }) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const { height } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [q, setQ] = useState('');
  const [list, setList] = useState<Tagged[] | null>(null);
  useEffect(() => {
    let old = false;
    const id = setTimeout(() => {
      (q.trim() ? api<any>('/api/app/w/search?q=' + encodeURIComponent('@' + q.trim()), { token: account.token }) : api<any>(`/api/app/people/${account.listener?.id}/following`, { token: account.token }))
        .then((r) => { if (!old) setList((r.people || []).filter((p: any) => p.id && p.id !== Number(account.listener?.id))); }).catch(() => { if (!old) setList((l) => l || []); });
    }, q ? 200 : 0);
    return () => { old = true; clearTimeout(id); };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const has = (p: Tagged) => value.some((x) => x.id === p.id);
  const flip = (p: Tagged) => { if (has(p)) onChange(value.filter((x) => x.id !== p.id)); else if (value.length >= most) toast(t('tagLimit', { n: most })); else onChange([...value, p]); };
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 42, borderRadius: 8, backgroundColor: colors.surface }}>
        <Icon name="search" size={16} color={colors.faint} />
        <TextInput value={q} onChangeText={setQ} autoCapitalize="none" placeholder={t('searchPeopleToTag')} placeholderTextColor={colors.faint} style={{ flex: 1, minWidth: 0, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
      </View>
      {value.length ? (
        <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
          {value.map((p) => (
            <Press key={p.id} onPress={() => flip(p)} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 32, borderRadius: 16, backgroundColor: colors.raised }}>
              <T weight="bold" size={13} numberOfLines={1} style={{ maxWidth: 130 }}>{p.name}</T><Icon name="close" size={14} color={colors.muted} />
            </Press>
          ))}
        </View>
      ) : null}
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ height: height * 0.36 }}>
        {!list ? <ActivityIndicator color={colors.muted} style={{ marginTop: 20 }} /> : list.length ? list.map((p) => (
          <Press key={p.id + '-' + (p.artistId || 0)} onPress={() => flip(p)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <Avatar name={p.name} uri={p.avatar || undefined} size={42} />
            <View style={{ flex: 1 }}><T weight="bold" size={15} numberOfLines={1}>{p.name}</T>{p.username ? <T muted size={12}>@{p.username}</T> : null}</View>
            <Icon name={has(p) ? 'checkmark-circle' : 'ellipse-outline'} size={25} color={has(p) ? colors.brandInk : colors.faint} />
          </Press>
        )) : <T muted style={{ textAlign: 'center', marginTop: 24 }}>{q.trim() ? t('noResultsFor', { q: q.trim() }) : t('typeANameToTag')}</T>}
      </ScrollView>
      <Press onPress={onDone} style={{ height: 48, borderRadius: 10, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" style={{ color: colors.brandText }}>{t('done')}</T></Press>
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
