// The ♫ tab on an artist's Waves profile, like TikTok's: up to five fans' waves on top, then the artist's trdds, each with
// how many waves use it, its length, and Pinned / New. The artist pins them and picks the fans' waves here.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api, keepAnswer, peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { useHear } from '../lib/hear';
import { clock } from '../lib/player';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';
import { startWave } from '../lib/waveDraft';
import { handWaves, short, type Wave } from '../lib/waves';
import { useTrackMenu } from './TrackMenu';
import { Cover, Icon, Press, T } from './ui';
import { MenuSheet, toast } from './WaveSheets';

export type ArtistMusicData = { mine: boolean; pinned: number[]; fans: Wave[]; uses: Record<string, number>; made: number[]; /** Yours only: the trdds with a featured wave. */ featured?: number[]; seconds: Record<string, number> };
export const musicPath = (id: number) => '/api/app/w/music/' + id;
const NONE: ArtistMusicData = { mine: false, pinned: [], fans: [], uses: {}, made: [], seconds: {} };
const NEW_DAYS = 30;

function Mark({ label }: { label: string }) {
  const { colors } = useSettings();
  return <View style={{ borderWidth: 1, borderColor: colors.theme ? colors.brandInk : colors.faint, borderRadius: 5, paddingHorizontal: 5, height: 18, justifyContent: 'center' }}><T weight="medium" size={12} style={{ color: colors.brandInk }}>{label}</T></View>;
}

