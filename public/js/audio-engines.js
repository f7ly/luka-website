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
  if (spotifyUri(link)) return 'spotify';
  if (soundcloudLink(link)) return 'soundcloud';
  return platformEmbedURL(link) ? 'embed' : '';
}

export function spotifyUri(value) {
  try {
    const url = new URL(value);
    if (url.hostname !== 'open.spotify.com') return '';
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] && /^intl-/.test(parts[0])) parts.shift();
    if (parts.length >= 2 && ['track', 'episode', 'album', 'playlist', 'show'].includes(parts[0]) && /^\w+$/.test(parts[1]))
      return 'spotify:' + parts[0] + ':' + parts[1];
  } catch {}
  return '';
}

export function soundcloudLink(value) {
  try {
    const url = new URL(value);
    return /(^|\.)soundcloud\.com$/.test(url.hostname) && url.pathname.split('/').filter(Boolean).length >= 2 ? url.href : '';
  } catch { return ''; }
}

/** Cover art for Spotify and SoundCloud links, from their public embed info. */
export async function platformCover(link) {
  try {
    const api = spotifyUri(link)
      ? 'https://open.spotify.com/oembed?url=' + encodeURIComponent(link)
      : soundcloudLink(link) ? 'https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(link) : '';
    if (!api) return '';
    const response = await fetch(api, { credentials: 'omit' });
    if (!response.ok) return '';
    const info = await response.json();
    return safeURL(info.thumbnail_url || '');
  } catch { return ''; }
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
      // A tiny player: YouTube's default 640px frame made iPhones zoom the page out.
      player = new YT.Player(mount, {
        width: '2',
        height: '2',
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

function loadScript(src, ready, key) {
  const cache = loadScript.cache || (loadScript.cache = {});
  if (cache[key]) return cache[key];
  cache[key] = new Promise((resolve, reject) => {
    const done = ready();
    if (done) { resolve(done); return; }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => { const api = ready(); if (api) resolve(api); };
    script.onerror = () => { delete cache[key]; reject(new Error('Could not reach ' + src)); };
    document.head.append(script);
  });
  return cache[key];
}

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('timeout')), ms);
  promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
});

/**
 * A Spotify link played through Spotify's embed, with LuKa's own buttons on top.
 * Visitors who are not signed in to Spotify hear the 30 second preview; the volume
 * is controlled inside Spotify's player, not from here.
 */
export function spotifyEngine(host, on) {
  let controller = null;
  let ready = null;
  let position = 0;
  let length = 0;
  let wasPlaying = false;
  let playing = false;
  let announced = false;

  const create = uri => {
    ready = withTimeout(new Promise((resolve, reject) => {
      const start = api => {
        const mount = document.createElement('div');
        host.append(mount);
        api.createController(mount, { uri, width: '100%', height: 152 }, made => {
          controller = made;
          made.addListener('playback_update', event => {
            const data = event.data || {};
            position = (data.position || 0) / 1000;
            length = (data.duration || 0) / 1000;
            if (data.isBuffering) { on.state('buffering'); return; }
            if (!data.isPaused) {
              playing = true; wasPlaying = true;
              on.state('playing');
              if (!announced && length > 0 && length <= 31) { announced = true; on.note && on.note('preview'); }
            } else {
              const finished = wasPlaying && length > 0 && (position >= length - 1.5 || position === 0);
              playing = false;
              if (finished) { wasPlaying = false; on.state('ended'); }
              else on.state('paused');
            }
            on.time();
          });
          made.addListener('ready', () => resolve());
          made.addListener('initialization_error', () => reject(new Error('Spotify refused')));
          made.addListener('account_error', () => on.state('error'));
        });
      };
      if (window.SpotifyIframeApi) { start(window.SpotifyIframeApi); return; }
      const earlier = window.onSpotifyIframeApiReady;
      window.onSpotifyIframeApiReady = api => { window.SpotifyIframeApi = api; if (earlier) earlier(api); start(api); };
      loadScript('https://open.spotify.com/embed/iframe-api/v1', () => null, 'spotify').catch(reject);
    }), 9000);
    ready.catch(() => on.state('error'));
  };
  const whenReady = fn => ready ? ready.then(fn).catch(() => {}) : Promise.resolve();

  return {
    load(item, autoplay) {
      const uri = spotifyUri(safeURL(item.external_url || ''));
      position = 0; length = 0; wasPlaying = false; playing = false; announced = false;
      if (!controller && !ready) { create(uri); if (autoplay) whenReady(() => controller.play()); return; }
      whenReady(() => { controller.loadUri(uri); if (autoplay) controller.play(); });
    },
    play() { return whenReady(() => controller.resume ? controller.resume() : controller.togglePlay()).then(() => true); },
    pause() { whenReady(() => controller.pause()); },
    stop() { playing = false; whenReady(() => controller.pause()); },
    seek(seconds) { whenReady(() => controller.seek(seconds)); },
    setVolume() {},
    setMuted() {},
    time() { return position; },
    duration() { return length; },
    playing() { return playing; }
  };
}

/** A SoundCloud link played through SoundCloud's widget, with LuKa's own buttons on top. */
export function soundcloudEngine(host, on) {
  let widget = null;
  let ready = null;
  let position = 0;
  let length = 0;
  let playing = false;
  let volume = 1;
  let muted = false;

  const apply = () => { if (widget) widget.setVolume(muted ? 0 : Math.round(volume * 100)); };
  const embed = link => 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(link) + '&auto_play=false&visual=false&show_artwork=false';
  const fetchLength = () => widget.getDuration(ms => { length = (ms || 0) / 1000; on.time(); });

  const create = link => {
    ready = withTimeout(loadScript('https://w.soundcloud.com/player/api.js', () => (window.SC && window.SC.Widget ? window.SC : null), 'soundcloud').then(SC => new Promise(resolve => {
      const frame = document.createElement('iframe');
      frame.allow = 'autoplay';
      frame.title = 'LuKa';
      frame.src = embed(link);
      host.append(frame);
      widget = SC.Widget(frame);
      const E = SC.Widget.Events;
      widget.bind(E.READY, () => { apply(); fetchLength(); resolve(); });
      widget.bind(E.PLAY, () => { playing = true; on.state('playing'); fetchLength(); });
      widget.bind(E.PAUSE, () => { playing = false; on.state('paused'); });
      widget.bind(E.FINISH, () => { playing = false; on.state('ended'); });
      widget.bind(E.ERROR, () => on.state('error'));
      widget.bind(E.PLAY_PROGRESS, event => { position = (event.currentPosition || 0) / 1000; on.time(); });
    })), 9000);
    ready.catch(() => on.state('error'));
  };
  const whenReady = fn => ready ? ready.then(fn).catch(() => {}) : Promise.resolve();

  return {
    load(item, autoplay) {
      const link = soundcloudLink(safeURL(item.external_url || ''));
      position = 0; length = 0; playing = false;
      if (!widget && !ready) { create(link); if (autoplay) whenReady(() => widget.play()); return; }
      whenReady(() => widget.load(link, { auto_play: Boolean(autoplay), visual: false, callback: () => { apply(); fetchLength(); } }));
    },
    play() { return whenReady(() => { apply(); widget.play(); }).then(() => true); },
    pause() { whenReady(() => widget.pause()); },
    stop() { playing = false; whenReady(() => widget.pause()); },
    seek(seconds) { whenReady(() => widget.seekTo(seconds * 1000)); },
    setVolume(value) { volume = value; apply(); },
    setMuted(value) { muted = value; apply(); },
    time() { return position; },
    duration() { return length; },
    playing() { return playing; }
  };
}
