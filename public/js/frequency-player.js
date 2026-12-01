import { PREVIEW_MODE } from './config.js';
import { $, safeURL } from './utils.js';
import { trimCover, frameRatio } from './cover-fit.js';
import { setupShare } from './freq-share.js';
import { fileEngine, youtubeEngine, spotifyEngine, soundcloudEngine, platformCover, youtubeId, youtubeThumbnails, platformEmbedURL, sourceKind } from './audio-engines.js';

/**
 * The homepage player. Tracks come from the Studio library; a track can be an
 * uploaded file or a link (YouTube plays as plain audio, Spotify / Apple Music
 * / SoundCloud open their own player inside the card).
 */
export function setupFrequencyPlayer(audioItems, options = {}) {
  const root = $('#frequencyDeck');
  if (!root || root.dataset.bound) return;
  root.dataset.bound = '1';
  const items = audioItems.filter(item => sourceKind(item));
  if (!items.length) {
    root.hidden = true;
    root.closest('#featuredFrequencySlot')?.classList.add('is-empty');
    return;
  }
  root.hidden = false;

  const el = {
    glass: $('.freq-glass', root),
    cover: $('#freqCover'),
    art: $('#freqArt'),
    title: $('#freqTitle'),
    artist: $('#freqArtist'),
    status: $('#freqStatus'),
    current: $('#freqCurrent'),
    duration: $('#freqDuration'),
    seek: $('#freqSeek'),
    toggle: $('#freqToggle'),
    prev: $('#freqPrev'),
    next: $('#freqNext'),
    mute: $('#freqMute'),
    volume: $('#freqVolume'),
    queue: $('#freqQueue'),
    embed: $('#freqEmbed'),
    embedFrame: $('#freqEmbedFrame'),
    embedOpen: $('#freqEmbedOpen'),
    audio: $('#freqAudio'),
    youtubeHost: $('#freqYouTube'),
    share: $('#freqShare'),
    more: $('#freqMore')
  };

  const arabic = () => document.documentElement.lang === 'ar';
  const say = (en, ar) => (arabic() ? ar : en);
  const read = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
  const keep = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

  let index = 0;
  let kind = '';
  let seeking = false;
  let pendingAutoplay = false;
  // On phones and tablets the device's own volume buttons are the control, so the player stays at full level.
  const touchDevice = window.matchMedia('(pointer: coarse)').matches;
  let userVolume = touchDevice ? 1 : Math.min(1, Math.max(0, Number(read('luka_volume', '0.8')) || 0));
  let muted = touchDevice ? false : read('luka_muted', '0') === '1';
  let fadeLevel = 1;
  let fadeFrame = 0;
  let previewNote = false;
  let wantFade = false;

  // iPhone fixes the media volume to the phone's buttons, so only mute is offered there.
  const volumeWorks = (() => { try { const probe = new Audio(); probe.volume = .5; return probe.volume === .5; } catch { return false; } })();
  if (el.volume) el.volume.hidden = !volumeWorks;

  const engines = {};
  const makeHandlers = which => ({
    state: s => { if (which === kind) onState(s); },
    time: () => { if (which === kind) tick(); },
    note: n => {
      if (which !== kind || n !== 'preview') return;
      previewNote = true;
      setStatus(say('30-second preview. Sign in to Spotify in this browser to hear it in full.', 'معاينة ٣٠ ثانية. سجّل دخولك في سبوتيفاي من هالمتصفح عشان تسمعها كاملة.'), safeURL(items[index]?.external_url || ''));
    }
  });
  const platformHost = document.createElement('div');
  platformHost.className = 'freq-platform';
  platformHost.setAttribute('aria-hidden', 'true');
  root.append(platformHost);
  const engineFor = which => {
    if (!engines[which]) {
      const on = makeHandlers(which);
      engines[which] = which === 'file' ? fileEngine(el.audio, on)
        : which === 'youtube' ? youtubeEngine(el.youtubeHost, on)
        : which === 'spotify' ? spotifyEngine(platformHost, on)
        : soundcloudEngine(platformHost, on);
    }
    return engines[which];
  };
  const PLAYABLE = ['file', 'youtube', 'spotify', 'soundcloud'];
  const active = () => (PLAYABLE.includes(kind) ? engines[kind] : null);

  const clock = value => {
    const s = Number(value);
    if (!Number.isFinite(s) || s < 0) return '0:00';
    return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  };
  const fill = (input, fraction) => input?.style.setProperty('--p', Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 10 + '%');

  let sent = '';
  const output = () => {
    const engine = active();
    if (!engine) return;
    const level = userVolume * fadeLevel;
    const key = kind + '|' + muted + '|' + level.toFixed(3);
    if (key === sent) return;
    sent = key;
    engine.setMuted(muted);
    engine.setVolume(level);
  };
  // Tracks start at full level. A gradual fade sent dozens of volume messages a second to
  // the YouTube player, which made play and pause lag and the level jump.
  const fadeIn = () => {
    cancelAnimationFrame(fadeFrame);
    fadeFrame = 0;
    fadeLevel = 1;
    output();
  };

  const labels = () => {
    const playing = root.classList.contains('is-playing');
    const silent = muted || userVolume === 0;
    el.toggle.setAttribute('aria-label', playing ? say('Pause', 'إيقاف مؤقت') : say('Play', 'تشغيل'));
    el.prev.setAttribute('aria-label', say('Previous track', 'السابق'));
    el.next.setAttribute('aria-label', say('Next track', 'التالي'));
    el.mute.setAttribute('aria-label', silent ? say('Unmute', 'تشغيل الصوت') : say('Mute', 'كتم الصوت'));
    el.volume?.setAttribute('aria-label', say('Volume', 'مستوى الصوت'));
    el.seek.setAttribute('aria-label', say('Seek through track', 'التقدّم في المقطع'));
    el.share?.setAttribute('aria-label', say('Share this track', 'شارك المقطع'));
    if (el.more) el.more.textContent = say('Want to hear other frequencies?', 'تبي تسمع ترددات ثانية؟');
    el.artist.textContent = say('LuKa', 'لوكا');
  };
  const renderVolume = () => {
    const silent = muted || userVolume === 0;
    el.mute.classList.toggle('is-muted', silent);
    if (el.volume) { el.volume.value = String(Math.round((muted ? 0 : userVolume) * 100)); fill(el.volume, muted ? 0 : userVolume); }
    labels();
  };

  const setPlaying = on => {
    root.classList.toggle('is-playing', on);
    if (options.onState) options.onState(on);
    root.classList.remove('is-loading');
    labels();
  };
  const setStatus = (message, link) => {
    el.status.replaceChildren();
    if (!message) return;
    el.status.append(message);
    if (link) {
      const a = document.createElement('a');
      a.href = link; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.textContent = say('Open the original', 'افتح الأصل');
      el.status.append(' ', a);
    }
  };

  function onState(s) {
    if (s === 'playing') {
      const wasPlaying = root.classList.contains('is-playing');
      pendingAutoplay = false;
      if (!previewNote) setStatus('');
      setPlaying(true);
      if (!wasPlaying && wantFade) fadeIn();
      wantFade = false;
    } else if (s === 'paused') {
      setPlaying(false);
    } else if (s === 'buffering') {
      root.classList.add('is-loading');
    } else if (s === 'ended') {
      setPlaying(false);
      show(index + 1, true);
    } else if (s === 'error') {
      setPlaying(false);
      if ((kind === 'spotify' || kind === 'soundcloud') && platformEmbedURL(safeURL(items[index]?.external_url || ''))) {
        engines[kind]?.stop();
        kind = 'embed';
        root.classList.add('is-embed-track');
        openEmbed(items[index]);
        return;
      }
      setStatus(say('This track would not play.', 'ما قدرنا نشغّل هذا المقطع.'), safeURL(items[index]?.external_url || ''));
    }
  }

  function tick() {
    const engine = active();
    if (!engine) return;
    const total = engine.duration();
    const now = engine.time();
    el.current.textContent = clock(seeking ? total * Number(el.seek.value) / 1000 : now);
    if (options.onTime) options.onTime(now, total);
    const solo = root.classList.contains('freq-solo');
    el.duration.textContent = !total ? '0:00' : solo ? '-' + clock(Math.max(0, total - now)) : clock(total);
    if (!seeking && total) {
      el.seek.value = String(Math.round(now / total * 1000));
      fill(el.seek, now / total);
    }
  }

  let artStamp = 0;
  let trimmedURL = '';

  function setFrame(ratio) {
    const r = frameRatio(ratio);
    el.cover.style.setProperty('--ratio', String(r));
    root.classList.toggle('is-wide-cover', r > 1.15);
  }

  function showArtwork(item) {
    const link = safeURL(item.external_url || '');
    const own = safeURL(item.artwork_url || '');
    const choices = own ? [own] : (kind === 'youtube' ? youtubeThumbnails(youtubeId(link)) : []);
    const stamp = ++artStamp;
    if (!own && (kind === 'spotify' || kind === 'soundcloud')) {
      platformCover(link).then(url => {
        if (stamp !== artStamp || !url) return;
        choices.push(url);
        use(0);
      });
    }
    if (trimmedURL) { URL.revokeObjectURL(trimmedURL); trimmedURL = ''; }
    setFrame(1);
    const paint = (url, ratio) => {
      if (stamp !== artStamp) return;
      el.art.onload = null;
      if (el.art.getAttribute('src') !== url) el.art.src = url;
      el.cover.classList.remove('is-empty');
      root.style.setProperty('--freq-art', 'url("' + url.replace(/"/g, '%22') + '")');
      setFrame(ratio);
    };
    const use = n => {
      const url = choices[n];
      if (!url) {
        el.art.hidden = true;
        el.art.removeAttribute('src');
        el.cover.classList.add('is-empty');
        root.style.removeProperty('--freq-art');
        return;
      }
      el.art.onload = async () => {
        // YouTube answers a missing sharp thumbnail with a tiny grey placeholder.
        if (el.art.naturalWidth <= 120 && choices[n + 1]) { use(n + 1); return; }
        const natural = el.art.naturalWidth / (el.art.naturalHeight || 1);
        el.cover.classList.remove('is-empty');
        root.style.setProperty('--freq-art', 'url("' + url.replace(/"/g, '%22') + '")');
        setFrame(natural);
        const fit = await trimCover(url);
        if (stamp !== artStamp || !fit) return;
        if (fit.trimmed) trimmedURL = fit.url;
        paint(fit.trimmed ? fit.url : url, fit.ratio);
      };
      el.art.onerror = () => use(n + 1);
      el.art.hidden = false;
      el.art.src = url;
    };
    use(0);
    el.art.alt = (item.title || 'LuKa') + ' artwork';
  }

  function renderQueue() {
    if (items.length < 2 || options.hideQueue) { el.queue.hidden = true; return; }
    el.queue.hidden = false;
    el.queue.replaceChildren(...items.map((item, i) => {
      const li = document.createElement('li');
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'freq-row';
      const thumb = document.createElement('img');
      thumb.alt = '';
      thumb.loading = 'lazy';
      const own = safeURL(item.artwork_url || '');
      const yt = youtubeId(safeURL(item.external_url || ''));
      const thumbUrl = own || (yt ? youtubeThumbnails(yt)[1] : '');
      if (thumbUrl) thumb.src = thumbUrl;
      thumb.onerror = () => { thumb.removeAttribute('src'); };
      const name = document.createElement('span');
      name.className = 'freq-row-title';
      name.textContent = item.title || say('Untitled', 'بدون عنوان');
      const bars = document.createElement('span');
      bars.className = 'freq-bars';
      bars.setAttribute('aria-hidden', 'true');
      bars.innerHTML = '<i></i><i></i><i></i>';
      row.append(thumb, name, bars);
      row.addEventListener('click', () => { if (i === index) toggle(); else show(i, true); });
      li.append(row);
      return li;
    }));
  }
  function markQueue() {
    el.queue.querySelectorAll('.freq-row').forEach((row, k) => row.setAttribute('aria-current', String(k === index)));
  }

  function closeEmbed() {
    el.embedFrame.src = 'about:blank';
    el.embed.hidden = true;
    root.classList.remove('is-embedded');
  }
  function openEmbed(item) {
    const link = safeURL(item.external_url || '');
    el.embedFrame.src = platformEmbedURL(link, true);
    el.embedOpen.href = link;
    el.embed.hidden = false;
    root.classList.add('is-embedded');
  }

  function show(i, autoplay) {
    index = (i + items.length) % items.length;
    const item = items[index];
    cancelAnimationFrame(fadeFrame);
    const previous = active();
    if (previous) previous.stop();
    closeEmbed();
    setPlaying(false);
    setStatus('');
    previewNote = false;
    wantFade = Boolean(autoplay);
    kind = sourceKind(item);
    root.classList.toggle('is-embed-track', kind === 'embed');
    root.classList.toggle('is-fixed-volume', kind === 'spotify');
    el.title.textContent = item.title || say('Untitled', 'بدون عنوان');
    showArtwork(item);
    el.current.textContent = '0:00';
    el.duration.textContent = '0:00';
    el.seek.value = '0';
    fill(el.seek, 0);
    labels();
    markQueue();
    updateMediaSession(item);
    if (options.onChange) options.onChange(item);
    if (kind === 'embed') { pendingAutoplay = false; if (autoplay) openEmbed(item); return; }
    const engine = engineFor(kind);
    fadeLevel = 1;
    sent = '';
    output();
    engine.load(item, autoplay);
    pendingAutoplay = Boolean(autoplay);
    if (autoplay) engine.play().then(ok => { if (!ok) pendingAutoplay = true; });
  }

  function updateMediaSession(item) {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    const art = el.art.getAttribute('src');
    navigator.mediaSession.metadata = new MediaMetadata({
      title: item.title || 'LuKa',
      artist: 'LuKa',
      artwork: art ? [{ src: art }] : []
    });
  }

  function toggle() {
    if (kind === 'embed') { openEmbed(items[index]); return; }
    const engine = active();
    if (!engine) return;
    if (root.classList.contains('is-playing') || engine.playing()) {
      // The button answers at once; the engine catches up a moment later.
      setPlaying(false);
      engine.pause();
      return;
    }
    cancelAnimationFrame(fadeFrame);
    fadeFrame = 0;
    fadeLevel = 1;
    wantFade = false;
    output();
    setPlaying(true);
    engine.play().then(ok => { if (ok === false) setPlaying(false); });
  }

  el.toggle.addEventListener('click', toggle);
  el.prev.addEventListener('click', () => show(index - 1, true));
  el.next.addEventListener('click', () => show(index + 1, true));

  el.mute.addEventListener('click', () => {
    if (muted || userVolume === 0) { muted = false; if (userVolume === 0) userVolume = .5; }
    else muted = true;
    keep('luka_muted', muted ? '1' : '0');
    keep('luka_volume', String(userVolume));
    output();
    renderVolume();
  });
  el.volume?.addEventListener('input', () => {
    cancelAnimationFrame(fadeFrame);
    fadeFrame = 0;
    fadeLevel = 1;
    userVolume = Math.min(1, Math.max(0, Number(el.volume.value) / 100));
    muted = false;
    output();
    fill(el.volume, userVolume);
    el.mute.classList.toggle('is-muted', userVolume === 0);
  });
  el.volume?.addEventListener('change', () => {
    keep('luka_volume', String(userVolume));
    keep('luka_muted', '0');
    renderVolume();
  });

  el.seek.addEventListener('input', () => {
    seeking = true;
    fill(el.seek, Number(el.seek.value) / 1000);
    tick();
  });
  el.seek.addEventListener('change', () => {
    const engine = active();
    const total = engine ? engine.duration() : 0;
    if (engine && total) engine.seek(Number(el.seek.value) / 1000 * total);
    seeking = false;
  });

  if ('mediaSession' in navigator) {
    const handlers = { play: toggle, pause: toggle, previoustrack: () => show(index - 1, true), nexttrack: () => show(index + 1, true) };
    Object.entries(handlers).forEach(([action, fn]) => { try { navigator.mediaSession.setActionHandler(action, fn); } catch {} });
  }

  // A soft light that follows the finger or pointer across the glass.
  root.addEventListener('pointermove', event => {
    const target = event.target.closest('.freq-glass, .freq-btn');
    if (!target) return;
    const box = target.getBoundingClientRect();
    target.style.setProperty('--mx', event.clientX - box.left + 'px');
    target.style.setProperty('--my', event.clientY - box.top + 'px');
  });

  document.addEventListener('luka:language', labels);
  renderVolume();

  // The first tap anywhere on the page starts the track, as long as the browser blocked autoplay.
  const unlockEvents = ['pointerdown', 'touchend', 'click', 'keydown'];
  const unlock = event => {
    if (!pendingAutoplay) { unlockEvents.forEach(type => document.removeEventListener(type, unlock, true)); return; }
    if (event.target?.closest?.('#frequencyDeck')) return;
    const engine = active();
    if (engine) engine.play();
  };
  unlockEvents.forEach(type => document.addEventListener(type, unlock, true));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && pendingAutoplay) { const engine = active(); if (engine) engine.play(); }
  });

  const trackLink = item => new URL(item.id != null ? '/track/' + encodeURIComponent(String(item.id)) : '/', location.origin).toString();
  if (el.share) {
    setupShare({
      button: el.share,
      family: getComputedStyle(root).fontFamily,
      say,
      current: () => {
        const item = items[index];
        return {
          title: item.title || say('Untitled', 'بدون عنوان'),
          artist: say('LuKa', 'لوكا'),
          site: location.host,
          coverURL: el.art.hidden ? '' : (el.art.getAttribute('src') || ''),
          ratio: Number(el.cover.style.getPropertyValue('--ratio')) || 1,
          link: trackLink(item)
        };
      }
    });
  }

  const single = items.length < 2;
  el.prev.disabled = single;
  el.next.disabled = single;
  if (options.hideQueue) el.queue.hidden = true;
  if (el.more) { el.more.hidden = false; labels(); }

  renderQueue();
  const wanted = new URLSearchParams(location.search).get('track');
  const startId = options.startId != null ? String(options.startId) : wanted;
  const first = startId ? Math.max(0, items.findIndex(item => String(item.id) === startId)) : 0;
  // Studio previews stay silent until the owner presses play.
  show(first, options.autoplay ?? !PREVIEW_MODE);

  return {
    playId(id) {
      const i = items.findIndex(item => String(item.id) === String(id));
      if (i < 0) return;
      if (i === index && kind) { if (!root.classList.contains('is-playing')) toggle(); return; }
      show(i, true);
    },
    toggle,
    playing: () => root.classList.contains('is-playing'),
    current: () => items[index]
  };
}
