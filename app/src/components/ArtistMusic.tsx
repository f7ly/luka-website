// The ♫ tab on an artist's Waves profile, like TikTok's: up to five fans' waves on top, then the artist's trdds, each with
// how many waves use it, its length, and Pinned / New. The artist pins them and picks the fans' waves here.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, keepAnswer, peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { clock, playFrom, usePlayer, useSongState } from '../lib/player';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';
import { startWave } from '../lib/waveDraft';
import { handWaves, short, type Wave } from '../lib/waves';
import { useTrackMenu } from './TrackMenu';
import { Icon, Press, T } from './ui';
import { MenuSheet, toast } from './WaveSheets';

export type ArtistMusicData = { mine: boolean; pinned: number[]; fans: Wave[]; uses: Record<string, number>; made: number[]; seconds: Record<string, number> };
export const musicPath = (id: number) => '/api/app/w/music/' + id;
const RED = '#fe2c55';
const NONE: ArtistMusicData = { mine: false, pinned: [], fans: [], uses: {}, made: [], seconds: {} };
const NEW_DAYS = 30;

function Mark({ label }: { label: string }) {
  return <View style={{ borderWidth: 1, borderColor: 'rgba(254,44,85,0.45)', borderRadius: 5, paddingHorizontal: 6, height: 20, justifyContent: 'center' }}><T weight="medium" size={12} style={{ color: RED }}>{label}</T></View>;
}

