// The music player: one queue for the whole app, background playback, lock screen,
// shuffle, repeat, sleep timer and "keep listening" history.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlaylist, setAudioModeAsync, type AudioPlaylist, type AudioPlaylistStatus } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Linking } from 'react-native';
import { playsInApp, useCatalog, type Track } from './catalog';

export type Repeat = 'none' | 'all' | 'single';

type Player = {
  current: Track | null;
  queue: Track[];
  index: number;
  playing: boolean;
  buffering: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat: Repeat;
  sleepAt: number | null;
  sleepAtEnd: boolean;
  history: number[];
  playList: (tracks: Track[], startId?: number, options?: { shuffle?: boolean }) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  jumpTo: (index: number) => void;
  setShuffle: (on: boolean) => void;
  cycleRepeat: () => void;
  setSleep: (minutes: number | 'end' | null) => void;
  clearHistory: () => void;
};

const HISTORY_KEY = 'luka.history';
const PlayerContext = createContext<Player | null>(null);

function shuffled<T>(list: T[], keepFirst?: T) {
  const rest = list.filter((item) => item !== keepFirst);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return keepFirst ? [keepFirst, ...rest] : rest;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { artist } = useCatalog();
  const playlistRef = useRef<AudioPlaylist | null>(null);
  const [base, setBase] = useState<Track[]>([]);
  const [queue, setQueue] = useState<Track[]>([]);
  const [status, setStatus] = useState<Partial<AudioPlaylistStatus>>({});
  const [shuffle, setShuffleState] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [sleepAt, setSleepAt] = useState<number | null>(null);
  const [sleepAtEnd, setSleepAtEnd] = useState(false);
  const [history, setHistory] = useState<number[]>([]);
  const queueRef = useRef<Track[]>([]);
  const sleepTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sleepEndRef = useRef(false);
  const artistName = artist.name;

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    AsyncStorage.getItem(HISTORY_KEY).then((saved) => { if (saved) { try { setHistory(JSON.parse(saved)); } catch { /* ignore */ } } });
    return () => { playlistRef.current?.destroy(); };
  }, []);

  const index = status.currentIndex ?? 0;
  const current = queue[index] ?? null;

  // Lock screen details follow the song that is playing.
  const showOnLockScreen = useCallback((track: Track | undefined, first = false) => {
    const playlist = playlistRef.current;
    if (!playlist || !track) return;
    const metadata = { title: track.title, artist: artistName, albumTitle: 'LuKa', artworkUrl: track.cover || artist.avatar || undefined };
    if (first) playlist.setActiveForLockScreen(true, metadata, { showNextTrack: true, showPreviousTrack: true });
    else playlist.updateLockScreenMetadata(metadata);
  }, [artistName, artist.avatar]);

  const remember = useCallback((id: number) => {
    setHistory((list) => {
      const next = [id, ...list.filter((x) => x !== id)].slice(0, 30);
      AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const load = useCallback((ordered: Track[], startIndex: number) => {
    playlistRef.current?.destroy();
    const playlist = createAudioPlaylist({
      sources: ordered.map((track) => ({ uri: track.audioUrl })),
      updateInterval: 250,
      loop: repeat === 'none' ? 'none' : repeat,
    });
    playlistRef.current = playlist;
    queueRef.current = ordered;
    setQueue(ordered);
    playlist.addListener('playlistStatusUpdate', (next) => {
      setStatus(next);
      if (next.didJustFinish && sleepEndRef.current) {
        playlist.pause();
        sleepEndRef.current = false;
        setSleepAtEnd(false);
      }
    });
    playlist.addListener('trackChanged', ({ currentIndex }) => {
      const track = queueRef.current[currentIndex];
      showOnLockScreen(track);
      if (track) remember(track.id);
    });
    if (startIndex > 0) playlist.skipTo(startIndex);
    playlist.play();
    showOnLockScreen(ordered[startIndex], true);
    if (ordered[startIndex]) remember(ordered[startIndex].id);
  }, [repeat, showOnLockScreen, remember]);

  const playList = useCallback((tracks: Track[], startId?: number, options?: { shuffle?: boolean }) => {
    const mix = options?.shuffle ?? shuffle;
    if (options?.shuffle !== undefined) setShuffleState(options.shuffle);
    const pool = tracks.filter(playsInApp);
    const start = tracks.find((track) => track.id === startId) ?? (options?.shuffle ? pool[Math.floor(Math.random() * pool.length)] : tracks[0]);
    if (!start) return;
    Haptics.selectionAsync().catch(() => {});
    // Songs that only exist as a YouTube / Spotify / Apple Music link open in that app.
    if (!playsInApp(start)) { if (start.externalUrl) Linking.openURL(start.externalUrl); return; }
    // Tapping the song that is already loaded just resumes it.
    if (current && current.id === start.id && playlistRef.current && options?.shuffle === undefined) {
      if (!status.playing) playlistRef.current.play();
      return;
    }
    setBase(pool);
    const ordered = mix ? shuffled(pool, start) : pool;
    load(ordered, ordered.indexOf(start));
  }, [current, status.playing, shuffle, load]);

  const toggle = useCallback(() => {
    const playlist = playlistRef.current;
    if (!playlist) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    // The button answers at once; the status update follows.
    if (status.playing) { setStatus((s) => ({ ...s, playing: false })); playlist.pause(); }
    else { setStatus((s) => ({ ...s, playing: true })); playlist.play(); }
  }, [status.playing]);

  const next = useCallback(() => { playlistRef.current?.next(); }, []);
  const previous = useCallback(() => {
    const playlist = playlistRef.current;
    if (!playlist) return;
    // Like music apps: a few seconds in, "previous" starts the song again.
    if ((status.currentTime ?? 0) > 3 || index === 0) playlist.seekTo(0);
    else playlist.previous();
  }, [status.currentTime, index]);

  const seek = useCallback((seconds: number) => {
    setStatus((s) => ({ ...s, currentTime: seconds }));
    playlistRef.current?.seekTo(seconds);
  }, []);
  const jumpTo = useCallback((i: number) => { playlistRef.current?.skipTo(i); playlistRef.current?.play(); }, []);

  const setShuffle = useCallback((on: boolean) => {
    setShuffleState(on);
    Haptics.selectionAsync().catch(() => {});
    if (!current || !playlistRef.current) return;
    // Rebuild the queue around the song that is playing, then carry on from the same spot.
    const at = status.currentTime ?? 0;
    const wasPlaying = Boolean(status.playing);
    const ordered = on ? shuffled(base, current) : base;
    load(ordered, ordered.indexOf(current));
    playlistRef.current.seekTo(at);
    if (!wasPlaying) playlistRef.current.pause();
  }, [current, base, status.currentTime, status.playing, load]);

  const cycleRepeat = useCallback(() => {
    const order: Repeat[] = ['none', 'all', 'single'];
    const nextMode = order[(order.indexOf(repeat) + 1) % order.length];
    setRepeat(nextMode);
    if (playlistRef.current) playlistRef.current.loop = nextMode;
    Haptics.selectionAsync().catch(() => {});
  }, [repeat]);

  const setSleep = useCallback((minutes: number | 'end' | null) => {
    if (sleepTimer.current) clearTimeout(sleepTimer.current);
    sleepTimer.current = null;
    sleepEndRef.current = minutes === 'end';
    setSleepAtEnd(minutes === 'end');
    if (typeof minutes === 'number') {
      setSleepAt(Date.now() + minutes * 60000);
      sleepTimer.current = setTimeout(() => { playlistRef.current?.pause(); setSleepAt(null); }, minutes * 60000);
    } else {
      setSleepAt(null);
    }
  }, []);

  const clearHistory = useCallback(() => { setHistory([]); AsyncStorage.removeItem(HISTORY_KEY).catch(() => {}); }, []);

  const value = useMemo<Player>(() => ({
    current, queue, index,
    playing: Boolean(status.playing),
    buffering: Boolean(status.isBuffering),
    position: status.currentTime ?? 0,
    duration: status.duration ?? 0,
    shuffle, repeat, sleepAt, sleepAtEnd, history,
    playList, toggle, next, previous, seek, jumpTo, setShuffle, cycleRepeat, setSleep, clearHistory,
  }), [clearHistory, current, queue, index, status, shuffle, repeat, sleepAt, sleepAtEnd, history, playList, toggle, next, previous, seek, jumpTo, setShuffle, cycleRepeat, setSleep]);

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const value = useContext(PlayerContext);
  if (!value) throw new Error('usePlayer outside PlayerProvider');
  return value;
}

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
