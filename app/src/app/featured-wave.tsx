// The artist picks one of their own waves with a trdd to come first on its sound page, like TikTok's featured video.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { musicPath, type ArtistMusicData } from '../components/ArtistMusic';
import { Icon, Press, T } from '../components/ui';
import { MenuSheet, toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, keepAnswer, peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useFresh } from '../lib/fresh';
import { useSettings } from '../lib/settings';
import { startWave } from '../lib/waveDraft';
import { short, type Wave } from '../lib/waves';

export default function FeaturedWave() {
  const { artist, track } = useLocalSearchParams<{ artist: string; track: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const song = useCatalog().byId(Number(track));
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const path = musicPath(Number(artist));
  const [waves, setWaves] = useState<Wave[] | null>(null);
  const [now, setNow] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [none, setNone] = useState(false);
  // No answer yet: asked again by itself. A wave made from here shows on coming back.
  const load = useCallback(() => api<{ waves: Wave[]; featured: number }>(`${path}/own?track=${Number(track)}`, { token: account.token }).then((r) => { setWaves(r.waves); setNow(r.featured); setPicked((p) => p ?? r.featured); return r; }), [path, track, account.token]);
  useEffect(() => {
    let on = true; let timer: any;
    const ask = () => load().then((r) => { if (on && !r.waves.length) setNone(true); }).catch(() => { if (on) timer = setTimeout(ask, 4000); });
    ask(); return () => { on = false; clearTimeout(timer); };
  }, [load]);
  useFresh(() => load().catch(() => {}));
  const changed = picked !== null && picked !== now;
  const save = async () => {
    setBusy(true);
    try {
      await api(path + '/featured', { method: 'PUT', token: account.token, body: { trackId: Number(track), waveId: picked } });
      const kept = peek<ArtistMusicData>(path, account.token);
      if (kept) { const others = (kept.featured || []).filter((x) => x !== Number(track)); keepAnswer(path, account.token, { ...kept, featured: picked ? [...others, Number(track)] : others }); }
      goBack();
    } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  const make = () => startWave(router.push, { sound: String(track) });
  const upload = () => router.push({ pathname: '/wave-gallery', params: { sound: String(track) } });
  const w = (width - 3) / 3;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', height: 44, paddingHorizontal: 16 }}>
        <Press onPress={() => goBack()} hitSlop={10} style={{ width: 64, alignItems: rtl ? 'flex-end' : 'flex-start' }}><T size={16}>{t('cancel')}</T></Press>
        <T weight="bold" size={17} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{t('featuredSelect')}</T>
        <Press onPress={save} disabled={busy || !changed} hitSlop={10} style={{ width: 64, alignItems: rtl ? 'flex-start' : 'flex-end' }}>{busy ? <ActivityIndicator color={colors.muted} /> : <T weight="bold" size={16} style={{ color: colors.brandInk, opacity: changed ? 1 : 0.4 }}>{t('save')}</T>}</Press>
      </View>
      <T muted size={14} style={{ textAlign: 'center', lineHeight: 20, paddingHorizontal: 32, paddingTop: 10, paddingBottom: 16 }}>{t('featuredHint', { name: song?.title || '' })}</T>
      {!waves ? <ActivityIndicator color={colors.muted} style={{ marginTop: 60 }} /> : (
        <ScrollView contentContainerStyle={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 1.5, paddingBottom: insets.bottom + 30 }}>
          <Press onPress={make} accessibilityLabel={t('makeWaveWith')} scaleTo={0.97} style={{ width: w, height: w * 1.33, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="camera" size={30} color={colors.muted} /></Press>
          {waves.map((x) => { const on = picked === x.id; return (
            <Press key={x.id} onPress={() => setPicked(on ? 0 : x.id)} scaleTo={0.97} accessibilityLabel={x.caption || t('wavesTitle')} style={{ width: w, height: w * 1.33, backgroundColor: colors.raised }}>
              <Image source={{ uri: x.poster || (x.kind === 'photo' ? x.video : '') }} style={{ width: '100%', height: '100%', opacity: on ? 0.6 : 1 }} contentFit="cover" />
              <View style={{ position: 'absolute', right: 6, top: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: '#fff', backgroundColor: on ? colors.over : 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' }}>{on ? <Icon name="checkmark" size={15} color={colors.overText} /> : null}</View>
              <View style={{ position: 'absolute', left: 6, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 3 }}><Icon name="play-outline" size={13} color="#fff" /><T weight="bold" size={12} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{short(x.views)}</T></View>
            </Press>
          ); })}
        </ScrollView>
      )}
      <MenuSheet open={none} onClose={() => setNone(false)} title={t('featuredNone')} items={[{ icon: 'camera-outline', label: t('makeWave2'), onPress: make }, { icon: 'cloud-upload-outline', label: t('uploadWave2'), onPress: upload }]} />
    </View>
  );
}
