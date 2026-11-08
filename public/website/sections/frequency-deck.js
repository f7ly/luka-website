/**
 * LuKa native frequency player.
 * Only uploaded/direct audio files are streamed in the site player.
 * Platform URLs are links, never third-party player embeds.
 */
export function initializeFrequencyDeck(audioItems, dependencies) {
  const { $, safeURL } = dependencies;
  const playerRoot = $('#frequencyDeck');
  const audio = $('#frequencyDeckAudio');
  const artwork = $('#frequencyPlayerArtwork');
  const title = $('#frequencyPlayerTitle');
  const playerStatus = $('#frequencyPlayerStatus');
  const current = $('#frequencyPlayerCurrent');
  const duration = $('#frequencyPlayerDuration');
  const seek = $('#frequencyPlayerSeek');
  const toggle = $('#frequencyPlayerToggle');
  const prev = $('#frequencyPlayerPrev');
  const next = $('#frequencyPlayerNext');
  const platformOpen = $('#frequencyPlatformOpen');
  const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5-10-6.5Z" class="fill"/></svg>';
  const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" class="fill"/></svg>';
  const isArabic = () => (document.documentElement.lang || '').toLowerCase().startsWith('ar');
  const message = (ar, en) => isArabic() ? ar : en;
  const directAudioUrl = value => {
    const url = safeURL(value || '');
    if (!url) return '';
    try {
      const parsed = new URL(url);
      if (/(^|\.)spotify\.com$|(^|\.)apple\.com$|(^|\.)soundcloud\.com$|(^|\.)youtube\.com$|youtu\.be$/i.test(parsed.hostname)) return '';
      return /\.(mp3|m4a|m4b|aac|wav|wave|ogg|oga|opus|flac|aif|aiff|caf|mp2|mpga|wma|amr|3gp|mka|au|mid|midi|ape|mpc|wv|dsf|dff|tta|tak|ra|ram|ac3|eac3|dts|m4r|voc|snd|spx)(?:$)/i.test(parsed.pathname) ? url : '';
    } catch { return ''; }
  };
  const clock = value => {
    const seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  };
  if (!playerRoot || !audio || !Array.isArray(audioItems) || !audioItems.length) {
    if (playerRoot) {
      playerRoot.hidden = true;
      playerRoot.closest('#featuredFrequencySlot')?.classList.add('is-empty');
    }
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    return;
  }

  playerRoot.hidden = false;
  let activeIndex = 0;
  let seeking = false;
  let pendingAutoplay = false;
  let fadeFrame = 0;
  let gestureHandler = null;
  const fadeDuration = 2400;
  const targetVolume = 0.8;

  const stopFade = () => {
    if (fadeFrame) cancelAnimationFrame(fadeFrame);
    fadeFrame = 0;
  };
  const setPlayState = playing => {
    if (!toggle) return;
    toggle.innerHTML = playing ? PAUSE : PLAY;
    toggle.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  };
  const fadeIn = () => {
    stopFade();
    const startedAt = performance.now();
    audio.volume = 0;
    const step = now => {
      const progress = Math.min(1, (now - startedAt) / fadeDuration);
      const eased = progress * progress * (3 - 2 * progress);
      audio.volume = Math.min(1, targetVolume * eased);
      if (progress < 1 && !audio.paused) fadeFrame = requestAnimationFrame(step);
      else fadeFrame = 0;
    };
    fadeFrame = requestAnimationFrame(step);
  };
  const currentItem = () => audioItems[activeIndex];
  const activeAudioUrl = () => directAudioUrl(currentItem()?.media_url);
  const platformUrl = item => {
    const media = directAudioUrl(item?.media_url);
    return safeURL(item?.external_url || (!media ? item?.media_url : '') || '');
  };
  const updatePlatformLink = item => {
    const href = platformUrl(item);
    if (platformOpen) {
      platformOpen.hidden = !href;
      if (href) {
        platformOpen.href = href;
        const host = (() => { try { return new URL(href).hostname.toLowerCase(); } catch { return ''; } })();
        const label = host.includes('spotify') ? 'SPOTIFY' : host.includes('apple') ? 'APPLE MUSIC' : host.includes('soundcloud') ? 'SOUNDCLOUD' : 'STREAMING PLATFORM';
        platformOpen.textContent = message('استمع عبر ' + label + ' ↗', 'LISTEN ON ' + label + ' ↗');
      } else {
        platformOpen.removeAttribute('href');
      }
    }
    return href;
  };
  const removeGestureRetry = () => {
    if (!gestureHandler) return;
    document.removeEventListener('pointerdown', gestureHandler, true);
    document.removeEventListener('keydown', gestureHandler, true);
    gestureHandler = null;
  };
  const showBlockedAutoplay = () => {
    if (playerStatus) playerStatus.textContent = message('المتصفح منع التشغيل التلقائي. المس أي مكان في الصفحة لتشغيل الصوت.', 'Autoplay was blocked by your browser. Tap anywhere on the page to start the music.');
  };
  const attemptStart = () => {
    const src = activeAudioUrl();
    if (!src) {
      pendingAutoplay = false;
      return Promise.resolve(false);
    }
    if (!audio.paused && audio.src) {
      pendingAutoplay = false;
      return Promise.resolve(true);
    }
    try {
      const playback = audio.play();
      if (playback && typeof playback.then === 'function') {
        return playback.then(() => {
          pendingAutoplay = false;
          if (playerStatus) playerStatus.textContent = '';
          return true;
        }).catch(() => {
          pendingAutoplay = true;
          showBlockedAutoplay();
          return false;
        });
      }
      pendingAutoplay = false;
      return Promise.resolve(true);
    } catch {
      pendingAutoplay = true;
      showBlockedAutoplay();
      return Promise.resolve(false);
    }
  };
  const renderTrack = (index, autoplay) => {
    activeIndex = (index + audioItems.length) % audioItems.length;
    const item = currentItem();
    stopFade();
    audio.pause();
    audio.volume = 0;
    const src = directAudioUrl(item.media_url);
    const hasDirectAudio = !!src;
    const external = updatePlatformLink(item);
    if (hasDirectAudio) {
      audio.removeAttribute('crossorigin');
      if (audio.src !== src) audio.src = src;
      audio.preload = 'auto';
      audio.autoplay = true;
      audio.load();
    } else {
      audio.removeAttribute('src');
      audio.load();
    }
    const coverUrl = safeURL(item.artwork_url || '');
    const coverFrame = artwork?.closest('.frequency-player-art-frame');
    if (artwork) {
      artwork.onload = () => { artwork.hidden = false; coverFrame?.classList.remove('is-empty'); };
      artwork.onerror = () => { artwork.hidden = true; coverFrame?.classList.add('is-empty'); };
      artwork.alt = (item.title || 'LuKa track') + ' artwork';
      artwork.hidden = !coverUrl;
      if (coverUrl) {
        if (artwork.src !== coverUrl) artwork.src = coverUrl;
        coverFrame?.classList.remove('is-empty');
      } else {
        artwork.removeAttribute('src');
        coverFrame?.classList.add('is-empty');
      }
    }
    if (title) title.textContent = item.title || 'Untitled';
    if (current) current.textContent = hasDirectAudio ? '0:00' : '—';
    if (duration) duration.textContent = hasDirectAudio ? '0:00' : (external ? 'STREAMING LINK' : 'AUDIO UNAVAILABLE');
    if (seek) { seek.value = '0'; seek.disabled = !hasDirectAudio; }
    if (toggle) {
      toggle.disabled = !hasDirectAudio && !external;
      setPlayState(false);
      toggle.title = hasDirectAudio ? 'Play' : (external ? 'Open streaming platform' : 'Audio unavailable');
    }
    playerRoot.classList.toggle('is-platform-track', !hasDirectAudio);
    playerRoot.classList.remove('is-embedded');
    pendingAutoplay = Boolean(autoplay && hasDirectAudio);
    if (!hasDirectAudio && playerStatus) {
      playerStatus.textContent = external
        ? message('الرابط يفتح منصة الاستماع. لتشغيل الصوت داخل LuKa أضف ملف الصوت من لوحة التحكم.', 'This is a streaming link. Upload the audio file in the dashboard to play it directly inside LuKa.')
        : message('لا يوجد ملف صوتي لهذا الإصدار.', 'No audio file is attached to this release.');
    } else if (playerStatus) {
      playerStatus.textContent = '';
    }
    if (pendingAutoplay) attemptStart();
  };

  if (!audio.dataset.playerBound) {
    audio.dataset.playerBound = '1';
    toggle?.addEventListener('click', () => {
      const src = activeAudioUrl();
      if (!src) {
        const destination = platformUrl(currentItem());
        if (destination) window.open(destination, '_blank', 'noopener,noreferrer');
        return;
      }
      if (audio.paused) {
        audio.volume = 0;
        attemptStart();
      } else {
        audio.pause();
        stopFade();
      }
    });
    prev?.addEventListener('click', () => renderTrack(activeIndex - 1, true));
    next?.addEventListener('click', () => renderTrack(activeIndex + 1, true));
    audio.addEventListener('loadedmetadata', () => { if (duration) duration.textContent = clock(audio.duration); });
    audio.addEventListener('timeupdate', () => {
      if (current) current.textContent = clock(audio.currentTime);
      if (!seeking && seek && Number.isFinite(audio.duration) && audio.duration > 0) seek.value = String(Math.round(audio.currentTime / audio.duration * 1000));
    });
    seek?.addEventListener('input', () => { seeking = true; });
    seek?.addEventListener('change', () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = Number(seek.value) / 1000 * audio.duration;
      seeking = false;
    });
    audio.addEventListener('canplay', () => {
      if (pendingAutoplay && audio.paused) attemptStart();
    });
    audio.addEventListener('playing', () => {
      pendingAutoplay = false;
      if (playerStatus) playerStatus.textContent = '';
      setPlayState(true);
      removeGestureRetry();
      fadeIn();
    });
    audio.addEventListener('error', () => {
      pendingAutoplay = false;
      stopFade();
      setPlayState(false);
      if (playerStatus) playerStatus.textContent = message('تعذر تشغيل الملف الصوتي. تحقق من الملف المرفوع.', 'The audio file could not be played. Check the uploaded file.');
    });
    audio.addEventListener('pause', () => setPlayState(false));
    audio.addEventListener('ended', () => renderTrack(activeIndex + 1, true));
  }

  renderTrack(0, true);
  // If the visitor interacted while the CMS request was still loading, reuse
  // the browser's still-active transient user activation when available.
  if (navigator.userActivation?.isActive) attemptStart();
  // Listen globally after the data arrives; the first real gesture is the only
  // reliable way to unlock audible playback on browsers that block autoplay.
  gestureHandler = event => {
    if (event.target?.closest?.('#frequencyPlayerToggle, #frequencyPlayerPrev, #frequencyPlayerNext, #frequencyPlayerSeek, #frequencyPlatformOpen')) return;
    if (!pendingAutoplay || !activeAudioUrl()) return;
    attemptStart();
  };
  document.addEventListener('pointerdown', gestureHandler, true);
  document.addEventListener('keydown', gestureHandler, true);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && pendingAutoplay && audio.paused && audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) attemptStart();
  });
  window.addEventListener('pageshow', () => {
    if (pendingAutoplay && audio.paused) attemptStart();
  });
}