function Song({ track, data, state, onHear, onPin }: { track: Track; data: ArtistMusicData; state: string; onHear: () => void; onPin: (id: number, on: boolean) => void }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const menu = useTrackMenu();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const pinned = data.pinned.includes(track.id); const n = data.uses[track.id] || 0; const seconds = data.seconds[track.id] || 0;
  const fresh = Date.now() - Date.parse(track.createdAt) < NEW_DAYS * 864e5;
  // No featured wave on its sound page yet: the red + adds one.
  const missing = data.mine && !(data.featured || []).includes(track.id);
  const open = useSharedValue(state ? 1 : 0); const [out, setOut] = useState(Boolean(state));
  // Heard: two buttons slide out from under the row.
  useEffect(() => { if (state) setOut(true); open.value = withTiming(state ? 1 : 0, { duration: 220, easing: Easing.out(Easing.cubic) }, (done) => { if (done && !state) runOnJS(setOut)(false); }); }, [Boolean(state)]); // eslint-disable-line react-hooks/exhaustive-deps
  const under = useAnimatedStyle(() => ({ height: 48 * open.value, opacity: open.value }));
  const signed = (go: () => void) => () => (account.token ? go() : router.push('/account'));
  const page = () => router.push({ pathname: '/sound', params: { id: String(track.id) } });
  const wave = () => (missing ? router.push({ pathname: '/featured-wave' as any, params: { artist: String(track.artistId), track: String(track.id) } }) : page());
  const side = { width: 40, height: 40, alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
    <View style={{ flexDirection: dir, alignItems: 'flex-start', gap: 12 }}>
      {/* The whole picture, in its own shape; the words beside it all start on one line. */}
      <View style={{ width: 88, height: 72, justifyContent: 'center', alignItems: rtl ? 'flex-end' : 'flex-start' }}><Press onPress={onHear} accessibilityLabel={track.title}>
        <Cover uri={track.cover} ratio={track.coverRatio} size={88} maxHeight={72} natural radius={4} style={{ borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line }} />
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>{state === 'loading' ? <ActivityIndicator color="#fff" /> : <Icon name={state === 'playing' ? 'pause' : 'play'} size={26} color="#fff" />}</View>
      </Press></View>
      <Press onPress={page} scaleTo={0.99} style={{ flex: 1, height: 72, paddingTop: 2 }}>
        <View style={{ gap: 0 }}>
          <T weight="bold" size={16} numberOfLines={1} style={{ lineHeight: 21, textAlign: rtl ? 'right' : 'left' }}>{track.title}</T>
          <T muted size={14} numberOfLines={1} style={{ lineHeight: 20, textAlign: rtl ? 'right' : 'left' }}>{n === 1 ? t('usedByOne') : t('usedByWaves', { n: short(n) })}</T>
        </View>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 6, height: 20, marginTop: 12 }}>
          {seconds ? <T muted size={14}>{clock(seconds).padStart(5, '0')}</T> : null}
          {pinned ? <Mark label={t('pinnedWord')} /> : null}
          {fresh ? <Mark label={t('newWord')} /> : null}
        </View>
      </Press>
      <View style={{ flexDirection: dir, marginTop: -2.5, ...(rtl ? { marginLeft: -10 } : { marginRight: -10 }) }}>
        <Press onPress={wave} style={side} accessibilityLabel={t(missing ? 'featuredAdd' : 'seeItsWaves')}>
          <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.8, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={10} /></View>
          {missing ? <View style={{ position: 'absolute', right: 4, bottom: 4, width: 14, height: 14, borderRadius: 7, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={12} color={colors.brandText} /></View> : null}
        </Press>
        {data.mine ? <Press onPress={() => onPin(track.id, !pinned)} style={side} accessibilityLabel={t(pinned ? 'unpinTrdd' : 'pinTrdd')}>
          <Image source={pinned ? require('../../assets/pin-on.png') : require('../../assets/pin-off.png')} tintColor={pinned ? colors.text : colors.muted} style={{ width: 27, height: 27 }} />
        </Press> : null}
        <Press onPress={() => menu.open(track)} style={side} accessibilityLabel={t('more')}><Icon name="list" size={24} flip /></Press>
      </View>
    </View>
    {out ? <Animated.View style={[{ overflow: 'hidden', flexDirection: dir, gap: 8, paddingTop: 8 }, under]}>
      <Press onPress={signed(() => menu.open(track, { picking: true }))} style={{ flex: 1, flexDirection: dir, gap: 7, height: 40, borderRadius: 20, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="add-circle-outline" size={18} /><T weight="medium" size={15}>{t('addToPlaylist')}</T></Press>
      <Press onPress={signed(() => startWave(router.push, { sound: String(track.id) }))} style={{ flex: 1, flexDirection: dir, gap: 7, height: 40, borderRadius: 20, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="videocam" size={18} color={colors.brandText} /><T weight="bold" size={15} style={{ color: colors.brandText }}>{t('useSoundWord')}</T></Press>
    </Animated.View> : null}
    </View>
  );
}

export function ArtistMusic({ id, name, rows }: { id: number; name: string; /** How many trdds are drawn; the page asks for more as you near its end. */ rows: number }) {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const path = musicPath(id);
  const hear = useHear();
  const [data, setData] = useState<ArtistMusicData | null>(peek<ArtistMusicData>(path, account.token) || null);
  const [shut, setShut] = useState(false);
  const [menu, setMenu] = useState(false);
  const load = useCallback(() => { api<ArtistMusicData>(path, { token: account.token }).then(setData).catch(() => {}); }, [path, account.token]);
  // The trdds are in the phone already: no answer for a while (no network), and they show without the rest.
  const [late, setLate] = useState(false);
  useEffect(() => { const x = setTimeout(() => setLate(true), 3000); return () => clearTimeout(x); }, []);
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
    <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', height: 44, paddingHorizontal: 16 }}>
      <T weight="medium" size={16}>{title}</T><Press onPress={onPress} hitSlop={10} accessibilityLabel={label}><Icon name={icon} size={22} /></Press>
    </View>
  );
  const adder = <Press onPress={pick} accessibilityLabel={t('fanSpotlight')} style={{ width: 72, height: 96, borderRadius: 4, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={26} color={colors.muted} /></Press>;
  // The first time: nothing half there.
  if (!data && !late) return <ActivityIndicator color={colors.muted} style={{ marginTop: 90 }} />;
  return (
    <View style={{ paddingTop: 3 }}>
      {d.mine || d.fans.length ? <>
        {head(t('fanSpotlight'), shut ? 'chevron-down' : 'chevron-up', () => setShut(!shut), t('fanSpotlight'))}
        {shut ? null : <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 10, flexWrap: 'wrap' }}>
          {d.fans.map((w) => (
            <Press key={w.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id), list: 'hand:' + handWaves(d.fans) } })} style={{ width: 72, height: 96, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.raised }}>
              <Image source={{ uri: w.poster || (w.kind === 'photo' ? w.video : '') }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} />
              <View style={{ position: 'absolute', left: 5, bottom: 4, flexDirection: 'row', alignItems: 'center', gap: 2 }}><Icon name="play-outline" size={11} color="#fff" /><T weight="bold" size={11} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{short(w.views)}</T></View>
            </Press>
          ))}
          {d.mine ? adder : null}
          {d.mine && !d.fans.length ? <T muted size={14.5} style={{ flex: 1, lineHeight: 24, marginHorizontal: 4, textAlign: rtl ? 'right' : 'left' }}>{t('fanSpotlightAdd')}</T> : null}
        </View>}
      </> : null}
      {head(t('musicTab'), 'ellipsis-horizontal', () => setMenu(true), t('more'))}
      {songs.length ? songs.slice(0, rows).map((x) => <Song key={x.id} track={x} data={d} state={hear.stateOf(x.id)} onHear={() => hear.toggle(x)} onPin={pin} />)
        : catalog.loading ? <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} /> : <T muted style={{ textAlign: 'center', marginTop: 40 }}>{t('noTrddsYet')}</T>}
      <MenuSheet open={menu} onClose={() => setMenu(false)} title={name} items={[
        { icon: 'person-circle-outline', label: t('artistPageWord'), onPress: () => router.push({ pathname: '/artist', params: { id: String(id) } }) },
        ...(d.mine ? [{ icon: 'cloud-upload-outline', label: t('uploadTrdd'), onPress: () => router.push({ pathname: '/studio-track', params: { id: 'new' } }) }, { icon: 'stats-chart-outline', label: t('studioTab'), onPress: () => router.push('/studio') }] : []),
      ] as any} />
    </View>
  );
}
