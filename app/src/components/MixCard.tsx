// A mix made for this account (from what it plays most): LuKa's dark card with the artist's
// picture, and the close artists in it as small pictures.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { View } from 'react-native';
import { useCatalog, type Artist } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';

export const shortName = (n: string) => (n || '').split('|')[0].trim() || n;

export function MixCard({ artist, close, onPress, size = 176 }: { artist: Artist; close: number[]; onPress: () => void; size?: number }) {
  const { t, rtl } = useSettings();
  const catalog = useCatalog();
  const near = close.map((id) => catalog.artists.find((a) => a.id === id)).filter((a): a is Artist => Boolean(a && (a.avatar || a.cover))).slice(0, 3);
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <Press onPress={onPress} scaleTo={0.95} style={{ width: size }}>
      <View style={{ width: size, height: size, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111' }}>
        <Image source={{ uri: artist.avatar || artist.cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" transition={200} />
        <LinearGradient colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.25)', 'rgba(0,0,0,0.85)']} locations={[0, 0.5, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 5, margin: 10, alignSelf: rtl ? 'flex-end' : 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <Icon name="sparkles" size={11} color="#fff" />
          <T weight="bold" size={10} style={{ color: '#fff' }}>{t('madeForYou')}</T>
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, padding: 10 }}>
          <T weight="bold" size={14} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: '#fff', flex: 1, textAlign: rtl ? 'right' : 'left' }}>{t('mixTitle', { name: shortName(artist.name) })}</T>
          {near.length ? (
            <View style={{ flexDirection: dir }}>
              {near.map((a, i) => <Image key={a.id} source={{ uri: a.avatar || a.cover }} style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#111', [rtl ? 'marginRight' : 'marginLeft']: i ? -8 : 0 }} contentFit="cover" />)}
            </View>
          ) : null}
        </View>
      </View>
      <T muted size={13} numberOfLines={2} style={{ marginTop: 8, textAlign: rtl ? 'right' : 'left' }}>{[artist, ...near].map((a) => shortName(a.name)).join(rtl ? '، ' : ', ')}</T>
    </Press>
  );
}
