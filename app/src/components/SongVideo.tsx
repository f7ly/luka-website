// The song's video in the player, on its own where the cover would be: whole and in the cover's own shape, silent over the song's
// sound and at the same moment of it. The cover isn't shown before it; only a video that can't be played gives its place back.
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useCoverSize } from '../lib/coverSize';
import { moveTo, nowAt, paceFor, WHOLE } from '../lib/clipTime';
import { useProgress } from '../lib/player';
import { useSettings } from '../lib/settings';
import { CanvasView } from './Social';
import { WholeCover } from './ui';

type Song = { cover?: string; coverRatio?: number | null };

export function SongVideo({ track, uri, playing, room, radius }: { track: Song; uri: string; playing: boolean; room: { width: number; height: number }; radius: number }) {
  const { shape, width, height } = useCoverSize(track, room); const round = shape === 1 ? height / 2 : radius;
  const { colors } = useSettings(); const film = /\.(mp4|mov|m4v)(\?|$)/i.test(uri); const [broken, setBroken] = useState(false);
  if (broken) return <WholeCover track={track} room={room} radius={radius} round />;
  return (
    <View pointerEvents="none" style={{ width, height, borderRadius: round, overflow: 'hidden', backgroundColor: colors.raised }}>
      {film ? <Film uri={uri} playing={playing} failed={() => setBroken(true)} /> : <CanvasView uri={uri} />}
    </View>
  );
}

function Film({ uri, playing, failed }: { uri: string; playing: boolean; failed: () => void }) {
  const { position } = useProgress();
  const film = useVideoPlayer(Platform.OS === 'web' ? uri : { uri, useCaching: true }, (p) => { p.muted = true; p.loop = false; p.audioMixingMode = 'mixWithOthers'; p.showNowPlayingNotification = false; });
  const [ready, setReady] = useState(false); const heard = useRef({ at: position, when: Date.now() }); const moved = useRef(0);
  // Seen once its first picture is drawn; where nobody says so, a moment after it's ready.
  const seen = useSharedValue(0); const show = () => { seen.value = withTiming(1, { duration: 200 }); };
  useEffect(() => { if (!ready) return; const id = setTimeout(show, 500); return () => clearTimeout(id); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const fade = useAnimatedStyle(() => ({ opacity: seen.value }));
  useEffect(() => { const s = film.addListener('statusChange', ({ status }) => { if (status === 'readyToPlay') setReady(true); else if (status === 'error') failed(); }); return () => s.remove(); }, [film]); // eslint-disable-line react-hooks/exhaustive-deps
  // Kept beside the song: moved when it's off (after a skip, a slow network, coming back to the app), and not again while it's getting there.
  const follow = () => {
    try {
      if (film.duration > 0 && film.duration <= WHOLE) { film.loop = true; return; }
      if (Date.now() - moved.current < 900) return;
      const song = nowAt(heard.current.at, heard.current.when, playing, Date.now()); const to = moveTo(song, film.currentTime, film.duration, playing);
      if (to !== null) { moved.current = Date.now(); film.currentTime = to; }
      const pace = to === null && playing ? paceFor(song, film.currentTime, film.playbackRate) : 1; if (film.playbackRate !== pace) film.playbackRate = pace;
    } catch { /* it's gone */ }
  };
  useEffect(() => { heard.current = { at: position, when: Date.now() }; if (ready) follow(); }, [position, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const go = () => { try { if (playing && AppState.currentState === 'active') film.play(); else film.pause(); } catch { /* it's gone */ } };
    go(); const s = AppState.addEventListener('change', go); return () => s.remove();
  }, [film, playing]);
  return (
    <Animated.View style={[{ flex: 1 }, fade]}>
      <VideoView allowsVideoFrameAnalysis={false} player={film} style={{ flex: 1 }} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} onFirstFrameRender={show} />
    </Animated.View>
  );
}
