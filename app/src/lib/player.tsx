// The music player: one queue for the whole app, background playback, lock screen,
// shuffle, repeat, sleep timer and "keep listening" history.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlaylist, setAudioModeAsync, type AudioPlaylist, type AudioPlaylistStatus } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Linking } from 'react-native';
import { playsInApp, useCatalog, type Track } from './catalog';
import { useSettings } from './settings';
import { YouTubeEngine } from './youtube-engine';
import type { YouTubeHandle } from './youtube-engine.types';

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
  /** Recent items in order: songs and artists the listener opened, newest first. */
  recents: { type: 'track' | 'artist'; id: number }[];
  visitArtist: (id: number) => void;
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
const RECENTS_KEY = 'luka.recents';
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
  const { artistOf, tracks: allTracks } = useCatalog();
  const { flags, privateSession } = useSettings();
  // Read inside callbacks that were made earlier, so they always see the latest settings.
  const prefs = useRef({ autoplay: flags.autoplay, privateSession, allTracks });
  prefs.current = { autoplay: flags.autoplay, privateSession, allTracks };
  const playlistRef = useRef<AudioPlaylist | null>(null);
  const ytRef = useRef<YouTubeHandle | null>(null);
  // Which engine is playing: uploaded files (background + lock screen) or the hidden YouTube player.
  const modeRef = useRef<'file' | 'youtube' | null>(null);
  // The run of back-to-back file tracks loaded into the audio playlist, as queue positions.
  const runRef = useRef<{ start: number; end: number } | null>(null);
  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef(0);
  const repeatRef = useRef<Repeat>('none');
  const [base, setBase] = useState<Track[]>([]);
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState({ playing: false, buffering: false, position: 0, duration: 0 });
  const [shuffle, setShuffleState] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>('none');
  const [sleepAt, setSleepAt] = useState<number | null>(null);
  const [sleepAtEnd, setSleepAtEnd] = useState(false);
  const [history, setHistory] = useState<number[]>([]);
  const [recents, setRecents] = useState<{ type: 'track' | 'artist'; id: number }[]>([]);
  const pushRecent = useCallback((type: 'track' | 'artist', id: number) => {
    if (prefs.current.privateSession) return; // Private session: nothing is remembered.
    setRecents((list) => {
      // An artist that is already there keeps its place; songs move to the front.
      if (type === 'artist' && list.some((x) => x.type === 'artist' && x.id === id)) return list;
      const next = [{ type, id }, ...list.filter((x) => !(x.type === type && x.id === id))].slice(0, 30);
      AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);
  const sleepTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sleepEndRef = useRef(false);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    AsyncStorage.getItem(HISTORY_KEY).then((saved) => { if (saved) { try { setHistory(JSON.parse(saved)); } catch { /* ignore */ } } });
    AsyncStorage.getItem(RECENTS_KEY).then((saved) => { if (saved) { try { setRecents(JSON.parse(saved)); } catch { /* ignore */ } } });
    return () => { playlistRef.current?.destroy(); };
  }, []);

  const current = queue[index] ?? null;

  const remember = useCallback((id: number) => {
    if (prefs.current.privateSession) return;
    setHistory((list) => {
      const next = [id, ...list.filter((x) => x !== id)].slice(0, 30);
      AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
    pushRecent('track', id);
  }, [pushRecent]);

  // Lock screen details follow the song that is playing.
  const showOnLockScreen = useCallback((track: Track | undefined, first = false) => {
    const playlist = playlistRef.current;
    if (!playlist || !track) return;
    const who = artistOf(track);
    const metadata = { title: track.title, artist: who.name, albumTitle: 'LuKaMusic', artworkUrl: track.cover || who.avatar || undefined };
    if (first) playlist.setActiveForLockScreen(true, metadata, { showNextTrack: true, showPreviousTrack: true });
    else playlist.updateLockScreenMetadata(metadata);
  }, [artistOf]);

  const isFile = (track?: Track) => Boolean(track && track.source === 'file' && track.audioUrl);

  const loopFor = (run: { start: number; end: number }) => {
    const whole = run.start === 0 && run.end === queueRef.current.length - 1;
    return repeatRef.current === 'single' ? 'single' : repeatRef.current === 'all' && whole ? 'all' : 'none';
  };

  const dropPlaylist = () => {
    playlistRef.current?.destroy();
    playlistRef.current = null;
    runRef.current = null;
  };

  // eslint-disable-next-line prefer-const
  let startAt: (i: number, autoplay?: boolean) => void;

  const advance = () => {
    const nextIndex = indexRef.current + 1;
    if (nextIndex < queueRef.current.length) startAt(nextIndex);
    else if (repeatRef.current === 'all' && queueRef.current.length) startAt(0);
    else if (prefs.current.autoplay && queueRef.current.length) {
      // Autoplay: when the list ends, carry on with more from the same artist, then from the others.
      const last = queueRef.current[queueRef.current.length - 1];
      const played = new Set(queueRef.current.map((x) => x.id));
      const pool = prefs.current.allTracks.filter((x) => x.kind !== 'video' && !played.has(x.id) && playsInApp(x));
      const mix = (arr: Track[]) => arr.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
      const more = [...mix(pool.filter((x) => x.artistId === last.artistId)), ...mix(pool.filter((x) => x.artistId !== last.artistId))].slice(0, 10);
      if (!more.length) { setStatus((s) => ({ ...s, playing: false })); return; }
      const at = queueRef.current.length;
      queueRef.current = [...queueRef.current, ...more];
      setQueue(queueRef.current);
      startAt(at);
    }
    else setStatus((s) => ({ ...s, playing: false }));
  };

  const finishedOne = () => {
    if (sleepEndRef.current) {
      sleepEndRef.current = false;
      setSleepAtEnd(false);
      setStatus((s) => ({ ...s, playing: false }));
      return true;
    }
    return false;
  };

  startAt = (i: number, autoplay = true) => {
    const list = queueRef.current;
    const track = list[i];
    if (!track) return;
    indexRef.current = i;
    setIndex(i);
    remember(track.id);
    setStatus((s) => ({ ...s, position: 0, duration: 0, playing: autoplay, buffering: autoplay }));

    if (!isFile(track)) {
      dropPlaylist();
      modeRef.current = 'youtube';
      ytRef.current?.load(track.youtubeId, autoplay);
      return;
    }

    if (modeRef.current === 'youtube') ytRef.current?.stop();
    modeRef.current = 'file';
    const run = runRef.current;
    if (playlistRef.current && run && i >= run.start && i <= run.end) {
      playlistRef.current.skipTo(i - run.start);
      if (autoplay) playlistRef.current.play();
      return;
    }

    // Load the files that sit next to each other in the queue, so the lock screen can skip between them.
    let start = i;
    let end = i;
    while (start > 0 && isFile(list[start - 1])) start--;
    while (end < list.length - 1 && isFile(list[end + 1])) end++;
    dropPlaylist();
    const nextRun = { start, end };
    const playlist = createAudioPlaylist({
      sources: list.slice(start, end + 1).map((item) => ({ uri: item.audioUrl })),
      updateInterval: 250,
      loop: loopFor(nextRun),
    });
    playlistRef.current = playlist;
    runRef.current = nextRun;
    playlist.addListener('playlistStatusUpdate', (next: AudioPlaylistStatus) => {
      if (playlistRef.current !== playlist) return;
      setStatus({ playing: Boolean(next.playing), buffering: Boolean(next.isBuffering), position: next.currentTime ?? 0, duration: next.duration ?? 0 });
      if (next.didJustFinish) {
        if (finishedOne()) { playlist.pause(); return; }
        const last = (next.currentIndex ?? 0) + nextRun.start >= nextRun.end;
        if (last && playlist.loop === 'none') advance();
      }
    });
    playlist.addListener('trackChanged', ({ currentIndex }: { currentIndex: number }) => {
      if (playlistRef.current !== playlist) return;
      const at = nextRun.start + currentIndex;
      indexRef.current = at;
      setIndex(at);
      const playingNow = queueRef.current[at];
      showOnLockScreen(playingNow);
      if (playingNow) remember(playingNow.id);
    });
    if (i - start > 0) playlist.skipTo(i - start);
    if (autoplay) playlist.play();
    showOnLockScreen(track, true);
  };

  const playList = useCallback((tracks: Track[], startId?: number, options?: { shuffle?: boolean }) => {
    const mix = options?.shuffle ?? shuffle;
    if (options?.shuffle !== undefined) setShuffleState(options.shuffle);
    const pool = tracks.filter(playsInApp);
    const start = tracks.find((track) => track.id === startId) ?? (options?.shuffle ? pool[Math.floor(Math.random() * pool.length)] : pool[0]);
    if (!start) return;
    Haptics.selectionAsync().catch(() => {});
    // Songs that only exist as a Spotify / Apple Music link open in that app.
    if (!playsInApp(start)) { if (start.externalUrl) Linking.openURL(start.externalUrl); return; }
    // Tapping the song that is already loaded just resumes it.
    const now = queueRef.current[indexRef.current];
    if (now && now.id === start.id && modeRef.current && options?.shuffle === undefined) {
      if (!status.playing) { if (modeRef.current === 'file') playlistRef.current?.play(); else ytRef.current?.play(); }
      return;
    }
    setBase(pool);
    const ordered = mix ? shuffled(pool, start) : pool;
    queueRef.current = ordered;
    setQueue(ordered);
    dropPlaylist();
    startAt(ordered.indexOf(start));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.playing, shuffle, showOnLockScreen]);

  const toggle = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const pause = status.playing;
    // The button answers at once; the engine's own update follows.
    setStatus((s) => ({ ...s, playing: !pause }));
    if (modeRef.current === 'file') { if (pause) playlistRef.current?.pause(); else playlistRef.current?.play(); }
    else if (modeRef.current === 'youtube') { if (pause) ytRef.current?.pause(); else ytRef.current?.play(); }
  }, [status.playing]);

  const seek = useCallback((seconds: number) => {
    setStatus((s) => ({ ...s, position: seconds }));
    if (modeRef.current === 'file') playlistRef.current?.seekTo(seconds);
    else ytRef.current?.seek(seconds);
  }, []);

  const next = useCallback(() => {
    const run = runRef.current;
    if (modeRef.current === 'file' && playlistRef.current && run && indexRef.current < run.end) playlistRef.current.next();
    else advance();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const previous = useCallback(() => {
    // Like music apps: a few seconds in, "previous" starts the song again.
    if (status.position > 3 || indexRef.current === 0) { seek(0); return; }
    const run = runRef.current;
    if (modeRef.current === 'file' && playlistRef.current && run && indexRef.current > run.start) playlistRef.current.previous();
    else startAt(indexRef.current - 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.position, seek]);

  const jumpTo = useCallback((i: number) => { startAt(i); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setShuffle = useCallback((on: boolean) => {
    setShuffleState(on);
    Haptics.selectionAsync().catch(() => {});
    const now = queueRef.current[indexRef.current];
    if (!now || !modeRef.current) return;
    // Rebuild the queue around the song that is playing, then carry on from the same spot.
    const ordered = on ? shuffled(base, now) : base;
    const at = ordered.indexOf(now);
    queueRef.current = ordered;
    setQueue(ordered);
    indexRef.current = at;
    setIndex(at);
    if (modeRef.current === 'file') {
      const position = status.position;
      const wasPlaying = status.playing;
      dropPlaylist();
      startAt(at, wasPlaying);
      playlistRef.current?.seekTo(position);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, status.position, status.playing]);

  const cycleRepeat = useCallback(() => {
    const order: Repeat[] = ['none', 'all', 'single'];
    const nextMode = order[(order.indexOf(repeatRef.current) + 1) % order.length];
    repeatRef.current = nextMode;
    setRepeat(nextMode);
    if (playlistRef.current && runRef.current) playlistRef.current.loop = loopFor(runRef.current);
    Haptics.selectionAsync().catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pauseAll = () => { playlistRef.current?.pause(); ytRef.current?.pause(); setStatus((s) => ({ ...s, playing: false })); };

  const setSleep = useCallback((minutes: number | 'end' | null) => {
    if (sleepTimer.current) clearTimeout(sleepTimer.current);
    sleepTimer.current = null;
    sleepEndRef.current = minutes === 'end';
    setSleepAtEnd(minutes === 'end');
    if (typeof minutes === 'number') {
      setSleepAt(Date.now() + minutes * 60000);
      sleepTimer.current = setTimeout(() => { pauseAll(); setSleepAt(null); }, minutes * 60000);
    } else {
      setSleepAt(null);
    }
  }, []);

  const clearHistory = useCallback(() => { setHistory([]); setRecents([]); AsyncStorage.multiRemove([HISTORY_KEY, RECENTS_KEY]).catch(() => {}); }, []);
  const visitArtist = useCallback((id: number) => pushRecent('artist', id), [pushRecent]);

  const value = useMemo<Player>(() => ({
    current, queue, index,
    playing: status.playing,
    buffering: status.buffering,
    position: status.position,
    duration: status.duration,
    shuffle, repeat, sleepAt, sleepAtEnd, history, recents, visitArtist,
    playList, toggle, next, previous, seek, jumpTo, setShuffle, cycleRepeat, setSleep, clearHistory,
  }), [recents, visitArtist, clearHistory, current, queue, index, status, shuffle, repeat, sleepAt, sleepAtEnd, history, playList, toggle, next, previous, seek, jumpTo, setShuffle, cycleRepeat, setSleep]);

  return (
    <PlayerContext.Provider value={value}>
      {children}
      <YouTubeEngine
        ref={ytRef}
        onState={({ playing, buffering }) => { if (modeRef.current === 'youtube') setStatus((s) => ({ ...s, playing, buffering })); }}
        onTime={(position, duration) => { if (modeRef.current === 'youtube') setStatus((s) => ({ ...s, position, duration: duration || s.duration })); }}
        onEnded={() => {
          if (modeRef.current !== 'youtube') return;
          if (finishedOne()) return;
          if (repeatRef.current === 'single') { ytRef.current?.seek(0); ytRef.current?.play(); return; }
          advance();
        }}
        onError={() => { if (modeRef.current === 'youtube') advance(); }}
      />
    </PlayerContext.Provider>
  );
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
