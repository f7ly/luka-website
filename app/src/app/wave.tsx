// One wave, or a list of them opened from a grid (someone's profile, an artist page, a sound page,
// your saved waves), starting at the one tapped. Same feed as the Waves tab, with a back button.
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T } from '../components/ui';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useResting, WaveRest } from '../components/WaveRest';
import { LoadFailed } from '../components/LoadFailed';
import { isDrop } from '../lib/net';
import { WaveFeed } from '../components/WaveFeed';
import { useAuthorSide } from '../components/AuthorSide';
import { useAccount } from '../lib/account';
import { api, ApiError, peek } from '../lib/api';
import { dropWave, waveById } from '../lib/wavesDb';
import { usePlayer } from '../lib/player';
import { askReposts } from '../components/WaveRepost';
import { OverPicture } from '../lib/onPicture';
import { useBare, useSeeking } from '../lib/seeking';
import { useSettings } from '../lib/settings';
import { handedWaves, listOf, oneWave, savedWaves, useViewing, type Wave } from '../lib/waves';

export default function WaveScreen() {
  const { id, list, comment, reposts } = useLocalSearchParams<{ /** Opens who reposted it. */ reposts?: string; id?: string; list?: string; /** Opens the comments at this one. */ comment?: string }>();
  useState(() => { if (reposts && Number(id)) askReposts(Number(id)); });
  const { t, rtl } = useSettings();
  const viewing = useViewing();
  // The bar steps aside as the comments come up.
  const calm = useSharedValue(0);
  const bar = useAnimatedStyle(() => ({ opacity: interpolate(calm.value, [0, 0.35], [1, 0], Extrapolation.CLAMP) }));
  const account = useAccount();
  // (Nor does the page slide back from its edge while the progress line is held.)
  const resting = useResting();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [kind, key] = String(list || '').split(':');
  const path = kind === 'saved' ? '/api/app/w/saved' : kind === 'liked' ? '/api/app/w/liked' : kind === 'tag' ? `/api/app/w/tag/${encodeURIComponent(key || '')}` : kind && key ? `/api/app/w/${kind}/${Number(key)}` : '';
  const known = kind === 'hand' ? handedWaves(key || '') || undefined : path ? peek<{ waves: Wave[] }>(path, account.token)?.waves : id && !list ? ((w) => (w ? [w] : undefined))(waveById(account.token, Number(id))) : undefined;
  const [waves, setWaves] = useState<Wave[] | null>(known || null);
  const [gone, setGone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  useEffect(() => { if (focused && player.playing) player.hush(); }, [focused, player.playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const read = () => {
    // Handed over by the grid it was opened from: already here.
    if (kind === 'hand' && known) return;
    const go = kind === 'saved' ? savedWaves(account.token)
      : kind === 'liked' ? api<{ waves: Wave[] }>('/api/app/w/liked', { token: account.token })
      : kind === 'tag' ? api<{ waves: Wave[] }>(`/api/app/w/tag/${encodeURIComponent(key || '')}`, { token: account.token })
      : (kind === 'person' || kind === 'artist' || kind === 'sound') && key ? listOf(kind, Number(key), account.token)
      : id ? oneWave(Number(id), account.token).then((r) => ({ waves: [r.wave] }))
      : Promise.reject(new ApiError('nothing', 404));
    go.then((r) => { setFailed(false); setWaves(r.waves); }).catch((problem) => {
      // The network is not the wave being gone.
      if (isDrop(problem)) { setFailed(true); return; }
      setFailed(false); setGone(true); if (problem instanceof ApiError && [403, 404, 410].includes(problem.status) && id && !list) { dropWave(Number(id)); setWaves(null); } });
  };
  useEffect(read, [id, list, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = Math.max(0, (waves || []).findIndex((w) => w.id === Number(id)));
  // Drawn to the left: whoever made it, beside it.
  const [at, setAt] = useState<number | null>(null); const now = waves?.[at ?? start];
  const side = useAuthorSide({ wave: now, on: !viewing.clear, bottom: insets.bottom + 73 }); const beside = side.open;
  const nav = useNavigation(); const seeking = useSeeking(); const bare = useBare() === 'all'; useEffect(() => { nav.setOptions({ gestureEnabled: !seeking && !beside } as any); }, [seeking, beside]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1, backgroundColor: '#000', overflow: 'hidden' }}>
      <GestureDetector gesture={side.gesture} touchAction="pan-y">
      <Animated.View style={[{ flex: 1 }, side.moved]}>
      {waves ? (
        <WaveFeed across={side.across} waves={waves} height={height} startIndex={start} onIndex={setAt} focused={focused && !resting && !beside} bottomInset={insets.bottom + 49} opened calm={calm}
          openComment={Number(comment) || undefined}
          onRemoved={(x) => { const rest = (waves || []).filter((w) => w.id !== x); if (!rest.length) { if (router.canGoBack()) router.back(); else router.replace('/'); } else setWaves(rest); }}
          empty={<T weight="bold" style={{ color: '#fff' }}>{t('waveGone')}</T>} />
      ) : (
        <WaveFeed waves={[]} height={height} focused={false} loading={!gone && !failed} empty={failed ? <View /> : <T weight="bold" style={{ color: '#fff' }}>{t('waveGone')}</T>} />
      )}
      {failed && !waves ? <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center' }}><LoadFailed light again={read} /></View> : null}
      <WaveRest active={focused && Boolean(waves)} />
      {/* Back, and a search from here. */}
      {viewing.clear ? null : <OverPicture value><Animated.View pointerEvents="box-none" style={[{ position: 'absolute', top: insets.top + 4, left: 0, right: 0, height: 36, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', paddingHorizontal: 12 }, bar, bare && { opacity: 0 }]}>
        <Press onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12} accessibilityLabel={t('back')} style={{ width: 36, height: 36, justifyContent: 'center' }}><Icon name="chevron-back" size={25} color="#fff" flip /></Press>
        <Press onPress={() => router.push('/wave-search')} scaleTo={0.985} accessibilityLabel={t('findRelated')} style={{ flex: 1, height: 38, borderRadius: 19, backgroundColor: 'rgba(18,19,23,0.5)', flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', paddingHorizontal: 12, gap: 7 }}>
          <Icon name="search" size={18} color="rgba(255,255,255,0.75)" />
          <T weight="medium" size={15.5} numberOfLines={1} style={{ flex: 1, color: 'rgba(255,255,255,0.75)', textAlign: rtl ? 'right' : 'left' }}>{t('findRelated')}</T>
          <View style={{ width: 0.5, height: 15, backgroundColor: 'rgba(255,255,255,0.45)' }} />
          <T weight="bold" size={15.5} style={{ color: '#fff', marginHorizontal: 5 }}>{t('search')}</T>
        </Press>
      </Animated.View></OverPicture>}
      </Animated.View>
      </GestureDetector>
      {side.page}
    </View>
  );
}
