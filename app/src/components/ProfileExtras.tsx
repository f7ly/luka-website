// A listener's profile (like SoundCloud): bio and city, play/shuffle, Complete your profile (yours),
// Spotlight (up to 5 pinned songs), Top tracks, Reposts and Likes.
import { RowScroll } from './WaveSheets';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { cardWidth } from '../lib/coverSize';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { startUpload } from '../lib/upload';
import { useTrackMenu } from './TrackMenu';
import { Icon, Press, RowCover, T, useRow, WholeCover } from './ui';
import { compact } from '../lib/social';
import { useFresh } from '../lib/fresh';

type Extra = { bio: string; city: string; spotlight: number[]; likes: number[]; reposts: number[]; plays: Record<string, number> };
const cache = new Map<number, Extra>();
const watchers = new Set<() => void>();
export const forgetProfile = (id: number) => cache.delete(id);
/** What the profile already knows (Edit profile opens filled in, with no wait). */
export const profileNow = (id: number) => cache.get(id);
/** Show a change on the profile straight away, before the server answers. */
export function patchProfile(id: number, patch: Partial<Extra>) {
  const was = cache.get(id) || { bio: '', city: '', spotlight: [], likes: [], reposts: [], plays: {} };
  cache.set(id, { ...was, ...patch });
  watchers.forEach((f) => f());
}

