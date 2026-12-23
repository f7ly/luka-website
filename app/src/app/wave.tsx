// One wave, or a list of them opened from a grid (someone's profile, an artist page, a sound page,
// your saved waves), starting at the one tapped. Same feed as the Waves tab, with a back button.
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassIcon, T } from '../components/ui';
import { useResting, WaveRest } from '../components/WaveRest';
import { WaveFeed } from '../components/WaveFeed';
import { useAccount } from '../lib/account';
import { api, ApiError, peek } from '../lib/api';
import { dropWave, waveById } from '../lib/wavesDb';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { handedWaves, listOf, oneWave, savedWaves, type Wave } from '../lib/waves';

export default function WaveScreen() {
  const { id, list, comment } = useLocalSearchParams<{ id?: string; list?: string; /** Opens the comments at this one. */ comment?: string }>();
  const { t } = useSettings();
  const account = useAccount();
  const resting = useResting();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [kind, key] = String(list || '').split(':');
  const path = kind === 'saved' ? '/api/app/w/saved' : kind === 'liked' ? '/api/app/w/liked' : kind === 'tag' ? `/api/app/w/tag/${encodeURIComponent(key || '')}` : kind && key ? `/api/app/w/${kind}/${Number(key)}` : '';
  const known = kind === 'hand' ? handedWaves(key || '') || undefined : path ? peek<{ waves: Wave[] }>(path, account.token)?.waves : id && !list ? ((w) => (w ? [w] : undefined))(waveById(account.token, Number(id))) : undefined;
  const [waves, setWaves] = useState<Wave[] | null>(known || null);
  const [gone, setGone] = useState(false);
  const [focused, setFocused] = useState(true);
  const wasPlaying = useRef(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    if (player.playing) { wasPlaying.current = true; player.toggle(); }
    return () => { setFocused(false); if (wasPlaying.current) { wasPlaying.current = false; player.toggle(); } };
  }, [player.playing])); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Handed over by the grid it was opened from: already here.
    if (kind === 'hand' && known) return;
    const go = kind === 'saved' ? savedWaves(account.token)
      : kind === 'liked' ? api<{ waves: Wave[] }>('/api/app/w/liked', { token: account.token })
      : kind === 'tag' ? api<{ waves: Wave[] }>(`/api/app/w/tag/${encodeURIComponent(key || '')}`, { token: account.token })
      : (kind === 'person' || kind === 'artist' || kind === 'sound') && key ? listOf(kind, Number(key), account.token)
      : id ? oneWave(Number(id), account.token).then((r) => ({ waves: [r.wave] }))
      : Promise.reject(new Error('nothing'));
    go.then((r) => setWaves(r.waves)).catch((problem) => { setGone(true); if (problem instanceof ApiError && [403, 404, 410].includes(problem.status) && id && !list) { dropWave(Number(id)); setWaves(null); } });
  }, [id, list, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = Math.max(0, (waves || []).findIndex((w) => w.id === Number(id)));
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {waves ? (
        <WaveFeed waves={waves} height={height} startIndex={start} focused={focused && !resting} bottomInset={insets.bottom}
          openComment={Number(comment) || undefined}
          onRemoved={(x) => { const rest = (waves || []).filter((w) => w.id !== x); if (!rest.length) { if (router.canGoBack()) router.back(); else router.replace('/'); } else setWaves(rest); }}
          empty={<T weight="bold" style={{ color: '#fff' }}>{t('waveGone')}</T>} />
      ) : (
        <WaveFeed waves={[]} height={height} focused={false} loading={!gone} empty={<T weight="bold" style={{ color: '#fff' }}>{t('waveGone')}
      <WaveRest active={focused && Boolean(waves)} /></T>} />
      )}
      <View style={{ position: 'absolute', top: insets.top + 6, left: 12 }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t('back')} />
      </View>
    </View>
  );
}
