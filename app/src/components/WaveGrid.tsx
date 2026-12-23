// Waves as a grid of tall tiles (three across) with the views on each, like a TikTok profile.
// Tapping one opens the list from that wave.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useAccount } from '../lib/account';
import { peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { handWaves, listOf, short, type Wave } from '../lib/waves';
import { Icon, Press, T } from './ui';

export function WaveTiles({ waves, list, width, columns = 3, open }: { waves: Wave[]; list: string; width: number; columns?: number; /** Instead of opening the wave. */ open?: (w: Wave) => void }) {
  const { colors, t } = useSettings();
  const pinned = t('pinnedWord');
  const gap = 2;
  const w = (width - gap * (columns - 1)) / columns;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {waves.map((x) => (
        <Press key={x.id} onPress={() => (open ? open(x) : router.push({ pathname: '/wave', params: { id: String(x.id), list: list || 'hand:' + handWaves(waves) } }))} scaleTo={0.97} style={{ width: w, height: w * 1.33, backgroundColor: colors.raised }}>
          {(x.poster || (x.kind === 'photo' ? x.video : '')) ? <Image source={{ uri: x.poster || x.video }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={180} /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={26} color={colors.muted} /></View>}
          {x.kind === 'photo' ? <View style={{ position: 'absolute', right: 6, top: 6 }}><Icon name="images" size={15} color="#fff" /></View> : null}
          {/* Pinned to the top of the profile, like TikTok. */}
          {x.pinned ? (
            <View style={{ position: 'absolute', left: 6, top: 6, paddingHorizontal: 6, height: 20, borderRadius: 4, backgroundColor: '#fe2c55', justifyContent: 'center' }}>
              <T weight="bold" size={11} style={{ color: '#fff' }}>{pinned}</T>
            </View>
          ) : null}
          <View style={{ position: 'absolute', left: 6, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Icon name="play-outline" size={13} color="#fff" />
            <T weight="bold" size={12} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{short(x.views)}</T>
          </View>
          {x.state ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: x.state === 'checking' ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
            <Icon name={x.state === 'checking' ? 'shield-checkmark' : 'alert-circle'} size={24} color={x.state === 'checking' ? '#fff' : '#fe2c55'} />
            <T weight="bold" size={12} style={{ color: '#fff' }}>{t(x.state === 'checking' ? 'checkingWord' : 'waveBlocked')}</T>
          </View> : null}
        </Press>
      ))}
    </View>
  );
}

/** A profile's Waves section (a person or an artist page). Shows nothing when there are none. */
export function ProfileWaves({ kind, id, title }: { kind: 'person' | 'artist'; id: number; title?: string }) {
  const { t } = useSettings();
  const account = useAccount();
  const { width } = useWindowDimensions();
  const path = `/api/app/w/${kind}/${id}`;
  const [waves, setWaves] = useState<Wave[]>(peek<{ waves: Wave[] }>(path, account.token)?.waves || []);
  useEffect(() => { if (id) listOf(kind, id, account.token).then((r) => setWaves(r.waves)).catch(() => {}); }, [kind, id, account.token]);
  if (!waves.length) return null;
  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <T weight="bold" size={20} style={{ paddingHorizontal: 16 }}>{title || t('wavesTitle')}</T>
      <WaveTiles waves={waves.slice(0, 9)} list={`${kind}:${id}`} width={width} />
    </View>
  );
}
