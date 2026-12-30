// The music player: one queue for the whole app, background playback, lock screen,
// shuffle, repeat, sleep timer and "keep listening" history.
import AsyncStorage, { readNow } from './storage';
import { bringListens, forgetListens, heardSongs, noteListen, playedWith } from './listens';
import { alikeNow, relatedNow } from './radio';
import { upNext } from './taste';
import { backInOrder, keptSpot, placeAgain, putIn, slipIn, nextRun as runUpTo } from './queue';
import { holdUpdatesWhile, onBeforeRestart } from './app-updates';

const PLAY_ON = 'luka.update.playOn';
import { createAudioPlayer, createAudioPlaylist, setAudioModeAsync, type AudioPlayer, type AudioPlaylist, type AudioPlaylistStatus } from 'expo-audio';
import * as Haptics from './haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, useSyncExternalStore } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { useAccount } from './account';
import { keepSong, localSong, setSongCacheSaver, songSaverOn } from './songCache';
import { api } from './api';
import { donate, hidePlaying, setEqualizer } from '../../modules/luka-device';
import { useEqGains } from './equalizer';
import { isOnline } from './online';
import { playsInApp, useCatalog, type Track } from './catalog';
import { keeper, lockCover } from './lockScreen';
import { useSettings } from './settings';
import { keyOf } from './songKey';
import type { YouTubeHandle } from './youtube-engine.types';

export type Repeat = 'none' | 'all' | 'single';

type Player = {
  current: Track | null;
  queue: Track[];
  index: number;
  playing: boolean;
  buffering: boolean;
  shuffle: boolean;
  repeat: Repeat;
  sleepAt: number | null;
  sleepAtEnd: boolean;
  history: number[];
  /** Recent items in order: songs and artists the listener opened, newest first. */
  recents: { type: 'track' | 'artist'; id: number }[];
  visitArtist: (id: number) => void;
  playList: (tracks: Track[], startId?: number, options?: { shuffle?: boolean }) => void;
  /** Play next (right after this song) or Play last (end of the queue). */
  addToQueue: (track: Track, next: boolean) => void;
  /** Takes a coming song out of the queue (never the one playing or the ones before it). */
  removeFromQueue: (at: number) => void;
  /** A coming song goes right after this one. */
  moveToNext: (at: number) => void;
  toggle: () => void;
  /** Pauses, quietly, whatever is on. */ hush: () => void;
  /** Stops the song and puts its bar away; it doesn't come back by itself. */ close: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  jumpTo: (index: number) => void;
  setShuffle: (on: boolean) => void;
  cycleRepeat: () => void;
  setSleep: (minutes: number | 'end' | null) => void;
  clearHistory: () => void;
  /** Crossfade: seconds the end of a song overlaps the next one (0 = off), like Spotify. */
  crossfade: number;
  setCrossfade: (seconds: number) => void;
};

const CROSSFADE_KEY = 'luka.crossfade';

const HISTORY_KEY = 'luka.history';
const RECENTS_KEY = 'luka.recents';
const PlayerContext = createContext<Player | null>(null);
const ProgressContext = createContext({ position: 0, duration: 0 });
/** Where the song is (seconds) and how long it is. Only the progress bar and clock should use this. */
export const useProgress = () => useContext(ProgressContext);

function shuffled<T>(list: T[], keepFirst?: T) {
  const rest = list.filter((item) => item !== keepFirst);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return keepFirst ? [keepFirst, ...rest] : rest;
}

