// A listener's profile under its waves: their top tracks, Spotlight (up to 5 pinned songs), everything they put up, reposts and likes.
import { RowScroll } from './WaveSheets';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { ground } from '../lib/themes';
import { startUpload } from '../lib/upload';
import { SongCard, TracksHead } from './FaceTop';
import { shortName } from './MixCard';
import { PartTitle, SIDE } from './MusicParts';
import { Shelf } from './Shelf';
import { useTrackMenu } from './TrackMenu';
import { TrackRow } from './TrackRow';
import { Icon, Press, T, useRow, WholeCover } from './ui';
import { Band } from './Wave';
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

/** What someone put on their profile: what is known at once, then what the server says. */
export function useProfileExtra(personId: number) {
  const account = useAccount(); const none: Extra = { bio: '', city: '', spotlight: [], likes: [], reposts: [], plays: {} };
  const known = () => cache.get(personId) || (personId ? peek<Extra>(`/api/app/s/person/${personId}`, account.token) : null) || none;
  const [kept, keep] = useState(() => ({ id: personId, x: known() })); const setX = (x: Extra) => keep({ id: personId, x });
  useEffect(() => { const f = () => { const c = cache.get(personId); if (c) setX(c); }; watchers.add(f); return () => { watchers.delete(f); }; }, [personId]);
  const read = () => { if (personId) api<Extra>(`/api/app/s/person/${personId}`, { token: account.token }).then((r) => { const d = { ...r, spotlight: r.spotlight || [], likes: r.likes || [], reposts: r.reposts || [], plays: r.plays || {} }; cache.set(personId, d); setX(d); }).catch(() => {}); };
  useEffect(read, [personId, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(read);
  return kept.id === personId ? kept.x : known();
}

/** Under the waves of a profile: their top tracks, Spotlight, everything they put up, reposts, and what they liked. */
export function ProfileExtras({ personId, pageId, name, x, mine }: { personId: number; pageId: number; /** Whose it is. */ name: string; x: Extra; mine?: boolean }) {
  const { t, colors } = useSettings(); const catalog = useCatalog(); const account = useAccount(); const player = usePlayer(); const menu = useTrackMenu(); const row = useRow();
  const pick = (ids: number[]) => ids.map((id) => catalog.byId(id)).filter((s): s is Track => Boolean(s && s.audioUrl));
  const uploads = pageId ? catalog.songsOf(pageId) : [];
  const top = [...uploads].sort((a, b) => (x.plays[b.id] || 0) - (x.plays[a.id] || 0)).slice(0, 3);
  const spot = pick(x.spotlight); const liked = pick(x.likes); const likes = liked.slice(0, 3); const reposts = pick(x.reposts).slice(0, 5);
  const latest = [...uploads].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const here = Boolean(player.current && uploads.some((s) => s.id === player.current?.id));
  const all = () => router.push(mine ? '/uploads' : { pathname: '/shelf', params: { kind: 'page', m: String(pageId) } });
  const rows = (list: Track[]) => list.map((s) => <TrackRow key={s.id} track={s} list={list} plays={x.plays[s.id]} onMenu={menu.open} />);
  return (
    <View>
      {uploads.length ? (
        <View style={{ marginBottom: 28 }}>
          <TracksHead title={t('topTracks')} playing={here && player.playing} onPlay={() => (here ? player.toggle() : player.playList(uploads, uploads[0].id, { shuffle: false }))}
            onShuffle={uploads.length > 1 ? () => player.playList(uploads, undefined, { shuffle: true }) : undefined} />
          {rows(top)}
        </View>
      ) : null}

      {/* Spotlight: up to 5 songs pinned to the top (pin from a song's menu); only its owner sees the empty places. */}
      {spot.length || mine ? (
        <View style={{ marginBottom: 24 }}>
          <PartTitle title={t('spotlight')} />
          <RowScroll contentContainerStyle={[row, { gap: 12, paddingHorizontal: SIDE, paddingTop: 12, alignItems: 'flex-start' }]}>
            {spot.map((s) => (
              <Press key={s.id} onPress={() => player.playList(spot, s.id)} onLongPress={() => menu.open(s)} scaleTo={0.95} accessibilityLabel={s.title}>
                <WholeCover track={s} room={{ width: 224, height: 112 }} radius={20} />
              </Press>
            ))}
            {mine ? Array.from({ length: Math.max(0, 3 - spot.length) }).map((_, i) => (
              <Press key={'empty' + i} onPress={() => (uploads.length ? router.push('/uploads') : startUpload(account as any, t))} accessibilityLabel={t('add')} style={{ width: 112, height: 112, borderRadius: 20, backgroundColor: ground(colors, '#141518', '#f0f1f4', 'raised'), alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="add" size={26} color={colors.muted} />
              </Press>
            )) : null}
          </RowScroll>
        </View>
      ) : null}

      {latest.length ? (
        <Shelf title={t('everythingBy', { name: shortName(name) })} gap={12} onShowAll={uploads.length > 3 ? all : undefined}>
          {latest.slice(0, 12).map((s) => <SongCard key={s.id} track={s} under={catalog.artistOf(s).name} onPress={() => player.playList(latest, s.id)} onHold={() => menu.open(s)} />)}
        </Shelf>
      ) : null}
      {reposts.length ? <View style={{ marginTop: 14, marginBottom: 16 }}><PartTitle title={t('reposts')} /><View style={{ height: 6 }} />{rows(reposts)}</View> : null}
      {likes.length ? (
        <Band>
          <PartTitle title={t('likesTitle')} onAll={x.likes.length > 3 ? () => router.push({ pathname: '/shelf', params: { kind: 'likes', m: String(personId) } }) : undefined} />
          <View style={{ height: 6 }} />{likes.map((s) => <TrackRow key={s.id} track={s} list={likes} onMenu={menu.open} />)}
        </Band>
      ) : null}
    </View>
  );
}

/** What is left to do on your profile, on the page where it's done. */
export function CompleteProfile({ done }: { /** A picture, a bio, a city and a @username. */ done: [boolean, boolean, boolean, boolean] }) {
  const { t, colors } = useSettings(); const row = useRow(); const account = useAccount(); const catalog = useCatalog(); const [open, setOpen] = useState(false);
  const pageId = Number(account.listener?.artist?.id || account.listener?.uploadsPage) || 0;
  const all = [...done, pageId ? catalog.songsOf(pageId).length > 0 : false]; const n = all.filter(Boolean).length;
  if (n === 5) return null;
  return (
    <Press onPress={() => setOpen(!open)} scaleTo={0.99} style={{ marginHorizontal: 16, marginTop: 24, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 22, backgroundColor: colors.raised, gap: 8 }}>
      <View style={[row, { alignItems: 'center' }]}>
        <View style={{ flex: 1 }}><T weight="bold" size={15}>{t('completeProfile')}</T><T muted size={13}>{t('stepsDone', { n })}</T></View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} />
      </View>
      {open ? (['stepPhoto', 'stepBio', 'stepCity', 'stepUsername', 'stepUpload'] as const).map((step, i) => {
        const line = <><Icon name={all[i] ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={all[i] ? colors.text : colors.muted} /><T size={14} style={{ flex: 1, textDecorationLine: all[i] ? 'line-through' : 'none', opacity: all[i] ? 0.6 : 1 }}>{t(step)}</T></>;
        const style = [row, { alignItems: 'center' as const, gap: 10, paddingVertical: 6 }];
        return step === 'stepUpload' && !all[i] ? <Press key={step} onPress={() => startUpload(account as any, t)} style={style}>{line}</Press> : <View key={step} style={style}>{line}</View>;
      }) : null}
    </Press>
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
