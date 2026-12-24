// The part of someone else's wave that a stitched one opens with, with its own sound; then the wave itself goes on.
import { useAudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useQuietAway } from '../lib/awake';
import { useCatalog } from '../lib/catalog';
import type { Stitch } from '../lib/waves';
import { FilterTint, fitFor } from './WaveLook';

export function StitchIntro({ stitch, playing, heard, width, height, onDone }: { stitch: Stitch; playing: boolean; heard: boolean; width: number; height: number; onDone: () => void }) {
  const song = useCatalog().byId(stitch.trackId || 0); const done = useRef(false); const stuck = useRef(0);
  const player = useVideoPlayer(stitch.video, (p) => { p.loop = false; p.audioMixingMode = 'mixWithOthers'; p.timeUpdateEventInterval = 0.1; p.volume = stitch.videoVolume; p.playbackRate = stitch.speed || 1; p.currentTime = stitch.from; });
  const sound = useAudioPlayer(song?.audioUrl ? { uri: song.audioUrl } : null); useQuietAway(sound);
  const end = stitch.from + stitch.seconds * (stitch.speed || 1);
  useEffect(() => {
    try {
      player.muted = !heard || stitch.videoVolume <= 0.01;
      if (playing) { player.play(); if (song?.audioUrl && heard) { sound.volume = stitch.soundVolume; sound.seekTo(stitch.soundStart + Math.max(0, (player.currentTime || 0) - stitch.from) / (stitch.speed || 1)); sound.play(); } } else { player.pause(); sound.pause(); }
    } catch { /* going away */ }
    if (!playing) return;
    const finish = () => { if (done.current) return; done.current = true; try { player.pause(); sound.pause(); } catch { /* gone */ } onDone(); };
    // Its end, or six seconds of it not moving (it can't be read): on with the wave.
    let last = -1;
    const id = setInterval(() => { try { const now = player.currentTime || 0; if (now >= end - 0.05 || (player.duration > 0 && now >= player.duration - 0.05)) { finish(); return; } stuck.current = now === last ? stuck.current + 0.1 : 0; last = now; if (stuck.current > 6 || player.status === 'error') finish(); } catch { finish(); } }, 100);
    return () => clearInterval(id);
  }, [playing, heard]); // eslint-disable-line react-hooks/exhaustive-deps
  const fit = fitFor(stitch.width, stitch.height, width, height);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height, backgroundColor: '#000', overflow: 'hidden' }}>
      {stitch.poster ? <Image source={{ uri: stitch.poster }} style={{ position: 'absolute', width, height }} contentFit={fit} /> : null}
      <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ position: 'absolute', width, height }} contentFit={fit} nativeControls={false} allowsPictureInPicture={false} />
      <FilterTint filter={stitch.filter} />
    </View>
  );
}
