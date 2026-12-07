// A radio station card, like Spotify: a soft colour, "RADIO" at the top, the artist's round
// picture in the middle between two close artists, and the name large at the bottom.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useCatalog, type Artist } from '../lib/catalog';
import { radioTint, relatedArtists } from '../lib/radio';
import { useSettings } from '../lib/settings';
import { Press, T } from './ui';

export function RadioCard({ artist, onPress, size = 196 }: { artist: Artist; onPress: () => void; size?: number }) {
  const { t, rtl } = useSettings();
  const catalog = useCatalog();
  const [near, setNear] = useState<Artist[]>([]);
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let on = true;
    relatedArtists(artist.id).then((ids) => {
      if (!on) return;
      const found = ids.map((id) => catalog.artists.find((a) => a.id === id)).filter((a): a is Artist => Boolean(a && (a.avatar || a.cover)));
      setNear(found.slice(0, 2));
      setNames(ids.map((id) => catalog.artists.find((a) => a.id === id)?.name).filter((n): n is string => Boolean(n)).slice(0, 4));
    });
    return () => { on = false; };
  }, [artist.id, catalog.artists]);
  const big = size * 0.52, small = size * 0.38;
  const pic = (a: Artist | undefined, d: number, style: object) => (
    <View style={[{ position: 'absolute', width: d, height: d, borderRadius: d / 2, overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.15)' }, style]}>
      {a ? <Image source={{ uri: a.avatar || a.cover }} style={{ width: d, height: d }} contentFit="cover" transition={200} /> : null}
    </View>
  );
  const top = size * 0.2;
  return (
    <Press onPress={onPress} scaleTo={0.95} style={{ width: size }}>
      <View style={{ width: size, height: size, borderRadius: 8, overflow: 'hidden', backgroundColor: radioTint(artist.id) }}>
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 9, paddingTop: 8 }}>
          <Image source={require('../../assets/icon.png')} style={{ width: 16, height: 16, borderRadius: 8 }} />
          <T weight="bold" size={11} style={{ color: '#111', letterSpacing: 1 }}>{t('radio').toUpperCase()}</T>
        </View>
        {/* Like Spotify: the two close artists cut by the card's edges, the artist big in the middle. */}
        {pic(near[0], small, { top: top + (big - small) / 2, left: -small * 0.12 })}
        {pic(near[1], small, { top: top + (big - small) / 2, right: -small * 0.12 })}
        {pic(artist, big, { top: top - 2, left: (size - big) / 2 - 3, width: big + 6, height: big + 6, borderRadius: (big + 6) / 2, borderWidth: 3, borderColor: radioTint(artist.id) })}
        <T weight="bold" size={Math.max(15, Math.min(22, size / Math.max(7, artist.name.length) * 1.6))} numberOfLines={2}
          style={{ position: 'absolute', left: 10, right: 10, bottom: 8, color: '#111', textAlign: rtl ? 'right' : 'left', lineHeight: 24 }}>{artist.name}</T>
      </View>
      {/* Who plays on it, under the card. */}
      <T muted size={13} numberOfLines={2} style={{ marginTop: 8, textAlign: rtl ? 'right' : 'left' }}>{[artist.name, ...names].join(rtl ? '، ' : ', ')}</T>
    </Press>
  );
}