const LOCK = { showNextTrack: true, showPreviousTrack: true };
export function PlayerProvider({ children }: { children: ReactNode }) {
  const { artistOf, tracks: allTracks } = useCatalog();
  const { flags, privateSession } = useSettings();
  // Read inside callbacks that were made earlier, so they always see the latest settings.
  const prefs = useRef({ autoplay: flags.autoplay, privateSession, allTracks, likes: [] as number[], follows: [] as number[] });
  useEffect(() => { setSongCacheSaver(Boolean(flags.dataSaver)); }, [flags.dataSaver]);
  prefs.current = { ...prefs.current, autoplay: flags.autoplay, privateSession, allTracks };
  const playlistRef = useRef<AudioPlaylist | null>(null);
  const ytRef = useRef<YouTubeHandle | null>(null);
  // Which engine is playing: uploaded files (background + lock screen) or the hidden YouTube player.
  const modeRef = useRef<'file' | 'youtube' | null>(null);
  // The run of back-to-back file tracks loaded into the audio playlist, as queue positions.
  const runRef = useRef<{ start: number; end: number } | null>(null);
  const queueRef = useRef<Track[]>([]);
  const tokenRef = useRef<string | null>(null);
  const indexRef = useRef(0);
  const repeatRef = useRef<Repeat>('none');
  const [base, setBase] = useState<Track[]>([]);
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  // Playing / loading change rarely; the position changes 4 times a second. They are kept apart so
  // that only the progress bar and clock redraw as a song plays, not every screen that knows about
  // the player (that redraw, with long lists open, is what made the app stall).
  const [status, setStatusRaw] = useState({ playing: false, buffering: false });
  // As it is this moment, before the page is drawn again: quick presses one after another each turn the last one over.
  const nowPlaying = useRef(false); const statusNow = useRef({ playing: false, buffering: false });
  const setStatus = useCallback((next: { playing: boolean; buffering: boolean } | ((s: { playing: boolean; buffering: boolean }) => { playing: boolean; buffering: boolean })) => {
    const prev = statusNow.current; const value = typeof next === 'function' ? next(prev) : next;
    if (value.playing === prev.playing && value.buffering === prev.buffering) return;
    statusNow.current = { playing: value.playing, buffering: value.buffering }; nowPlaying.current = value.playing;
    setStatusRaw(statusNow.current);
  }, []);
  const [progress, setProgressRaw] = useState({ position: 0, duration: 0 });
  const positionRef = useRef(0);
  // How far the song got before it changed (for the artist's "where listeners stop" chart).
  const heardRef = useRef({ id: 0, position: 0, duration: 0 });
  // The one before it, as it was left: the next one's own place is written over it at once.
  // The song that has been counted as played (one only shown, paused, isn't).
  const counted = useRef(0);
  const leftRef = useRef(heardRef.current); const toldRef = useRef(heardRef.current);
  const heardOf = (id: number) => [heardRef.current, leftRef.current].find((h) => h.id === id);
  const setProgress = useCallback((position: number, duration?: number) => {
    positionRef.current = position;
    const playingId = queueRef.current?.[indexRef.current]?.id || 0;
    if (playingId) {
      const same = heardRef.current.id === playingId; if (!same) leftRef.current = heardRef.current;
      heardRef.current = { id: playingId, position, duration: duration || (same ? heardRef.current.duration : 0) };
    }
    lastPosition = position;
    setProgressRaw((prev) => {
      const d = duration ?? prev.duration;
      return Math.abs(prev.position - position) < 0.2 && prev.duration === d ? prev : { position, duration: d };
    });
  }, []);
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
  // Each song that starts counts the artist's monthly listeners (not in a private session).
  // The equalizer follows the saved bands (and every new song the player gets).
  const eq = useEqGains();
  useEffect(() => { setEqualizer(playlistRef.current, eq); }, [eq, current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // No Live Activity for what's playing (the phone's own player on the lock screen is enough):
  // one left from before is closed when the app opens.
  useEffect(() => { hidePlaying(); }, []);

  useEffect(() => {
    const heard = heardRef.current.id !== current?.id ? heardRef.current : leftRef.current;
    if (heard.id && heard.id !== current?.id && heard !== toldRef.current && counted.current === heard.id && heard.duration > 20 && !prefs.current.privateSession) {
      const part = heard.position / heard.duration;
      api('/api/app/x/drop', { method: 'POST', body: { track_id: heard.id, bucket: part >= 0.95 ? 10 : Math.floor(part * 10) } }).catch(() => {});
    }
    toldRef.current = heard;
  }, [current?.id]);

  // Counted once it's really playing: the song that comes back paused when the app opens isn't a listen.
  useEffect(() => {
    if (counted.current !== current?.id) counted.current = 0;
    if (!current?.id || !status.playing || counted.current) return;
    counted.current = current.id;
    if (prefs.current.privateSession) return;
    // Siri Suggestions, Shortcuts and Spotlight offer it again ("play … on LuKaWaves").
    donate(current.title, 'LuKaWaves', `https://app.lukahere.com/track/${current.id}`);
    // With the account's key, so its taste (its mixes) follows it to any phone.
    api('/api/app/plays', { method: 'POST', body: { track_id: current.id, ...(keyOf(current.id) ? { k: keyOf(current.id) } : {}) }, token: tokenRef.current }).catch(() => {});
  }, [current?.id, status.playing]); // eslint-disable-line react-hooks/exhaustive-deps

  // How long each song was really on (pauses don't count), for your listening kept on the phone.
  /** `acc`: the account that was listening (another may be in by the time it's written down). */
  const onAir = useRef<{ acc: number; track: Track; since: number; seconds: number; length: number } | null>(null);
  useEffect(() => {
    const now = Date.now();
    const was = onAir.current;
    if (was) {
      if (was.since) was.seconds += (now - was.since) / 1000;
      was.since = 0;
      was.length = Math.max(was.length, heardOf(was.track.id)?.duration || 0);
      if (was.track.id !== current?.id) {
        if (!prefs.current.privateSession) noteListen(was.acc, was.track.id, was.track.artistId || 0, was.length ? Math.min(was.seconds, was.length + 5) : was.seconds, was.length);
        onAir.current = null;
      }
    }
    if (current) {
      if (!onAir.current) onAir.current = { acc: owner.current || 0, track: current, since: 0, seconds: 0, length: 0 };
      if (status.playing) onAir.current.since = now;
    }
  }, [current?.id, status.playing]); // eslint-disable-line react-hooks/exhaustive-deps
  // Left the app paused for good, or closed it: what was heard so far is kept.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      const was = onAir.current;
      if (s !== 'background' || !was || was.since || was.seconds < 20 || prefs.current.privateSession) return;
      noteListen(was.acc, was.track.id, was.track.artistId || 0, was.seconds, was.length);
      was.seconds = 0;
    });
    return () => sub.remove();
  }, []);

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
    const metadata = { title: track.title, artist: who.name, albumTitle: 'LuKaWaves', artworkUrl: lockCover(track, who.avatar) };
    if (first) playlist.setActiveForLockScreen(true, metadata, LOCK);
    else playlist.updateLockScreenMetadata(metadata);
  }, [artistOf]);

  // It stays there whatever the app's videos do (see lockScreen.ts).
  const holdLock = useRef<ReturnType<typeof keeper> | null>(null);
  if (!holdLock.current) holdLock.current = keeper(() => {
    if (Platform.OS !== 'ios' || !nowPlaying.current || modeRef.current !== 'file' || !lockShown.current) return;
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).then(() => { if (nowPlaying.current && lockShown.current) live.current.showOnLockScreen(queueRef.current[indexRef.current], true); }).catch(() => {});
  });
  useEffect(() => { const sub = AppState.addEventListener('change', () => holdLock.current?.again()); return () => { sub.remove(); holdLock.current?.stop(); }; }, []);
  useEffect(() => { if (status.playing) holdLock.current?.again(); }, [status.playing, current?.id]);

  const isFile = (track?: Track) => Boolean(track && track.source === 'file' && track.audioUrl);

  const loopFor = (run: { start: number; end: number }) => {
    const whole = run.start === 0 && run.end === queueRef.current.length - 1;
    return repeatRef.current === 'single' ? 'single' : repeatRef.current === 'all' && whole ? 'all' : 'none';
  };

  // Forget which list is loaded (the player itself stays, so nothing keeps playing on the side).
  const dropPlaylist = () => {
    runRef.current = null;
    loadedRef.current = null;
  };

  const loadedRef = useRef<Track[] | null>(null);
  // The listeners are attached once; they call the latest versions of these through this ref.
  const live = useRef<{ advance: () => void; finishedOne: () => boolean; showOnLockScreen: (t?: Track, f?: boolean) => void; remember: (id: number) => void }>({ advance: () => {}, finishedOne: () => false, showOnLockScreen: (_t?: Track, _f?: boolean) => {}, remember: (_id: number) => {} });
  const quietUntil = useRef(0);
  const lockShown = useRef(false);
  // While a song is starting, the button already shows "playing" and the engine's first
  // "not playing yet" updates are ignored (they made the button flicker back to play).
  const startingUntil = useRef(0);
  const pressedAt = useRef(0); const pausedByHand = useRef(false);
  // The list came to its end: the phone's player is empty then, and play starts the last song again.
  const ended = useRef(false); const skippedAt = useRef(0);
  const restTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Crossfade: near the end of a song the next one starts in a second player, the two cross over
  // (equal loudness all the way), and when the song ends the main player takes over the next one at
  // the same second, silently, before the second player stops.
  const [crossfade, setCrossfadeState] = useState(0);
  const crossfadeRef = useRef(0);
  type Fade = { player: AudioPlayer; nextIndex: number; trackId: number; secs: number; handing: boolean; since: number };
  const fadeRef = useRef<Fade | null>(null);
  useEffect(() => { AsyncStorage.getItem(CROSSFADE_KEY).then((v) => { const n = Number(v) || 0; crossfadeRef.current = n; setCrossfadeState(n); }).catch(() => {}); }, []);
  const setCrossfade = useCallback((seconds: number) => {
    const n = Math.max(0, Math.min(12, Math.round(seconds)));
    crossfadeRef.current = n;
    setCrossfadeState(n);
    AsyncStorage.setItem(CROSSFADE_KEY, String(n)).catch(() => {});
  }, []);
  const cancelFade = () => {
    const f = fadeRef.current;
    fadeRef.current = null;
    if (playlistRef.current) { try { playlistRef.current.volume = 1; } catch { /* gone */ } }
    if (f) { try { f.player.pause(); f.player.remove(); } catch { /* gone */ } }
  };
  const fadeTick = (playlist: AudioPlaylist, next: AudioPlaylistStatus) => {
    const f = fadeRef.current;
    const duration = next.duration ?? 0;
    const at = next.currentTime ?? 0;
    if (f) {
      if (f.handing) {
        // The next song has loaded in the main player: on at the second the other one has reached.
        const now = queueRef.current[indexRef.current];
        if (now?.id === f.trackId && duration > 0) {
          f.handing = false;
          fadeRef.current = null;
          const to = (f.player.currentTime || 0) + 0.06;
          Promise.resolve(playlist.seekTo(to)).catch(() => {}).finally(() => {
            try { playlist.volume = 1; } catch { /* gone */ }
            try { f.player.pause(); f.player.remove(); } catch { /* gone */ }
          });
        } else if (Date.now() - f.since > 15000) cancelFade();
        return;
      }
      const p = Math.min(1, Math.max(0, 1 - Math.max(0, duration - at) / f.secs));
      try { playlist.volume = Math.cos((p * Math.PI) / 2); f.player.volume = Math.sin((p * Math.PI) / 2); } catch { /* gone */ }
      return;
    }
    const secs = crossfadeRef.current;
    if (!secs || !next.playing || modeRef.current !== 'file' || duration < secs * 2 + 5) return;
    const left = duration - at;
    if (left > secs || left < 0.8) return;
    if (repeatRef.current === 'single' || sleepEndRef.current) return;
    const nextIndex = indexRef.current + 1;
    const coming = queueRef.current[nextIndex];
    if (!coming || !isFile(coming) || !coming.audioUrl) return;
    try {
      const other = createAudioPlayer({ uri: localSong(coming.audioUrl) || coming.audioUrl }, { updateInterval: 500 });
      other.volume = 0;
      other.play();
      fadeRef.current = { player: other, nextIndex, trackId: coming.id, secs: left, handing: false, since: Date.now() };
    } catch { /* no second player: no crossfade this time */ }
  };
  /** The song ended into the one already fading in: the main player stays silent until it catches up. */
  const handOver = (i: number) => {
    const f = fadeRef.current;
    if (!f) return;
    if (i !== f.nextIndex || queueRef.current[i]?.id !== f.trackId) { cancelFade(); return; }
    f.handing = true;
    f.since = Date.now();
    try { f.player.volume = 1; if (playlistRef.current) playlistRef.current.volume = 0; } catch { /* gone */ }
  };
  // The single audio player, made once and reused for every list.
  const ensurePlaylist = () => {
    if (playlistRef.current) return playlistRef.current;
    const playlist = createAudioPlaylist({ sources: [], updateInterval: 250, loop: 'none' });
    playlistRef.current = playlist;
    playlist.addListener('playlistStatusUpdate', (next: AudioPlaylistStatus) => {
      // Right after a press the engine still tells of the moment before it: the press is what counts.
      if (next.playing && Date.now() > pressedAt.current + 700) startingUntil.current = 0;
      const starting = !next.playing && !next.didJustFinish && Date.now() < startingUntil.current;
      const stopping = pausedByHand.current && Date.now() < pressedAt.current + 700;
      setStatus({ playing: (Boolean(next.playing) && !stopping) || starting, buffering: Boolean(next.isBuffering) || starting });
      setProgress(next.currentTime ?? 0, next.duration ?? 0);
      fadeTick(playlist, next);
      // Stop at the end of this song: only the last one of a list says it's over, so it's stopped just before.
      if (sleepEndRef.current && next.playing && (next.duration ?? 0) > 5 && (next.duration ?? 0) - (next.currentTime ?? 0) < 0.35) { playlist.pause(); startingUntil.current = 0; live.current.finishedOne(); return; }
      if (wantSeek && (next.duration ?? 0) > 0 && queueRef.current[indexRef.current]?.id === wantSeek.id) { const to = wantSeek.at; wantSeek = null; playlistRef.current?.seekTo(to); }
      const run = runRef.current;
      if (next.didJustFinish && run) {
        if (live.current.finishedOne()) { ended.current = true; playlist.pause(); return; }
        const last = (next.currentIndex ?? 0) + run.start >= run.end;
        if (last && playlist.loop === 'none') live.current.advance();
      }
    });
    playlist.addListener('trackChanged', ({ currentIndex }: { currentIndex: number }) => {
      const run = runRef.current;
      if (!run || Date.now() < quietUntil.current) return;
      const at = run.start + currentIndex;
      if (at === indexRef.current) return;
      if (fadeRef.current && !fadeRef.current.handing && at === fadeRef.current.nextIndex) handOver(at);
      else if (fadeRef.current && at !== fadeRef.current.nextIndex) cancelFade();
      indexRef.current = at;
      setIndex(at);
      const playingNow = queueRef.current[at];
      live.current.showOnLockScreen(playingNow);
      if (playingNow) live.current.remember(playingNow.id);
      if (sleepEndRef.current && Date.now() - skippedAt.current > 1500) { playlist.pause(); live.current.finishedOne(); }
    });
    return playlist;
  };

  // eslint-disable-next-line prefer-const
  let startAt: (i: number, autoplay?: boolean) => void;

  // What fits after this list: what you play with its last song, the same artist and close ones, the same
  // mood, your favourites; less of what you skip (worked out on the phone, see taste.ts).
  const moreLikeThis = (): Track[] => {
    const last = queueRef.current[queueRef.current.length - 1];
    if (!last) return [];
    const acc = owner.current || 0;
    // With no internet, only what's on the phone.
    const here = isOnline(); const pool = prefs.current.allTracks.filter((x) => x.kind !== 'video' && playsInApp(x) && (here || Boolean(localSong(x.audioUrl))));
    const ids = upNext(last, pool, heardSongs(acc), {
      likes: new Set(prefs.current.likes), follows: new Set(prefs.current.follows), skip: new Set(queueRef.current.map((x) => x.id)),
      with: playedWith(acc, last.id), near: relatedNow(last.artistId || 0), alike: alikeNow(last.id), count: 12,
    });
    const index = new Map(pool.map((x) => [x.id, x]));
    return ids.map((id) => index.get(id)).filter((x): x is Track => Boolean(x));
  };

  // Nothing comes after: it stops there.
  const atEnd = () => { ended.current = true; startingUntil.current = 0; playlistRef.current?.pause(); setStatus((s) => ({ ...s, playing: false })); };
  const advance = () => {
    const nextIndex = indexRef.current + 1;
    if (fadeRef.current && !fadeRef.current.handing && nextIndex === fadeRef.current.nextIndex && nextIndex < queueRef.current.length) handOver(nextIndex);
    if (nextIndex < queueRef.current.length) startAt(nextIndex);
    else if (repeatRef.current === 'all' && queueRef.current.length) startAt(0);
    else if (prefs.current.autoplay && queueRef.current.length) {
      // Autoplay: when the list ends, carry on with what fits.
      const more = moreLikeThis();
      if (!more.length) { atEnd(); return; }
      const at = queueRef.current.length;
      queueRef.current = [...queueRef.current, ...more];
      setQueue(queueRef.current); setBase((b) => [...b, ...more]);
      startAt(at);
    }
    else atEnd();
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

  live.current = { advance, finishedOne, showOnLockScreen, remember };

  // The next two frequencies: their first bytes are asked for once this one is playing, so the
  // network and the media server already have them ready when "next" is pressed.
  const warmed = useRef(new Set<string>());
  const warmNext = (list: Track[], i: number) => {
    setTimeout(() => {
      list.slice(i + 1, i + 4).filter(isFile).forEach((item) => {
        if (warmed.current.has(item.audioUrl)) return;
        warmed.current.add(item.audioUrl);
        keepSong(item.audioUrl);
      });
    }, 800);
  };

  startAt = (i: number, autoplay = true) => {
    // Any other start (a tap, skipping, a new list) ends a crossfade on its way.
    if (!(fadeRef.current?.handing && i === fadeRef.current.nextIndex)) cancelFade();
    const list = queueRef.current;
    const track = list[i];
    if (!track) return;
    // A place kept for another song (it never loaded) isn't for a later time.
    if (wantSeek && wantSeek.id !== track.id) wantSeek = null;
    ended.current = false; indexRef.current = i;
    setIndex(i);
    remember(track.id);
    setStatus({ playing: autoplay, buffering: autoplay });
    setProgress(0, 0);

    if (!isFile(track)) {
      dropPlaylist();
      modeRef.current = 'youtube';
      ytRef.current?.load(track.youtubeId, autoplay);
      return;
    }

    if (modeRef.current === 'youtube') ytRef.current?.stop();
    modeRef.current = 'file';
    const playlist = ensurePlaylist();
    const run = runRef.current;
    startingUntil.current = autoplay ? Date.now() + 6000 : 0; pausedByHand.current = false;
    if (run && i >= run.start && i <= run.end && loadedRef.current === list) {
      quietUntil.current = Date.now() + 400;
      playlist.skipTo(i - run.start);
      if (autoplay) playlist.play();
      showOnLockScreen(track);
      warmNext(list, i);
      return;
    }

    // One player for the whole app: the old list is stopped and cleared before the new one goes in,
    // so two frequencies can never sound at the same time.
    quietUntil.current = Date.now() + 600;
    if (restTimer.current) clearTimeout(restTimer.current);
    playlist.pause();
    playlist.clear();
    // The chosen song goes in alone and starts right away; the next ones (up to 40) are added a
    // moment later, once it is playing, so they don't compete with it for the network.
    const nextRun = { start: i, end: i };
    // The phone's own copy when there is one: it starts at once, with no network.
    playlist.add({ uri: localSong(track.audioUrl) || track.audioUrl });
    keepSong(track.audioUrl);
    runRef.current = nextRun;
    loadedRef.current = list;
    playlist.loop = loopFor(nextRun);
    if (autoplay) playlist.play();
    if (runUpTo(list, i, i + 1, isFile) > i) {
      restTimer.current = setTimeout(() => {
        if (runRef.current !== nextRun || loadedRef.current !== list) return;
        // The queue as it is now: a song may have been added, moved or taken out meanwhile.
        const now = queueRef.current; const from = nextRun.end + 1; const end = runUpTo(now, nextRun.start, from, isFile);
        now.slice(from, end + 1).forEach((item) => playlist.add({ uri: localSong(item.audioUrl) || item.audioUrl }));
        nextRun.end = Math.max(nextRun.end, end);
        playlist.loop = loopFor(nextRun);
      }, 1500);
    }
    showOnLockScreen(track, !lockShown.current);
    lockShown.current = true;
    warmNext(list, i);
  };

  const playList = useCallback((tracks: Track[], startId?: number, options?: { shuffle?: boolean }) => {
    const mix = options?.shuffle ?? shuffle;
    if (options?.shuffle !== undefined) setShuffleState(options.shuffle);
    // No internet: only the songs downloaded on the phone can play, so the list keeps just those.
    if (!isOnline()) {
      const saved = tracks.filter((track) => track.audioUrl && localSong(track.audioUrl));
      if (saved.length) tracks = saved;
    }
    const pool = tracks.filter(playsInApp);
    const start = tracks.find((track) => track.id === startId) ?? (options?.shuffle ? pool[Math.floor(Math.random() * pool.length)] : pool[0]);
    if (!start) return;
    Haptics.selectionAsync().catch(() => {});
    // Songs that only exist as a Spotify / Apple Music link open in that app.
    if (!playsInApp(start)) { if (start.externalUrl) Linking.openURL(start.externalUrl); return; }
    // Tapping the song that is already loaded just resumes it.
    const now = queueRef.current[indexRef.current];
    if (now && now.id === start.id && modeRef.current && !ended.current && options?.shuffle === undefined) {
      if (!nowPlaying.current) { pressedAt.current = Date.now(); pausedByHand.current = false; startingUntil.current = Date.now() + 6000; setStatus((s) => ({ ...s, playing: true })); if (modeRef.current === 'file') playlistRef.current?.play(); else ytRef.current?.play(); }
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
    const pause = nowPlaying.current;
    pressedAt.current = Date.now(); pausedByHand.current = pause; startingUntil.current = pause ? 0 : Date.now() + 6000;
    if (!pause && ended.current) { startAt(indexRef.current + 1 < queueRef.current.length ? indexRef.current + 1 : indexRef.current); return; }
    // The button answers at once; the engine's own update follows.
    setStatus((s) => ({ ...s, playing: !pause }));
    if (pause) cancelFade();
    if (modeRef.current === 'file') { if (pause) playlistRef.current?.pause(); else playlistRef.current?.play(); }
    else if (modeRef.current === 'youtube') { if (pause) ytRef.current?.pause(); else ytRef.current?.play(); }
  }, [status.playing]);

  const seek = useCallback((seconds: number) => {
    cancelFade();
    // After the end: from that second again.
    if (ended.current && queueRef.current[indexRef.current]) { startAt(indexRef.current, false); pendingSeek(queueRef.current[indexRef.current].id, seconds); return; }
    setProgress(seconds);
    if (modeRef.current === 'file') playlistRef.current?.seekTo(seconds);
    else ytRef.current?.seek(seconds);
  }, []);

  // Play next / Play last: the song goes into the queue (and into the phone's player when that part
  // of the queue is already loaded there, so it plays without a gap).
  const addToQueue = useCallback((track: Track, playNext: boolean) => {
    if (!queueRef.current.length) { playList([track], track.id); return; }
    const at = playNext ? indexRef.current + 1 : queueRef.current.length;
    const list = [...queueRef.current.slice(0, at), track, ...queueRef.current.slice(at)];
    const now = queueRef.current[indexRef.current];
    if (fadeRef.current && fadeRef.current.nextIndex >= at) cancelFade();
    queueRef.current = list;
    setQueue(list);
    setBase((b) => putIn(b, track, playNext ? now : undefined));
    const run = runRef.current;
    const playlist = playlistRef.current;
    if (modeRef.current === 'file' && playlist && run && at <= run.end + 1 && at > run.start && track.audioUrl) {
      const file = (x: Track) => ({ uri: localSong(x.audioUrl) || x.audioUrl });
      try { slipIn(playlist, at - run.start, run.end - run.start + 1, file(track), list.slice(at + 1, run.end + 2).map(file)); run.end += 1; } catch { /* plays when reached */ }
    } else if (run && at <= run.end) run.end += 1;
    Haptics.selectionAsync().catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Only songs still to come change, so what's playing never stops. When they're already in the
  // phone's player, it's told the same thing.
  const takeOut = (at: number) => {
    const track = queueRef.current[at];
    if (!track || at <= indexRef.current) return null;
    if (fadeRef.current && fadeRef.current.nextIndex >= at) cancelFade();
    queueRef.current = queueRef.current.filter((_, i) => i !== at);
    if (!queueRef.current.includes(track)) setBase((b) => b.filter((x) => x !== track));
    const run = runRef.current;
    if (run && at >= run.start && at <= run.end) {
      try { playlistRef.current?.remove(at - run.start); } catch { /* it's skipped when reached */ }
      run.end -= 1;
    } else if (run && at < run.start) { run.start -= 1; run.end -= 1; }
    return track;
  };
  const removeFromQueue = useCallback((at: number) => { if (takeOut(at)) { setQueue(queueRef.current); Haptics.selectionAsync().catch(() => {}); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const moveToNext = useCallback((at: number) => { if (at <= indexRef.current + 1) return; const track = takeOut(at); if (track) addToQueue(track, true); }, [addToQueue]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = useCallback(() => {
    cancelFade(); skippedAt.current = Date.now();
    const run = runRef.current;
    if (modeRef.current === 'file' && playlistRef.current && run && indexRef.current < run.end) { quietUntil.current = 0; playlistRef.current.next(); }
    else advance();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const previous = useCallback(() => {
    cancelFade(); skippedAt.current = Date.now();
    // Like music apps: a few seconds in, "previous" starts the song again.
    if (positionRef.current > 3 || indexRef.current === 0) { seek(0); return; }
    const run = runRef.current;
    if (modeRef.current === 'file' && playlistRef.current && run && indexRef.current > run.start) { quietUntil.current = 0; playlistRef.current.previous(); }
    else startAt(indexRef.current - 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek]);

  const jumpTo = useCallback((i: number) => { startAt(i); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setShuffle = useCallback((on: boolean) => {
    setShuffleState(on);
    Haptics.selectionAsync().catch(() => {});
    const now = queueRef.current[indexRef.current];
    if (!now || !modeRef.current) return;
    // Rebuild the queue around the song that is playing, then carry on from the same spot.
    const ordered = on ? shuffled(base, now) : backInOrder(base, now);
    const at = ordered.indexOf(now);
    queueRef.current = ordered;
    setQueue(ordered);
    indexRef.current = at;
    setIndex(at);
    if (modeRef.current === 'file') {
      const position = positionRef.current;
      const wasPlaying = status.playing;
      dropPlaylist();
      startAt(at, wasPlaying);
      // Told once the song has loaded: asked before that it can be lost, and the song would start over.
      pendingSeek(now.id, position);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, status.playing]);

  const cycleRepeat = useCallback(() => {
    const order: Repeat[] = ['none', 'all', 'single'];
    const nextMode = order[(order.indexOf(repeatRef.current) + 1) % order.length];
    repeatRef.current = nextMode;
    setRepeat(nextMode);
    if (playlistRef.current && runRef.current) playlistRef.current.loop = loopFor(runRef.current);
    Haptics.selectionAsync().catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pauseAll = () => { cancelFade(); startingUntil.current = 0; playlistRef.current?.pause(); ytRef.current?.pause(); setStatus((s) => ({ ...s, playing: false })); };

  // Each account keeps its own player, like other apps: the song that was on, the list, where it
  // was, and what it played lately. Switching accounts puts this one away and brings the other back
  // (paused, at the same second).
  const { listener, ready, token, likes, follows } = useAccount();
  prefs.current.likes = likes; prefs.current.follows = follows;
  tokenRef.current = token;
  const owner = useRef<number | undefined>(undefined);
  const mine = useRef({ history, recents });
  mine.current = { history, recents };
  // Opening the app again, like Spotify: the song that was on comes back paused at the same second,
  // with its list (each account its own). Saved when a song changes, on pause, every few seconds
  // while playing, and when the app goes to the background.
  const saveSpot = useCallback(() => {
    const id = owner.current;
    if (id === undefined || !queueRef.current.length) return;
    const spot = keptSpot(queueRef.current, indexRef.current);
    AsyncStorage.setItem('luka.play.' + id, JSON.stringify({
      ids: spot.list.map((x) => x.id), index: spot.index, at: positionRef.current, history: mine.current.history, recents: mine.current.recents,
    })).catch(() => {});
  }, []);
  const restored = useRef(false);
  const restore = (id: number) => { restored.current = true; return AsyncStorage.getItem('luka.play.' + id).then((raw) => {
    if (owner.current !== id || queueRef.current.length) return;
    let saved: { ids?: number[]; index?: number; at?: number } = {};
    try { saved = JSON.parse(raw || '{}'); } catch { /* nothing saved */ }
    const byId = new Map(prefs.current.allTracks.map((x) => [x.id, x]));
    const list = (saved.ids || []).map((x) => byId.get(x)).filter((x): x is Track => Boolean(x));
    const at = placeAgain(saved.ids || [], saved.index || 0, list.map((x) => x.id));
    if (!list.length || at < 0) return;
    queueRef.current = list; setQueue(list); setBase(list);
    // Just switched to new code while a song played: it plays on from the same second.
    const playOn = Date.now() - Number(readNow(PLAY_ON) || 0) < 90000;
    if (readNow(PLAY_ON)) AsyncStorage.removeItem(PLAY_ON).catch(() => {});
    startAt(at, playOn);
    if ((saved.at || 0) > 1 && list[at].id === saved.ids?.[saved.index || 0]) pendingSeek(list[at].id, saved.at || 0);
  }).catch(() => {}); };
  // Before switching to new code: the song and its second are kept, and whether it was playing.
  useEffect(() => onBeforeRestart(async () => {
    saveSpotNow.current?.();
    await new Promise((r) => setTimeout(r, 150));
    if (statusRef.current) await AsyncStorage.setItem(PLAY_ON, String(Date.now()));
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  // A song playing with the app in the background (screen locked, another app open) isn't cut for new code.
  // A browser doesn't let it play on by itself after the page is read again, so there it always waits.
  useEffect(() => holdUpdatesWhile(() => statusRef.current && (Platform.OS === 'web' || AppState.currentState !== 'active')), []); // eslint-disable-line react-hooks/exhaustive-deps
  // The catalog may arrive just after the account: the song comes back then.
  useEffect(() => { if (!restored.current && owner.current !== undefined && allTracks.length && !queueRef.current.length) restore(owner.current); }, [allTracks.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveSpotNow = useRef(saveSpot);
  saveSpotNow.current = saveSpot;
  const statusRef = useRef(false);
  statusRef.current = status.playing;
  useEffect(() => { saveSpot(); }, [current?.id, status.playing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!status.playing) return;
    const t = setInterval(saveSpot, 8000);
    return () => clearInterval(t);
  }, [status.playing, saveSpot]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') saveSpot(); });
    return () => sub.remove();
  }, [saveSpot]);
  // A song stuck loading (the connection dropped and came back) starts again from where it was.
  useEffect(() => {
    if (!status.playing || !status.buffering || modeRef.current !== 'file') return;
    // (Still no connection: looked at again until there is.)
    let t: ReturnType<typeof setTimeout>; const again = () => {
      if (!queueRef.current[indexRef.current]) return;
      if (!isOnline()) { t = setTimeout(again, 3000); return; }
      const at = positionRef.current;
      const track = queueRef.current[indexRef.current];
      dropPlaylist();
      startAt(indexRef.current, true);
      if (at > 1) pendingSeek(track.id, at);
    };
    t = setTimeout(again, 15000);
    return () => clearTimeout(t);
  }, [status.playing, status.buffering, current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready) return;
    const id = listener?.id ?? 0;
    if (owner.current === undefined) { owner.current = id; if (prefs.current.allTracks.length) restore(id); return; }
    if (owner.current === id) return;
    const before = owner.current;
    owner.current = id;
    AsyncStorage.setItem('luka.play.' + before, JSON.stringify({
      ids: queueRef.current.map((x) => x.id), index: indexRef.current, at: positionRef.current, history: mine.current.history, recents: mine.current.recents,
    })).catch(() => {});
    // Silence and empty the player before the other account's comes in.
    cancelFade();
    startingUntil.current = 0;
    playlistRef.current?.pause();
    playlistRef.current?.clear();
    ytRef.current?.stop();
    dropPlaylist();
    modeRef.current = null;
    queueRef.current = []; setQueue([]); setBase([]); indexRef.current = 0; setIndex(0);
    setStatus({ playing: false, buffering: false }); setProgress(0, 0);
    AsyncStorage.getItem('luka.play.' + id).then((raw) => {
      if (owner.current !== id) return;
      let saved: { ids?: number[]; index?: number; at?: number; history?: number[]; recents?: { type: 'track' | 'artist'; id: number }[] } = {};
      try { saved = JSON.parse(raw || '{}'); } catch { /* nothing saved */ }
      setHistory(saved.history || []); setRecents(saved.recents || []);
      AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(saved.history || [])).catch(() => {});
      AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(saved.recents || [])).catch(() => {});
      const byId = new Map(prefs.current.allTracks.map((x) => [x.id, x]));
      const list = (saved.ids || []).map((x) => byId.get(x)).filter((x): x is Track => Boolean(x));
      const at = placeAgain(saved.ids || [], saved.index || 0, list.map((x) => x.id));
      if (!list.length || at < 0) return;
      queueRef.current = list; setQueue(list); setBase(list);
      startAt(at, false);
      if ((saved.at || 0) > 1 && list[at].id === saved.ids?.[saved.index || 0]) pendingSeek(list[at].id, saved.at || 0);
    }).catch(() => {});
  }, [ready, listener?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setSleep = useCallback((minutes: number | 'end' | null) => {
    if (sleepTimer.current) clearTimeout(sleepTimer.current);
    sleepTimer.current = null;
    if (minutes === 'end') cancelFade();
    sleepEndRef.current = minutes === 'end';
    setSleepAtEnd(minutes === 'end');
    if (typeof minutes === 'number') {
      setSleepAt(Date.now() + minutes * 60000);
      sleepTimer.current = setTimeout(() => { pauseAll(); setSleepAt(null); }, minutes * 60000);
    } else {
      setSleepAt(null);
    }
  }, []);

  // The last song of a list: what comes after it is put in line now, so it follows with no gap (and shows
  // in the queue).
  useEffect(() => {
    if (!status.playing || !current || index !== queue.length - 1 || repeat !== 'none' || !flags.autoplay || sleepAtEnd || modeRef.current !== 'file') return;
    relatedNow(current.artistId || 0);
    alikeNow(current.id);
    const id = setTimeout(() => {
      if (indexRef.current !== queueRef.current.length - 1 || queueRef.current[indexRef.current]?.id !== current.id) return;
      const more = moreLikeThis();
      if (!more.length) return;
      const at = queueRef.current.length;
      const list = [...queueRef.current, ...more];
      const run = runRef.current; const playlist = playlistRef.current;
      queueRef.current = list; setQueue(list); setBase((b) => [...b, ...more]);
      if (playlist && run && run.end === at - 1) {
        try { more.forEach((x) => playlist.add({ uri: localSong(x.audioUrl) || x.audioUrl })); run.end = list.length - 1; loadedRef.current = list; } catch { /* they start one by one when reached */ }
      }
    }, 6000);
    return () => clearTimeout(id);
  }, [current?.id, index, queue.length, status.playing, repeat, flags.autoplay, sleepAtEnd]); // eslint-disable-line react-hooks/exhaustive-deps
  // What the account played before this phone fills the scores in, once.
  useEffect(() => {
    if (!listener?.id || !token || !allTracks.length) return;
    const id = setTimeout(() => { bringListens(listener.id, token, (x) => prefs.current.allTracks.find((s) => s.id === x)?.artistId || 0).catch(() => {}); }, 5000);
    return () => clearTimeout(id);
  }, [listener?.id, token, allTracks.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearHistory = useCallback(() => { forgetListens(owner.current || 0); setHistory([]); setRecents([]); AsyncStorage.multiRemove([HISTORY_KEY, RECENTS_KEY]).catch(() => {}); }, []);
  const hush = useCallback(() => pauseAll(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = useCallback(() => {
    pauseAll();
    if (restTimer.current) clearTimeout(restTimer.current);
    try { playlistRef.current?.clear(); playlistRef.current?.clearLockScreenControls?.(); } catch { /* already empty */ }
    lockShown.current = false;
    ytRef.current?.stop();
    dropPlaylist();
    modeRef.current = null;
    queueRef.current = []; setQueue([]); setBase([]); indexRef.current = 0; setIndex(0);
    setProgress(0, 0); setSleep(null);
    AsyncStorage.setItem('luka.play.' + (owner.current ?? 0), JSON.stringify({ history: mine.current.history, recents: mine.current.recents })).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const visitArtist = useCallback((id: number) => pushRecent('artist', id), [pushRecent]);

  const value = useMemo<Player>(() => ({
    current, queue, index,
    playing: status.playing,
    buffering: status.buffering,
    shuffle, repeat, sleepAt, sleepAtEnd, history, recents, visitArtist,
    playList, addToQueue, removeFromQueue, moveToNext, toggle, hush, close, next, previous, seek, jumpTo, setShuffle, cycleRepeat, setSleep, clearHistory,
    crossfade, setCrossfade,
  }), [crossfade, setCrossfade, recents, visitArtist, clearHistory, current, queue, index, status, shuffle, repeat, sleepAt, sleepAtEnd, history, playList, addToQueue, removeFromQueue, moveToNext, toggle, next, previous, seek, jumpTo, setShuffle, cycleRepeat, setSleep]);

  // What rows need to know (is this the song, is it playing), apart from everything else: a list of a
  // hundred songs redraws two rows when the song changes, not a hundred.
  play.list = playList;
  useEffect(() => { onNow = { id: current?.id || 0, playing: status.playing }; nowWatchers.forEach((f) => f()); }, [current?.id, status.playing]);

  return (
    <PlayerContext.Provider value={value}>
      <ProgressContext.Provider value={progress}>
      {children}
      </ProgressContext.Provider>
      {/* YouTube playback is off: every frequency in the app now has its own audio file. */}
    </PlayerContext.Provider>
  );
}

/** Gets a song ready before it is played (a finger on it, or a list on screen): its first bytes,
 *  which also makes the nearest Cloudflare edge keep the whole file. */
const warmed = new Set<string>();
export function warmTrack(track?: Track | null) {
  const url = track?.source === 'file' ? track.audioUrl : '';
  // Data Saver: nothing is fetched before it's played.
  if (!url || warmed.has(url) || songSaverOn() || !isOnline()) return;
  warmed.add(url);
  if (localSong(url)) return;
  fetch(url, { headers: { Range: 'bytes=0-262143' } }).then((r) => r.arrayBuffer()).catch(() => warmed.delete(url));
  keepSong(url);
}

/** Asks the player to jump to a second of a song as soon as that song has loaded (shared moments, Jam). */
let wantSeek: { id: number; at: number } | null = null;
/** Where the song is right now, without redrawing anything every quarter second. */
let lastPosition = 0;
export const livePosition = () => lastPosition;
export function pendingSeek(id: number, at: number) { wantSeek = at > 0 ? { id, at } : null; }

let onNow = { id: 0, playing: false };
const nowWatchers = new Set<() => void>();
const watchNow = (f: () => void) => { nowWatchers.add(f); return () => { nowWatchers.delete(f); }; };
/** 'playing', 'paused' or '' for this song (a row redraws only when its own answer changes). */
export const useSongState = (id: number) => useSyncExternalStore(watchNow, () => (onNow.id !== id ? '' : onNow.playing ? 'playing' : 'paused'), () => '');
/** Whether a song is playing now, whichever it is. */
export const useSounding = () => useSyncExternalStore(watchNow, () => onNow.playing, () => false);
const play: { list: Player['playList'] | null } = { list: null };
/** Plays a list from anywhere, without following the player. */
export const playFrom: Player['playList'] = (...a) => play.list?.(...a);

export function usePlayer() {
  const value = useContext(PlayerContext);
  if (!value) throw new Error('usePlayer outside PlayerProvider');
  return value;
}

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
