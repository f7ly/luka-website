// What was made in the chat's camera, opened: the photo or video where its maker put it, with its look, what's written
// and drawn on it and its song. One to look at once closes by itself when it ends; a kept one plays round.
import { useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Modal, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuietAway } from '../lib/awake';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import type { Msg } from '../lib/social';
import { placedBox, StoryBackdrop, storyFrame } from './StoryLayers';
import { FilterTint } from './WaveLook';
import { SHADE } from './EditorSheets';
import { Icon, Press, T } from './ui';

export type Made = Pick<NonNullable<Msg['media']>, 'kind' | 'url' | 'poster' | 'w' | 'h' | 'seconds' | 'over' | 'filter' | 'layout' | 'track' | 'muted'>;
/** Needs this viewer: there's more to it than the file. */
export const isMade = (m: Msg['media']) => Boolean(m && (m.over || m.filter || m.layout || m.track || m.muted));

export function MomentView({ made, once, onClose }: { made: Made | null; once?: boolean; onClose: () => void }) {
  if (!made) return null;
  return <Modal visible transparent={false} animationType="fade" onRequestClose={onClose}><Moment made={made} once={once} onClose={onClose} /></Modal>;
}
function Moment({ made, once, onClose }: { made: Made; once?: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets(); const win = useWindowDimensions(); const frame = storyFrame(win.width, win.height, insets);
  const { t } = useSettings(); const catalog = useCatalog(); const music = usePlayer();
  const film = made.kind === 'video'; const from = made.layout?.trim?.from || 0; const to = made.layout?.trim?.to || 0;
  const track = made.track ? catalog.byId(made.track) : undefined; const audio = track?.audioUrl || null;
  const video = useVideoPlayer(film ? made.url : null, (p) => { p.loop = false; p.muted = Boolean(made.muted || audio); p.timeUpdateEventInterval = 0.1; if (!from) p.play(); });
  const song = useAudioPlayer(audio ? { uri: audio } : null); useQuietAway(song);
  const [seen, setSeen] = useState(false); const part = useSharedValue(0); const done = useRef(false); const close = useRef(onClose); close.current = onClose;
  useEffect(() => { if (music.playing) music.hush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { if (audio) { song.loop = true; song.play(); } } catch { /* not ready */ } return () => { try { song.pause(); } catch { /* gone */ } }; }, [audio]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!film) return;
    const end = () => { if (done.current) return; if (once) { done.current = true; close.current(); return; } part.value = 0; try { video.currentTime = from; video.play(); if (audio) song.seekTo(0); } catch { /* gone */ } };
    const a = video.addListener('timeUpdate', (e: any) => { const last = to || video.duration || 0; if (last > from) part.value = withTiming(Math.min(1, Math.max(0, (e.currentTime - from) / (last - from))), { duration: 100, easing: Easing.linear }); if (to && e.currentTime >= to) end(); });
    const b = video.addListener('playToEnd', end);
    // Its part starts where it was chosen, once the file is there to be moved in.
    let ready = false; const begin = () => { if (ready) return; ready = true; try { if (from) video.currentTime = from; video.play(); } catch { /* gone */ } };
    const c = video.addListener('statusChange', (e: any) => { if (e.status === 'readyToPlay') begin(); }); if (video.status === 'readyToPlay') begin();
    return () => { a.remove(); b.remove(); c.remove(); };
  }, [video]); // eslint-disable-line react-hooks/exhaustive-deps
  const line = useAnimatedStyle(() => ({ width: `${part.value * 100}%` }));
  const box = made.layout ? placedBox(made.layout, frame.w, frame.h) : { position: 'absolute' as const, top: 0, left: 0, width: frame.w, height: frame.h };
  const fit = made.layout ? 'cover' : 'contain';
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <View style={{ position: 'absolute', top: frame.top, left: 0, width: frame.w, height: frame.h, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111' }}>
        {made.layout ? <StoryBackdrop layout={made.layout} still={made.poster || null} /> : null}
        <View pointerEvents="none" style={box}>
          {film ? <><VideoView allowsVideoFrameAnalysis={false} player={video} style={{ flex: 1 }} contentFit={fit} nativeControls={false} allowsPictureInPicture={false} onFirstFrameRender={() => setSeen(true)} />
            {made.poster && !seen ? <Image source={{ uri: made.poster }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit={fit} /> : null}</>
            : <Image source={{ uri: made.url }} style={{ flex: 1 }} contentFit={fit} />}
        </View>
        <FilterTint filter={made.filter} />
        {made.over ? <Image pointerEvents="none" source={{ uri: made.over }} style={{ position: 'absolute', top: 0, left: 0, width: frame.w, height: frame.h }} contentFit="fill" /> : null}
      </View>
      {film ? <View pointerEvents="none" style={{ position: 'absolute', top: frame.top + 8, left: 10, right: 10, height: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' }}><Animated.View style={[{ height: 2.5, backgroundColor: '#fff' }, line]} /></View> : null}
      <Press onPress={onClose} hitSlop={12} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', top: frame.top + 18, right: 12, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><View style={SHADE}><Icon name="close" size={30} color="#fff" /></View></Press>
      {track ? <View pointerEvents="none" style={{ position: 'absolute', top: frame.top + 28, left: 16, right: 70, flexDirection: 'row', alignItems: 'center', gap: 6, ...SHADE }}><Icon name="musical-notes" size={14} color="#fff" /><T weight="bold" size={13} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{track.title}</T></View> : null}
    </View>
  );
}