function Song({ track, data, songs, onPin }: { track: Track; data: ArtistMusicData; songs: Track[]; onPin: (id: number, on: boolean) => void }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const player = usePlayer();
  const menu = useTrackMenu();
  const state = useSongState(track.id);
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const pinned = data.pinned.includes(track.id); const n = data.uses[track.id] || 0; const seconds = data.seconds[track.id] || 0;
  const fresh = Date.now() - Date.parse(track.createdAt) < NEW_DAYS * 864e5;
  // The artist hasn't made a wave with this one yet: the red + says so.
  const missing = data.mine && !data.made.includes(track.id);
  const wave = () => (data.mine && !missing ? router.push({ pathname: '/sound', params: { id: String(track.id) } }) : account.token ? startWave(router.push, { sound: String(track.id) }) : router.push('/account'));
  const side = { width: 40, height: 40, alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <View style={{ flexDirection: dir, alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
      <Press onPress={() => (state ? player.toggle() : playFrom(songs, track.id))} accessibilityLabel={track.title}>
        <Image source={{ uri: track.cover }} style={{ width: 72, height: 72, borderRadius: 5, backgroundColor: colors.raised }} contentFit="cover" transition={150} recyclingKey={String(track.id)} />
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}><Icon name={state === 'playing' ? 'pause' : 'play'} size={26} color="#fff" /></View>
      </Press>
      <Press onPress={() => router.push({ pathname: '/sound', params: { id: String(track.id) } })} scaleTo={0.99} style={{ flex: 1, height: 72, justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <T weight="bold" size={15.5} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{track.title}</T>
          <T muted size={13} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{n === 1 ? t('usedByOne') : t('usedByWaves', { n: short(n) })}</T>
        </View>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 6, height: 20 }}>
          {seconds ? <T muted size={13}>{clock(seconds).padStart(5, '0')}</T> : null}
          {pinned ? <Mark label={t('pinnedWord')} /> : null}
          {fresh ? <Mark label={t('newWord')} /> : null}
        </View>
      </Press>
      <View style={{ flexDirection: dir, marginHorizontal: -6 }}>
        <Press onPress={wave} style={side} accessibilityLabel={t(data.mine && !missing ? 'seeItsWaves' : 'makeWaveWith')}>
          <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.8, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={10} /></View>
          {missing ? <View style={{ position: 'absolute', right: 4, bottom: 4, width: 14, height: 14, borderRadius: 7, backgroundColor: RED, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={12} color="#fff" /></View> : null}
        </Press>
        {data.mine ? <Press onPress={() => onPin(track.id, !pinned)} style={side} accessibilityLabel={t(pinned ? 'unpinTrdd' : 'pinTrdd')}>
          <Image source={pinned ? require('../../assets/pin-on.png') : require('../../assets/pin-off.png')} tintColor={pinned ? colors.text : colors.muted} style={{ width: 27, height: 27 }} />
        </Press> : null}
        <Press onPress={() => menu.open(track)} style={side} accessibilityLabel={t('more')}><Icon name="list" size={24} flip /></Press>
      </View>
    </View>
  );
}

export function ArtistMusic({ id, name, rows }: { id: number; name: string; /** How many trdds are drawn; the page asks for more as you near its end. */ rows: number }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const path = musicPath(id);
  const [data, setData] = useState<ArtistMusicData | null>(peek<ArtistMusicData>(path, account.token) || null);
  const [shut, setShut] = useState(false);
  const [menu, setMenu] = useState(false);
  const load = useCallback(() => { api<ArtistMusicData>(path, { token: account.token }).then(setData).catch(() => {}); }, [path, account.token]);
  useEffect(load, [load]);
  useFresh(load);
  const d = data || NONE;
  const songs = useMemo(() => {
    const at = (x: Track) => { const i = d.pinned.indexOf(x.id); return i < 0 ? 99 : i; };
    return [...catalog.songsOf(id)].sort((a, b) => at(a) - at(b) || String(b.createdAt).localeCompare(String(a.createdAt)) || b.id - a.id);
  }, [catalog, id, d.pinned]);
  const pin = async (track: number, on: boolean) => {
    if (!data) return;
    const next = { ...data, pinned: on ? [track, ...data.pinned] : data.pinned.filter((x) => x !== track) };
    if (on && data.pinned.length >= 3) { toast(t('pinThree')); return; }
    setData(next); keepAnswer(path, account.token, next);
    try { await api(path + '/pin', { method: 'PUT', token: account.token, body: { trackId: track, on } }); } catch (e: any) { toast(e?.message || t('somethingWrong')); load(); }
  };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const pick = () => router.push({ pathname: '/fan-spotlight' as any, params: { id: String(id) } });
  const head = (title: string, icon: any, onPress: () => void, label: string) => (
    <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 }}>
      <T weight="medium" size={16}>{title}</T><Press onPress={onPress} hitSlop={10} accessibilityLabel={label}><Icon name={icon} size={22} /></Press>
    </View>
  );
  const adder = <Press onPress={pick} accessibilityLabel={t('fanSpotlight')} style={{ width: 72, height: 96, borderRadius: 5, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={26} color={colors.muted} /></Press>;
  return (
    <View>
      {d.mine || d.fans.length ? <>
        {head(t('fanSpotlight'), shut ? 'chevron-down' : 'chevron-up', () => setShut(!shut), t('fanSpotlight'))}
        {shut ? null : <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 6, flexWrap: 'wrap' }}>
          {d.fans.map((w) => (
            <Press key={w.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id), list: 'hand:' + handWaves(d.fans) } })} style={{ width: 72, height: 96, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.raised }}>
              <Image source={{ uri: w.poster || (w.kind === 'photo' ? w.video : '') }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} />
              <View style={{ position: 'absolute', left: 5, bottom: 4, flexDirection: 'row', alignItems: 'center', gap: 2 }}><Icon name="play-outline" size={11} color="#fff" /><T weight="bold" size={11} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{short(w.views)}</T></View>
            </Press>
          ))}
          {d.mine ? adder : null}
          {d.mine && !d.fans.length ? <T muted size={14.5} style={{ flex: 1, lineHeight: 21, textAlign: rtl ? 'right' : 'left' }}>{t('fanSpotlightAdd')}</T> : null}
        </View>}
      </> : null}
      {head(t('musicTab'), 'ellipsis-horizontal', () => setMenu(true), t('more'))}
      {songs.length ? songs.slice(0, rows).map((x) => <Song key={x.id} track={x} data={d} songs={songs} onPin={pin} />)
        : catalog.loading ? <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} /> : <T muted style={{ textAlign: 'center', marginTop: 40 }}>{t('noTrddsYet')}</T>}
      <MenuSheet open={menu} onClose={() => setMenu(false)} title={name} items={[
        { icon: 'person-circle-outline', label: t('artistPageWord'), onPress: () => router.push({ pathname: '/artist', params: { id: String(id) } }) },
        ...(d.mine ? [{ icon: 'cloud-upload-outline', label: t('uploadTrdd'), onPress: () => router.push({ pathname: '/studio-track', params: { id: 'new' } }) }, { icon: 'stats-chart-outline', label: t('studioTab'), onPress: () => router.push('/studio') }] : []),
      ] as any} />
    </View>
  );
}
