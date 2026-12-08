// A listener's profile (like SoundCloud): bio and city, play/shuffle, Complete your profile (yours),
// Spotlight (up to 5 pinned songs), Top tracks, Reposts and Likes.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { startUpload } from '../lib/upload';
import { TrackRow } from './TrackRow';
import { useTrackMenu } from './TrackMenu';
import { Icon, Press, T, useRow } from './ui';

type Extra = { bio: string; city: string; spotlight: number[]; likes: number[]; reposts: number[]; plays: Record<string, number> };
const cache = new Map<number, Extra>();
export const forgetProfile = (id: number) => cache.delete(id);

export function ProfileExtras({ personId, pageId, mine, hasPhoto, hasUsername }: { personId: number; pageId: number; mine?: boolean; hasPhoto?: boolean; hasUsername?: boolean }) {
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const player = usePlayer();
  const menu = useTrackMenu();
  const row = useRow();
  const [x, setX] = useState<Extra | null>(cache.get(personId) || null);
  const [more, setMore] = useState(false);
  const [steps, setSteps] = useState(false);
  useEffect(() => { api<Extra>(`/api/app/s/person/${personId}`, { token: account.token }).then((d) => { cache.set(personId, d); setX(d); }).catch(() => {}); }, [personId, account.token]);
  if (!x) return null;
  const pick = (ids: number[]) => ids.map((id) => catalog.byId(id)).filter((s): s is Track => Boolean(s && s.audioUrl));
  const uploads = pageId ? catalog.tracks.filter((s) => s.artistId === pageId) : [];
  const top = [...uploads].sort((a, b) => (x.plays[b.id] || 0) - (x.plays[a.id] || 0)).slice(0, 5);
  const spot = pick(x.spotlight);
  const likes = pick(x.likes).slice(0, 5);
  const reposts = pick(x.reposts).slice(0, 5);
  const done = [hasPhoto, Boolean(x.bio), Boolean(x.city), hasUsername, uploads.length > 0];
  const section = (title: string, list: Track[], all?: () => void) => (list.length ? (
    <View style={{ marginTop: 18 }}>
      <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 4 }]}>
        <T weight="bold" size={20}>{title}</T>
        {all ? <Press onPress={all} hitSlop={8}><T weight="bold" size={13}>{t('seeAllShort')}</T></Press> : null}
      </View>
      {list.map((s) => <TrackRow key={s.id} track={s} list={list} onMenu={menu.open} />)}
    </View>
  ) : null);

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
          <Press onPress={() => player.playList(uploads, undefined, { shuffle: true })} hitSlop={8}><Icon name="shuffle" size={26} /></Press>
          <Press onPress={() => player.playList(uploads, uploads[0].id, { shuffle: false })} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="play" size={26} color={colors.bg} />
          </Press>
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
      {spot.length || (mine && uploads.length) ? (
        <View style={{ marginTop: 18 }}>
          <T weight="bold" size={20} style={{ paddingHorizontal: 16 }}>{t('spotlight')}</T>
          {mine && !spot.length ? <T muted size={13} style={{ paddingHorizontal: 16, marginTop: 4 }}>{t('spotlightHint')}</T> : null}
          {spot.map((s) => <TrackRow key={s.id} track={s} list={spot} onMenu={menu.open} />)}
        </View>
      ) : null}
      {section(t('topTracks'), top, uploads.length > 5 ? () => router.push(mine ? '/uploads' : { pathname: '/artist', params: { id: String(pageId) } }) : undefined)}
      {section(t('reposts'), reposts)}
      {section(t('likesTitle'), likes)}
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
