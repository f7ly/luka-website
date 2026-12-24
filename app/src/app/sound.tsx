// A trdd's sound page, like TikTok's: the cover, the title and artist, how many waves use it,
// play the whole trdd, save the sound, the waves that use it, and "Use this sound" to make one.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Cover, GlassIcon, Icon, Press, T } from '../components/ui';
import { WaveTiles } from '../components/WaveGrid';
import { useAccount } from '../lib/account';
import { peek } from '../lib/api';
import { originalOf, originalTrack } from '../lib/originals';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { listOf, saveSound, short, soundsList, type Sounds, type Wave } from '../lib/waves';
import { startWave } from '../lib/waveDraft';

export default function SoundPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const own = Number(id) < 0;
  const path = own ? `/api/app/w/original/${-Number(id)}` : `/api/app/w/sound/${Number(id)}`;
  const seen = peek<{ waves: Wave[]; count: number }>(path, account.token);
  const [waves, setWaves] = useState<Wave[]>(seen?.waves || []);
  // An original sound opened from a link: known once its waves have come.
  const track = catalog.byId(Number(id)) || (own ? originalTrack(waves.find((w) => w.original?.waveId === -Number(id))?.original) : undefined);
  const [count, setCount] = useState(seen?.count || 0);
  const [saved, setSaved] = useState(Boolean(peek<Sounds>('/api/app/w/sounds', account.token)?.saved.includes(Number(id))));
  useEffect(() => {
    listOf('sound', Number(id), account.token).then((r) => { setWaves(r.waves); setCount(r.count); }).catch(() => {});
    if (account.token) soundsList(account.token).then((r) => setSaved(r.saved.includes(Number(id)))).catch(() => {});
  }, [id, account.token]);
  if (!track) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  const artist = catalog.artistOf(track);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 56, paddingBottom: insets.bottom + 110 }}>
        <View style={{ flexDirection: dir, gap: 16, paddingHorizontal: 16, alignItems: 'center' }}>
          <Cover uri={track.cover} size={112} radius={8} />
          <View style={{ flex: 1, gap: 6 }}>
            <T weight="bold" size={20} numberOfLines={2}>{own ? t('originalSound') : track.title}</T>
            <Press onPress={() => track.artistId && router.push({ pathname: '/wave-profile', params: { kind: 'artist', id: String(track.artistId) } })}><T muted size={14}>{own ? track.title : artist.name}</T></Press>
            <T muted size={13}>{short(count)} {t('wavesWord')}</T>
          </View>
        </View>
        <View style={{ flexDirection: dir, gap: 10, paddingHorizontal: 16, marginTop: 16 }}>
          <Press onPress={() => { if (own) { const w = waves.find((x) => x.id === -Number(id)); if (w) router.push({ pathname: '/wave', params: { id: String(w.id) } }); return; } player.playList([track], track.id); router.push('/player'); }} style={{ flex: 1, flexDirection: 'row', gap: 6, height: 42, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="play" size={16} /><T weight="bold" size={14}>{own ? t('listenWord') : t('listenFullTrdd')}</T>
          </Press>
          {own ? null : <Press onPress={() => { if (!account.token) { router.push('/account'); return; } setSaved(!saved); saveSound(track.id, !saved, account.token); }} style={{ flex: 1, flexDirection: 'row', gap: 6, height: 42, borderRadius: 6, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={saved ? 'bookmark' : 'bookmark-outline'} size={16} color={saved ? '#facd00' : colors.text} /><T weight="bold" size={14}>{saved ? t('soundSaved') : t('saveSound')}</T>
          </Press>}
        </View>
        <View style={{ marginTop: 18 }}>
          {waves.length ? <WaveTiles waves={waves} list={`sound:${track.id}`} width={width} /> : <T muted style={{ textAlign: 'center', marginTop: 30, paddingHorizontal: 30 }}>{t('beFirstWave')}</T>}
        </View>
      </ScrollView>
      <View style={{ position: 'absolute', top: insets.top + 6, ...(rtl ? { right: 12 } : { left: 12 }) }}><GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} /></View>
      {own && !originalOf(track.id)?.open ? null : <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 16, alignItems: 'center' }}>
        <Press onPress={() => (account.token ? startWave(router.push, { sound: String(track.id) }) : router.push('/account'))} scaleTo={0.95}
          style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 26, height: 50, borderRadius: 25, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="videocam" size={18} color="#fff" /><T weight="bold" size={15} style={{ color: '#fff' }}>{t('useThisSound')}</T>
        </Press>
      </View>}
    </View>
  );
}