export function ProfileExtras({ personId, pageId, mine, hasPhoto, hasUsername }: { personId: number; pageId: number; mine?: boolean; hasPhoto?: boolean; hasUsername?: boolean }) {
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const player = usePlayer();
  const menu = useTrackMenu();
  const row = useRow();
  const [x, setX] = useState<Extra>(cache.get(personId) || peek<Extra>(`/api/app/s/person/${personId}`, account.token) || { bio: '', city: '', spotlight: [], likes: [], reposts: [], plays: {} });
  const [more, setMore] = useState(false);
  const [steps, setSteps] = useState(false);
  useEffect(() => { const f = () => { const c = cache.get(personId); if (c) setX(c); }; watchers.add(f); return () => { watchers.delete(f); }; }, [personId]);
  useEffect(() => { api<Extra>(`/api/app/s/person/${personId}`, { token: account.token }).then((r) => { const d = { ...r, spotlight: r.spotlight || [], likes: r.likes || [], reposts: r.reposts || [], plays: r.plays || {} }; cache.set(personId, d); setX(d); }).catch(() => {}); }, [personId, account.token]);
  useFresh(() => { api<Extra>(`/api/app/s/person/${personId}`, { token: account.token }).then((r) => { const d = { ...r, spotlight: r.spotlight || [], likes: r.likes || [], reposts: r.reposts || [], plays: r.plays || {} }; cache.set(personId, d); setX(d); }).catch(() => {}); });
  const pick = (ids: number[]) => ids.map((id) => catalog.byId(id)).filter((s): s is Track => Boolean(s && s.audioUrl));
  const uploads = pageId ? catalog.songsOf(pageId) : [];
  const top = [...uploads].sort((a, b) => (x.plays[b.id] || 0) - (x.plays[a.id] || 0)).slice(0, 5);
  const spot = pick(x.spotlight);
  const likes = pick(x.likes).slice(0, 5);
  const reposts = pick(x.reposts).slice(0, 5);
  const done = [hasPhoto, Boolean(x.bio), Boolean(x.city), hasUsername, uploads.length > 0];
  // A song row like SoundCloud: cover, title, who, and ▶ plays.
  const songRow = (s: Track, list: Track[]) => (
    <Press key={s.id} onPress={() => player.playList(list, s.id)} onLongPress={() => menu.open(s)} scaleTo={0.98} style={[row, { alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }]}>
      <RowCover track={s} />
      <View style={{ flex: 1, gap: 2 }}>
        <T weight="bold" size={15} numberOfLines={1}>{s.title}</T>
        <T muted size={13} numberOfLines={1}>{catalog.artistOf(s).name}</T>
        {x.plays[s.id] ? <View style={[row, { alignItems: 'center', gap: 4 }]}><Icon name="play" size={11} color={colors.muted} /><T muted size={12}>{compact(x.plays[s.id])}</T></View> : null}
      </View>
      <Press onPress={() => menu.open(s)} hitSlop={10}><Icon name="ellipsis-horizontal" size={20} color={colors.muted} /></Press>
    </Press>
  );
  const section = (title: string, list: Track[], all?: () => void) => (list.length ? (
    <View style={{ marginTop: 22 }}>
      <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 4 }]}>
        <T weight="bold" size={22}>{title}</T>
        {all ? <Press onPress={all} hitSlop={8}><T weight="bold" size={13}>{t('seeAllShort')}</T></Press> : null}
      </View>
      {list.map((s) => songRow(s, list))}
    </View>
  ) : null);
  const latest = [...uploads].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <View>
      {x.city ? <T muted size={14} style={{ paddingHorizontal: 16, marginTop: 6 }}>📍 {x.city}</T> : null}
      {x.bio ? (
        <Press onPress={() => setMore(!more)} style={{ paddingHorizontal: 16, marginTop: 8 }}>
          <T size={15} numberOfLines={more ? undefined : 3} style={{ writingDirection: 'auto' as any }}>{x.bio}</T>
          {!more && x.bio.length > 120 ? <T muted weight="bold" size={13}>{t('showMore')}</T> : null}
        </Press>
      ) : null}

      {uploads.length ? (
        <View style={[row, { alignItems: 'center', gap: 16, paddingHorizontal: 16, marginTop: 14 }]}>
          <View style={{ flex: 1 }} />
          {uploads.length > 1 ? <Press onPress={() => player.playList(uploads, undefined, { shuffle: true })} hitSlop={8}><Icon name="shuffle" size={26} /></Press> : null}
          {uploads.length ? <Press onPress={() => player.playList(uploads, uploads[0].id, { shuffle: false })} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="play" size={26} color={colors.solidText} />
          </Press> : null}
        </View>
      ) : null}

      {mine ? (
        <>
          <Press onPress={() => router.push('/insights')} style={[row, { alignItems: 'center', paddingHorizontal: 16, height: 52, marginTop: 10 }]}>
            <T size={17} style={{ flex: 1 }}>{t('yourInsights')}</T><Icon name="chevron-forward" size={20} flip />
          </Press>
          {done.filter(Boolean).length < 5 ? (
            <Press onPress={() => setSteps(!steps)} style={{ marginHorizontal: 16, padding: 14, borderRadius: 14, backgroundColor: colors.raised, gap: 8 }}>
              <View style={[row, { alignItems: 'center' }]}>
                <View style={{ flex: 1 }}>
                  <T weight="bold" size={15}>{t('completeProfile')}</T>
                  <T size={12} style={{ color: '#f5a04a' }}>{t('stepsDone', { n: done.filter(Boolean).length })}</T>
                </View>
                <Icon name={steps ? 'chevron-up' : 'chevron-down'} size={20} />
              </View>
              {steps ? ([[t('stepPhoto'), done[0], () => router.push('/edit-profile')], [t('stepBio'), done[1], () => router.push('/edit-profile')], [t('stepCity'), done[2], () => router.push('/edit-profile')], [t('stepUsername'), done[3], () => router.push('/edit-profile')], [t('stepUpload'), done[4], () => startUpload(account as any, t)]] as const).map(([label, ok, go]) => (
                <Press key={label} onPress={go} style={[row, { alignItems: 'center', gap: 10, paddingVertical: 6 }]}>
                  <Icon name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={ok ? colors.text : colors.faint} />
                  <T size={14} style={{ flex: 1, textDecorationLine: ok ? 'line-through' : 'none', opacity: ok ? 0.6 : 1 }}>{label}</T>
                </Press>
              )) : null}
            </Press>
          ) : null}
        </>
      ) : null}

      {/* Spotlight: up to 5 songs pinned to the top (pin from a song's menu on your profile). */}
      {spot.length || mine ? (
        <View style={{ marginTop: 22, gap: 10 }}>
          <T weight="bold" size={22} style={{ paddingHorizontal: 16 }}>{t('spotlight')}</T>
          {mine ? <T muted size={14} style={{ paddingHorizontal: 16 }}>{t('spotlightHint')}</T> : null}
          <RowScroll contentContainerStyle={[row, { gap: 12, paddingHorizontal: 16 }]}>
            {spot.map((s) => (
              <Press key={s.id} onPress={() => player.playList(spot, s.id)} onLongPress={() => menu.open(s)} style={{ width: cardWidth(s), gap: 6 }}>
                <WholeCover track={s} room={{ width: 300, height: 150 }} radius={22} />
                <T weight="bold" size={14} numberOfLines={1}>{s.title}</T>
              </Press>
            ))}
            {mine ? Array.from({ length: Math.max(0, 3 - spot.length) }).map((_, i) => (
              <Press key={'empty' + i} onPress={() => (uploads.length ? router.push('/uploads') : startUpload(account as any, t))} style={{ width: 150, height: 150, borderRadius: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="add" size={26} color={colors.muted} />
              </Press>
            )) : null}
          </RowScroll>
        </View>
      ) : null}
      {section(t('topTracks'), top.slice(0, 3), uploads.length > 3 ? () => router.push(mine ? '/uploads' : { pathname: '/shelf', params: { kind: 'page', m: String(pageId) } }) : undefined)}
      {section(t('allTracks'), latest.slice(0, 3), uploads.length > 3 ? () => router.push(mine ? '/uploads' : { pathname: '/shelf', params: { kind: 'page', m: String(pageId) } }) : undefined)}
      {section(t('reposts'), reposts)}
      {section(t('likesTitle'), likes.slice(0, 3), x.likes.length > 3 ? () => router.push({ pathname: '/shelf', params: { kind: 'likes', m: String(personId) } }) : undefined)}
    </View>
  );
}

/** Pin or unpin one of your songs in Spotlight (max 5). */
export async function toggleSpotlight(personId: number, trackId: number, token: string | null) {
  const now = cache.get(personId) || (await api<Extra>(`/api/app/s/person/${personId}`, { token }));
  const list = now.spotlight.includes(trackId) ? now.spotlight.filter((id) => id !== trackId) : [trackId, ...now.spotlight].slice(0, 5);
  await api('/api/app/s/profile', { method: 'PATCH', body: { spotlight: list }, token });
  cache.set(personId, { ...now, spotlight: list });
  return list.includes(trackId);
}
