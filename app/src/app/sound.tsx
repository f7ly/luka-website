// A trdd's sound page, like TikTok's: its name in the search box, the round cover with play beside the title, the artist,
// how many posts use it, add to playlist and save, the waves that use it (the artist's pick first), and "Use sound".
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shareTrack } from '../components/ShareSheet';
import { useTrackMenu } from '../components/TrackMenu';
import { Avatar, Icon, Press, T } from '../components/ui';
import { WaveTiles } from '../components/WaveGrid';
import { useAccount } from '../lib/account';
import { peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useFresh } from '../lib/fresh';
import { useHear } from '../lib/hear';
import { originalOf, originalTrack } from '../lib/originals';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { startWave } from '../lib/waveDraft';
import { listOf, saveSound, short, soundsList, type SoundWaves, type Sounds } from '../lib/waves';

const GAP = 1.5;

export default function SoundPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
  const hear = useHear();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const own = Number(id) < 0;
  const path = own ? `/api/app/w/original/${-Number(id)}` : `/api/app/w/sound/${Number(id)}`;
  const [data, setData] = useState<SoundWaves | null>(peek<SoundWaves>(path, account.token) || null);
  const [saved, setSaved] = useState(Boolean(peek<Sounds>('/api/app/w/sounds', account.token)?.saved.includes(Number(id))));
  const load = () => listOf('sound', Number(id), account.token).then(setData);
  // No answer yet: asked again by itself.
  useEffect(() => {
    let on = true; let timer: any;
    const ask = () => load().catch(() => { if (on) timer = setTimeout(ask, 4000); });
    ask();
    if (account.token) soundsList(account.token).then((r) => { if (on) setSaved(r.saved.includes(Number(id))); }).catch(() => {});
    return () => { on = false; clearTimeout(timer); };
  }, [id, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(() => load().catch(() => {}));
  const waves = data?.waves || [];
  // An original sound opened from a link: known once its waves have come.
  const original = own ? waves.find((w) => w.original?.waveId === -Number(id))?.original || originalOf(Number(id)) : undefined;
  const track = catalog.byId(Number(id)) || (own ? originalTrack(original) : undefined);
  const w = (width - GAP * 2) / 3; const cell = { width: w, height: w * 1.33, backgroundColor: colors.raised };
  const back = <Press onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10} accessibilityLabel={t('back')} style={{ width: 24 }}><Icon name="chevron-back" size={28} flip /></Press>;
  if (!track) return <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 14, paddingHorizontal: 12 }}>{back}{data && !catalog.loading ? <T muted style={{ textAlign: 'center', marginTop: 120 }}>{t('noTrddsYet')}</T> : <ActivityIndicator color={colors.muted} style={{ marginTop: 120 }} />}</View>;
  const artist = catalog.artistOf(track); const title = own ? t('originalSound') : track.title;
  const state = hear.stateOf(track.id);
  const signed = (go: () => void) => () => (account.token ? go() : router.push('/account'));
  const toArtist = () => { if (!own) { if (track.artistId) router.push({ pathname: '/wave-profile', params: { kind: 'artist', id: String(track.artistId) } }); return; } if (original) router.push({ pathname: '/wave', params: { id: String(original.waveId) } }); };
  const pill = (label: string, icon: any, color: string, onPress: () => void) => (
    <Press onPress={onPress} style={{ flex: 1, flexDirection: dir, gap: 7, height: 40, borderRadius: 20, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={17} color={color} /><T weight="medium" size={15} numberOfLines={1}>{label}</T></Press>
  );
  const pick = () => router.push({ pathname: '/featured-wave' as any, params: { artist: String(track.artistId), track: String(track.id) } });
  const adder = data?.mine && !data.featured ? (
    <Press onPress={pick} scaleTo={0.97} style={[cell, { alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 }]}><Icon name="add" size={28} /><T weight="medium" size={13} style={{ textAlign: 'center' }}>{t('featuredAdd')}</T></Press>
  ) : null;
  const canUse = !own || Boolean(originalOf(track.id)?.open);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingTop: insets.top + 6, paddingBottom: 10, paddingHorizontal: 12 }}>
        {back}
        <Press onPress={() => router.push({ pathname: '/wave-search', params: { q: own ? track.title : `${track.title} ${artist.name}` } })} accessibilityLabel={t('search')} scaleTo={0.99} style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 8, height: 36, borderRadius: 8, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 10 }}>
          <Icon name="search" size={17} color={colors.muted} /><T size={15} numberOfLines={1} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{title}</T>
        </Press>
        {own ? null : <Press onPress={() => shareTrack(track)} hitSlop={10} accessibilityLabel={t('share')}><Icon name="arrow-redo-outline" size={25} flip /></Press>}
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 100 }}>
        <View style={{ flexDirection: dir, gap: 14, paddingHorizontal: 16, alignItems: 'center' }}>
          <Press onPress={() => hear.toggle(track)} accessibilityLabel={t(state && state !== 'paused' ? 'pause' : 'play')}>
            <Image source={{ uri: track.cover }} style={{ width: 78, height: 78, borderRadius: 39, backgroundColor: colors.raised }} contentFit="cover" transition={150} />
          </Press>
          <View style={{ flex: 1, gap: 5 }}>
            <Press onPress={() => hear.toggle(track)} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
              <T weight="bold" size={20} numberOfLines={2} style={{ flexShrink: 1, lineHeight: 25, textAlign: rtl ? 'right' : 'left' }}>{title}</T>
              <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' }}>{state === 'loading' ? <ActivityIndicator size="small" color={colors.bg} style={{ transform: [{ scale: 0.6 }] }} /> : <Icon name={state === 'playing' ? 'pause' : 'play'} size={11} color={colors.bg} />}</View>
            </Press>
            <Press onPress={toArtist} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>
              <Avatar name={own ? track.title : artist.name} uri={(own ? '' : artist.avatar) || undefined} size={24} /><T weight="medium" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{own ? track.title : artist.name}</T>
            </Press>
            <T muted size={14.5} style={{ textAlign: rtl ? 'right' : 'left' }}>{data ? short(data.count) : '–'} {t('postsWord')}</T>
          </View>
        </View>
        {own ? null : <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 16, marginTop: 16 }}>
          {pill(t('addToPlaylist'), 'add-circle-outline', colors.text, signed(() => menu.open(track, { picking: true })))}
          {pill(t(saved ? 'soundSaved' : 'saveSound'), saved ? 'bookmark' : 'bookmark-outline', saved ? '#facd00' : colors.text, signed(() => { setSaved(!saved); saveSound(track.id, !saved, account.token); }))}
        </View>}
        <View style={{ marginTop: 20 }}>
          {!data ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>{Array.from({ length: 12 }, (_, i) => <View key={i} style={[cell, { opacity: 0.7 }]} />)}</View>
            : waves.length || adder ? <WaveTiles waves={waves} list={`sound:${track.id}`} width={width} gap={GAP} first={adder} tag={data.featured ? { id: data.featured, label: t('featuredTag'), onEdit: data.mine ? pick : undefined } : undefined} />
            : <T muted style={{ textAlign: 'center', marginTop: 30, paddingHorizontal: 30 }}>{t('beFirstWave')}</T>}
        </View>
      </ScrollView>
      {own && !canUse ? null : <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 10, flexDirection: dir, gap: 8 }}>
        {own ? null : <Press onPress={() => { hear.stop(); player.playList([track], track.id); router.push('/player'); }} scaleTo={0.97} style={{ flex: 1, flexDirection: dir, gap: 7, height: 52, borderRadius: 26, backgroundColor: '#fff', borderWidth: colors.dark ? 0 : 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="headset" size={19} color="#000" /><T weight="bold" size={15.5} style={{ color: '#000' }}>{t('fullTrdd')}</T>
        </Press>}
        <Press onPress={signed(() => startWave(router.push, { sound: String(track.id) }))} scaleTo={0.97} style={{ flex: 1, flexDirection: dir, gap: 7, height: 52, borderRadius: 26, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="videocam" size={20} color="#fff" /><T weight="bold" size={15.5} style={{ color: '#fff' }}>{t('useSoundWord')}</T>
        </Press>
      </View>}
    </View>
  );
}
