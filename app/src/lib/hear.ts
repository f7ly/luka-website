// A trdd heard where it is (the ♫ tab, a sound's page), like TikTok: one at a time, by its own player, so Waves (which
// quiets the music) doesn't stop it. It stops by itself on leaving the page or the app.
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useAwake } from './awake';
import { usePlayer } from './player';
import { keepSong, localSong } from './songCache';
import { useWavesPlace } from './wavesNav';

export function useHear() {
  const audio = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(audio);
  const player = usePlayer();
  const awake = useAwake(); const place = useWavesPlace();
  const [id, setId] = useState(0);
  const [wanted, setWanted] = useState(false);
  const stop = useCallback(() => { try { audio.pause(); } catch { /* gone */ } setWanted(false); setId(0); }, [audio]);
  useFocusEffect(useCallback(() => stop, [stop]));
  useEffect(() => { stop(); }, [awake, place]); // eslint-disable-line react-hooks/exhaustive-deps
  // The end: ready to start over.
  useEffect(() => { if (status.didJustFinish && wanted) { setWanted(false); audio.seekTo(0).catch(() => {}); } }, [status.didJustFinish]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (track: { id: number; audioUrl: string }) => {
    if (id === track.id) { if (wanted) audio.pause(); else audio.play(); setWanted(!wanted); return; }
    if (!track.audioUrl) return;
    if (player.playing) player.hush();
    // The phone's own copy starts at once; otherwise it's streamed, and kept for the next time.
    const song = track.id > 0; const mine = song ? localSong(track.audioUrl) : null;
    audio.replace({ uri: mine || track.audioUrl }); audio.play(); setId(track.id); setWanted(true);
    if (song && !mine) setTimeout(() => keepSong(track.audioUrl), 800);
  };
  /** '' (not this one), 'loading', 'playing' or 'paused'. */
  const stateOf = (track: number) => (track !== id ? '' : !wanted ? 'paused' : status.playing && !status.isBuffering ? 'playing' : 'loading');
  return { id, toggle, stateOf, stop };
}
