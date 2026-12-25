// A radio station card in the app's own black-and-white look: a dark card, the artist's round picture
// with a thin white ring, the name, and the close artists as small overlapping pictures (only the
// ones that have a picture; an artist with nobody close shows alone).
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useCatalog, type Artist } from '../lib/catalog';
import { relatedArtists } from '../lib/radio';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

export function RadioCard({ artist, onPress, size = 176 }: { artist: Artist; onPress: () => void; size?: number }) {
  const { t, rtl } = useSettings();
  const catalog = useCatalog();
  const [near, setNear] = useState<Artist[]>([]);
  useEffect(() => {
    let on = true;
    relatedArtists(artist.id).then((ids) => {
      if (!on) return;
      setNear(ids.map((id) => catalog.artists.find((a) => a.id === id)).filter((a): a is Artist => Boolean(a && (a.avatar || a.cover))).slice(0, 3));
    });
    return () => { on = false; };
  }, [artist.id, catalog.artists]);
  const pic = size * 0.5;
  // The station's name: the artist alone, "Nawal | LuKa" with one other, "LuKa | Others" with more.
  const short = (n: string) => (n || '').split('|')[0].trim() || n;
  const title = near.length === 0 ? short(artist.name) : near.length === 1 ? `${short(artist.name)} | ${short(near[0].name)}` : `${short(artist.name)} | ${t('others')}`;
  const mini = 22;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <Press onPress={onPress} scaleTo={0.95} style={{ width: size }}>
      <LinearGradient colors={['#2b2b2f', '#0d0d0f']} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={{ width: size, height: size, borderRadius: 14, overflow: 'hidden', padding: 12, borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.12)' }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
          <Icon name="radio-outline" size={14} color="rgba(255,255,255,0.75)" />
          <T weight="bold" size={11} style={{ color: 'rgba(255,255,255,0.75)' }}>LuKaWaves {t('radio')}</T>
        </View>
        <View style={{ alignItems: 'center', marginTop: 8 }}>
          <View style={{ width: pic + 6, height: pic + 6, borderRadius: (pic + 6) / 2, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <Image source={{ uri: artist.avatar || artist.cover }} style={{ width: pic, height: pic, borderRadius: pic / 2 }} contentFit="cover" transition={200} />
          </View>
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
          <T weight="bold" size={13} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: '#fff', flex: 1, textAlign: rtl ? 'right' : 'left' }}>{title}</T>
          {near.length ? (
            <View style={{ flexDirection: dir }}>
              {near.map((a, i) => (
                <Image key={a.id} source={{ uri: a.avatar || a.cover }} style={{ width: mini, height: mini, borderRadius: mini / 2, borderWidth: 1.5, borderColor: '#111', [rtl ? 'marginRight' : 'marginLeft']: i ? -9 : 0 }} contentFit="cover" />
              ))}
            </View>
          ) : null}
        </View>
      </LinearGradient>
      <T muted size={13} numberOfLines={2} style={{ marginTop: 8, textAlign: rtl ? 'right' : 'left' }}>{[artist, ...near].map((a) => short(a.name)).join(rtl ? '، ' : ', ')}</T>
    </Press>
  );
}
