// Fan Spotlight: the artist picks up to five waves others made with their trdds; they show over the trdds on their profile.
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { musicPath, type ArtistMusicData } from '../components/ArtistMusic';
import { Icon, Press, T } from '../components/ui';
import { toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api, keepAnswer, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { short, type Wave } from '../lib/waves';

export default function FanSpotlight() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const path = musicPath(Number(id));
  const now = peek<ArtistMusicData>(path, account.token);
  const [waves, setWaves] = useState<Wave[] | null>(null);
  const [picked, setPicked] = useState<number[]>((now?.fans || []).map((w) => w.id));
  const [busy, setBusy] = useState(false);
  // No answer yet: asked again by itself.
  useEffect(() => {
    let on = true; let timer: any;
    const ask = () => api<{ waves: Wave[] }>(path + '/fans', { token: account.token }).then((r) => { if (!on) return; const have = new Set(r.waves.map((w) => w.id)); setWaves([...(now?.fans || []).filter((w) => !have.has(w.id)), ...r.waves]); }).catch(() => { if (on) timer = setTimeout(ask, 4000); });
    ask(); return () => { on = false; clearTimeout(timer); };
  }, [path, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const tap = (w: number) => { if (picked.includes(w)) setPicked(picked.filter((x) => x !== w)); else if (picked.length >= 5) toast(t('fanFive')); else setPicked([...picked, w]); };
  const save = async () => {
    setBusy(true);
    try {
      const r = await api<{ waves: number[] }>(path + '/spotlight', { method: 'PUT', token: account.token, body: { waves: picked } });
      if (now) keepAnswer(path, account.token, { ...now, fans: r.waves.map((x) => waves?.find((w) => w.id === x)).filter(Boolean) });
      goBack();
    } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  const w = (width - 4) / 3;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 6 }}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', height: 44, paddingHorizontal: 16 }}>
        <Press onPress={() => goBack()} hitSlop={10} accessibilityLabel={t('back')} style={{ width: 60 }}><Icon name="chevron-back" size={28} flip /></Press>
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('fanSpotlight')}</T>
        <Press onPress={save} disabled={busy || !waves} hitSlop={10} style={{ width: 60, alignItems: rtl ? 'flex-start' : 'flex-end' }}>{busy ? <ActivityIndicator color={colors.muted} /> : <T weight="bold" size={16} style={{ color: colors.brandInk, opacity: waves ? 1 : 0.4 }}>{t('save')}</T>}</Press>
      </View>
      {!waves ? <ActivityIndicator color={colors.muted} style={{ marginTop: 60 }} /> : !waves.length ? <T muted style={{ textAlign: 'center', marginTop: 80, paddingHorizontal: 40 }}>{t('fanSpotlightNone')}</T> : (
        <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2, paddingTop: 8, paddingBottom: insets.bottom + 30 }}>
          {waves.map((x) => { const at = picked.indexOf(x.id); return (
            <Press key={x.id} onPress={() => tap(x.id)} scaleTo={0.97} style={{ width: w, height: w * 1.33, backgroundColor: colors.raised }}>
              <Image source={{ uri: x.poster || (x.kind === 'photo' ? x.video : '') }} style={{ width: '100%', height: '100%', opacity: at < 0 ? 1 : 0.6 }} contentFit="cover" />
              <View style={{ position: 'absolute', right: 6, top: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: '#fff', backgroundColor: at < 0 ? 'rgba(0,0,0,0.25)' : colors.over, alignItems: 'center', justifyContent: 'center' }}>{at < 0 ? null : <T weight="bold" size={13} style={{ color: '#fff' }}>{at + 1}</T>}</View>
              <View style={{ position: 'absolute', left: 6, bottom: 5 }}><T weight="bold" size={12} numberOfLines={1} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>▷ {short(x.views)}</T></View>
            </Press>
          ); })}
        </ScrollView>
      )}
    </View>
  );
}
