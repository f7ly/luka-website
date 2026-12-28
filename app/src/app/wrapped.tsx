// The year on LuKa: minutes, top artists and top songs, as a card to share.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { Avatar, GlassIcon, GlassText, RowCover, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';

const { captureRef } = require('react-native-view-shot') as { captureRef: (ref: any, options: any) => Promise<string> };
type Year = { year: number; plays: number; minutes: number; songs: number; artists: number; topArtists: { id: number; plays: number }[]; topSongs: { id: number; plays: number }[] };

export default function Wrapped() {
  const { t, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<Year | null>(null);
  const card = useRef<any>(null);
  useEffect(() => { api<Year>('/api/app/x/wrapped', { token: account.token }).then(setData).catch(() => setData(null)); }, [account.token]);

  const share = async () => {
    try { const file = await captureRef(card, { format: 'png', quality: 1, result: 'tmpfile' }); await Share.share({ url: file, message: t('wrapped') + ' · LuKaWaves' }); } catch { /* nothing */ }
  };
  const artists = (data?.topArtists || []).map((a) => catalog.artists.find((x) => x.id === a.id)).filter(Boolean);
  const songs = (data?.topSongs || []).map((s) => catalog.byId(s.id)).filter(Boolean);

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 30, paddingHorizontal: 18, gap: 18 }}>
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <GlassIcon icon="chevron-back" flip onPress={() => goBack()} />
          {data ? <GlassText label={t('shareYear')} onPress={share} /> : null}
        </View>
        {!data ? <ActivityIndicator color="#fff" style={{ marginTop: 60 }} /> : (
          <View ref={card} collapsable={false}>
            <LinearGradient colors={['#2c2e34', '#000']} style={{ borderRadius: 24, padding: 24, gap: 22 }}>
              <T weight="bold" size={15} style={{ color: 'rgba(255,255,255,0.7)' }}>{t('wrapped')} {data.year}</T>
              <View>
                <T weight="bold" size={64} style={{ color: '#fff' }}>{data.minutes.toLocaleString('en-US')}</T>
                <T size={16} style={{ color: 'rgba(255,255,255,0.75)' }}>{t('minutesListened')}</T>
              </View>
              {artists.length ? (
                <View style={{ gap: 10 }}>
                  <T weight="bold" size={18} style={{ color: '#fff' }}>{t('topArtists')}</T>
                  {artists.map((a, i) => (
                    <View key={a!.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <T weight="bold" size={18} style={{ color: '#fff', width: 22 }}>{i + 1}</T>
                      <Avatar name={a!.name} uri={a!.avatar || undefined} size={i ? 40 : 56} />
                      <T weight="bold" size={i ? 15 : 18} style={{ color: '#fff', flex: 1 }} numberOfLines={1}>{a!.name}</T>
                    </View>
                  ))}
                </View>
              ) : null}
              {songs.length ? (
                <View style={{ gap: 10 }}>
                  <T weight="bold" size={18} style={{ color: '#fff' }}>{t('topSongs')}</T>
                  {songs.map((s, i) => (
                    <View key={s!.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <T weight="bold" size={16} style={{ color: '#fff', width: 22 }}>{i + 1}</T>
                      <RowCover track={s!} high={44} radius={12} />
                      <T size={15} style={{ color: '#fff', flex: 1 }} numberOfLines={1}>{s!.title}</T>
                    </View>
                  ))}
                </View>
              ) : <T style={{ color: 'rgba(255,255,255,0.55)' }}>{t('nothingYet')}</T>}
              <T weight="bold" size={13} style={{ color: 'rgba(255,255,255,0.6)' }}>LuKaWaves</T>
            </LinearGradient>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
