import { safeURL } from './utils.js';

/**
 * Ways to play a track behind the homepage player. Each engine looks the same
 * to the player (load, play, pause, seek, volume), so a track can come from
 * an audio file or from a YouTube link and the buttons behave the same.
 */

const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'];

export function youtubeId(value) {
  try {
    const url = new URL(value);
    if (!YOUTUBE_HOSTS.includes(url.hostname)) return '';
    if (url.hostname === 'youtu.be') return url.pathname.split('/').filter(Boolean)[0] || '';
    if (url.pathname === '/watch') return url.searchParams.get('v') || '';
    const match = url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/);
    return match ? match[1] : '';
  } catch { return ''; }
}

/** Thumbnails from sharpest to safest; the 16:9 ones have no black bars, so they fill a square cleanly. */
export function youtubeThumbnails(id) {
  if (!id) return [];
  const base = 'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/';
  return [base + 'maxresdefault.jpg', base + 'mqdefault.jpg'];
}

/** Spotify, Apple Music and SoundCloud links cannot be driven from outside, so they open their own embed. */
export function platformEmbedURL(value, autoplay = false) {
  try {
    const url = new URL(value);
    if (url.hostname === 'music.apple.com' || url.hostname === 'www.music.apple.com') {
      url.hostname = 'embed.music.apple.com';
      if (autoplay) url.searchParams.set('autoPlay', 'true');
      return url.href;
    }
    if (url.hostname === 'open.spotify.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['track', 'album', 'playlist', 'episode', 'show'].includes(parts[0]))
        return 'https://open.spotify.com/embed/' + parts[0] + '/' + parts[1] + '?utm_source=generator' + (autoplay ? '&autoplay=1' : '');
    }
    if (url.hostname.includes('soundcloud.com'))
      return 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(url.href) + '&auto_play=' + (autoplay ? 'true' : 'false') + '&visual=true';
  } catch {}
  return '';
}

/** Which engine a track needs: 'file', 'youtube', 'embed', or '' when it cannot be played. */
export function sourceKind(item) {
  if (safeURL(item?.media_url || '')) return 'file';
  const link = safeURL(item?.external_url || '');
  if (!link) return '';
  if (youtubeId(link)) return 'youtube';
  return platformEmbedURL(link) ? 'embed' : '';
}

/** A plain audio file played by an <audio> element. */
export function fileEngine(audio, on) {
  audio.preload = 'auto';
  audio.playsInline = true;
  audio.setAttribute('playsinline', '');
  audio.addEventListener('playing', () => on.state('playing'));
  audio.addEventListener('pause', () => { if (!audio.ended) on.state('paused'); });
  audio.addEventListener('ended', () => on.state('ended'));
  audio.addEventListener('waiting', () => on.state('buffering'));
  audio.addEventListener('error', () => on.state('error'));
  audio.addEventListener('timeupdate', () => on.time());
  audio.addEventListener('loadedmetadata', () => on.time());
  return {
    load(item) {
      audio.removeAttribute('crossorigin');
      audio.src = safeURL(item.media_url);
      audio.load();
    },
    play() { const p = audio.play(); return p && p.then ? p.then(() => true, () => false) : Promise.resolve(true); },
    pause() { audio.pause(); },
    stop() { audio.pause(); audio.removeAttribute('src'); audio.load(); },
    seek(seconds) { audio.currentTime = seconds; },
    setVolume(value) { try { audio.volume = value; } catch {} },
    setMuted(value) { audio.muted = value; },
    time() { return audio.currentTime || 0; },
    duration() { return Number.isFinite(audio.duration) ? audio.duration : 0; },
    playing() { return !audio.paused && !audio.ended; }
  };
}

let youtubeApi;
function loadYouTubeApi() {
  if (youtubeApi) return youtubeApi;
  youtubeApi = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) { resolve(window.YT); return; }
    const earlier = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (earlier) earlier(); resolve(window.YT); };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => { youtubeApi = null; reject(new Error('YouTube could not be reached')); };
    document.head.append(script);
  });
  return youtubeApi;
}

/**
 * A YouTube link played as audio. The page keeps YouTube's own player tucked
 * away and shows the LuKa player in front of it.
 */
export function youtubeEngine(host, on) {
  let player = null;
  let ready = null;
  let timer = 0;
  let volume = 1;
  let muted = false;

  const startClock = () => { if (!timer) timer = setInterval(() => on.time(), 250); };
  const stopClock = () => { clearInterval(timer); timer = 0; };

  const apply = () => {
    if (!player || !player.setVolume) return;
    player.setVolume(Math.round(volume * 100));
    if (muted) player.mute(); else player.unMute();
  };

  const create = id => {
    ready = loadYouTubeApi().then(YT => new Promise(resolve => {
      const mount = document.createElement('div');
      host.append(mount);
      player = new YT.Player(mount, {
        host: 'https://www.youtube-nocookie.com',
        videoId: id,
        playerVars: { playsinline: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, origin: location.origin },
        events: {
          onReady: () => { apply(); resolve(); },
          onStateChange: event => {
            const s = event.data;
            if (s === 1) { startClock(); on.state('playing'); }
            else if (s === 2) { stopClock(); on.state('paused'); }
            else if (s === 0) { stopClock(); on.state('ended'); }
            else if (s === 3) on.state('buffering');
            if (s === 1 || s === 5) on.time();
          },
          onError: () => { stopClock(); on.state('error'); }
        }
      });
    }));
    ready.catch(() => on.state('error'));
  };

  const whenReady = fn => ready ? ready.then(fn).catch(() => {}) : Promise.resolve();

  return {
    load(item, autoplay) {
      const id = youtubeId(safeURL(item.external_url || ''));
      stopClock();
      if (!player) { create(id); return; }
      whenReady(() => { if (autoplay) player.loadVideoById(id); else player.cueVideoById(id); });
    },
    play() {
      return whenReady(() => { apply(); player.playVideo(); }).then(() => true);
    },
    pause() { whenReady(() => player.pauseVideo()); },
    stop() { stopClock(); whenReady(() => player.stopVideo()); },
    seek(seconds) { whenReady(() => player.seekTo(seconds, true)); },
    setVolume(value) { volume = value; apply(); },
    setMuted(value) { muted = value; apply(); },
    time() { return player && player.getCurrentTime ? player.getCurrentTime() || 0 : 0; },
    duration() { return player && player.getDuration ? player.getDuration() || 0 : 0; },
    playing() { return !!player && player.getPlayerState && player.getPlayerState() === 1; }
  };
}
