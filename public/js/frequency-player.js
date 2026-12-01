import { PREVIEW_MODE } from './config.js';
import { $, safeURL } from './utils.js';

/** The homepage player: plays the published Studio tracks with volume and mute. */
export function setupFrequencyPlayer(audioItems) {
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
  const platformEmbed = $('#frequencyPlatformEmbed');
  const platformFrame = $('#frequencyPlatformFrame');
  const platformOpen = $('#frequencyPlatformOpen');
  const muteButton = $('#frequencyPlayerMute');
  const volumeInput = $('#frequencyPlayerVolume');
  let activePlatformEmbed = '';
  const PLAYER_ICONS = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5-10-6.5Z" class="fill"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" class="fill"/></svg>'
  };
  const platformEmbedURL = (value, autoplay = false) => {
    try {
      const url = new URL(value);
      if (url.hostname === 'music.apple.com' || url.hostname === 'www.music.apple.com') {
        url.hostname = 'embed.music.apple.com';
        if (autoplay) url.searchParams.set('autoPlay','true');
        return url.href;
      }
      if (url.hostname === 'open.spotify.com') {
        const parts = url.pathname.split('/').filter(Boolean);
        if (parts.length >= 2 && ['track','album','playlist','episode','show'].includes(parts[0]))
          return 'https://open.spotify.com/embed/' + parts[0] + '/' + parts[1] + '?utm_source=generator' + (autoplay ? '&autoplay=1' : '');
      }
      if (['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be'].includes(url.hostname)) {
        let videoId='';
        if(url.hostname==='youtu.be')videoId=url.pathname.split('/').filter(Boolean)[0]||'';
        else if(url.pathname==='/watch')videoId=url.searchParams.get('v')||'';
        else {const match=url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/);if(match)videoId=match[1];}
        if(videoId)return 'https://www.youtube-nocookie.com/embed/'+encodeURIComponent(videoId)+'?autoplay='+(autoplay?'1':'0')+'&rel=0&modestbranding=1';
      }
      if (url.hostname.includes('soundcloud.com'))
        return 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(url.href) + '&auto_play=' + (autoplay ? 'true' : 'false') + '&visual=true';
    } catch {}
    return '';
  };
  const closePlatformEmbed = () => {
    activePlatformEmbed = '';
    if (platformFrame) platformFrame.src = 'about:blank';
    if (platformEmbed) platformEmbed.hidden = true;
    playerRoot?.classList.remove('is-embedded');
    if (toggle) { toggle.innerHTML = PLAYER_ICONS.play; toggle.setAttribute('aria-label','Play on streaming platform'); }
  };
  if (playerRoot && audio && audioItems.length) {
    playerRoot.hidden = false;
    let activeIndex = 0;
    let seeking = false;
    let pendingAutoplay = false;
    let fadeFrame = 0;
    const fadeDuration = 2400;
    // Visitor's volume and mute choice, kept for their next visit.
    const readStored = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
    const store = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
    let userVolume = Math.min(1, Math.max(0, Number(readStored('luka_volume', '0.8')) || 0));
    let muted = readStored('luka_muted', '0') === '1';
    let fadeLevel = 0;
    // iPhone keeps audio.volume fixed (the phone's buttons set it), so there
    // the slider is hidden and only mute is offered. Native audio keeps
    // playing with the screen locked, which Web Audio would not.
    const volumeWorks = (() => { try { const probe = new Audio(); probe.volume = 0.5; return probe.volume === 0.5; } catch { return false; } })();
    if (volumeInput) volumeInput.hidden = !volumeWorks;
    const output = () => {
      audio.muted = muted;
      try { audio.volume = userVolume * fadeLevel; } catch {}
    };
    const renderVolume = () => {
      const silent = muted || userVolume === 0;
      muteButton?.classList.toggle('is-muted', silent);
      muteButton?.setAttribute('aria-label', silent ? 'Unmute' : 'Mute');
      if (muteButton) muteButton.title = silent ? 'Unmute' : 'Mute';
      if (volumeInput) volumeInput.value = String(Math.round((muted ? 0 : userVolume) * 100));
    };
    renderVolume();
    const stopFade = () => {
      if (fadeFrame) cancelAnimationFrame(fadeFrame);
      fadeFrame = 0;
    };
    const fadeIn = () => {
      stopFade();
      const startedAt = performance.now();
      fadeLevel = 0;
      output();
      const step = now => {
        const progress = Math.min(1, (now - startedAt) / fadeDuration);
        // Smooth ease-in so the track rises gently instead of appearing suddenly.
        fadeLevel = progress * progress * (3 - 2 * progress);
        output();
        if (progress < 1 && !audio.paused) fadeFrame = requestAnimationFrame(step);
        else fadeFrame = 0;
      };
      fadeFrame = requestAnimationFrame(step);
    };
    // Request audible autoplay as soon as the published track is loaded.
    // Browsers may still block unmuted autoplay according to their own policy.
    audio.preload = 'auto';
    audio.autoplay = true;
    fadeLevel = 0;
    output();
    audio.loop = false;
    audio.playsInline = true;
    audio.setAttribute('autoplay','');
    audio.setAttribute('playsinline','');
    const attemptStart = () => {
      const item = audioItems[activeIndex];
      if (!item) return false;
      if (!safeURL(item.media_url)) {
        const destination = safeURL(item.external_url || '');
        const embedUrl = destination ? platformEmbedURL(destination, true) : '';
        if (!embedUrl || !platformFrame || !platformEmbed) return false;
        if (activePlatformEmbed !== embedUrl) {
          activePlatformEmbed = embedUrl;
          platformFrame.src = embedUrl;
        }
        platformEmbed.hidden = false;
        if (platformOpen) platformOpen.href = destination;
        playerRoot?.classList.add('is-embedded','is-platform-track');
        if (toggle) {
          toggle.innerHTML = PLAYER_ICONS.play;
          toggle.setAttribute('aria-label','Play');
          toggle.removeAttribute('title');
        }
        if (playerStatus) playerStatus.textContent = '';
        return true;
      }
      if (!audio.paused) {
        pendingAutoplay = false;
        return true;
      }
      try {
        const playback = audio.play();
        if (playback && typeof playback.then === 'function') {
          return playback.then(() => { pendingAutoplay = false; return true; })
            .catch(() => { pendingAutoplay = true; return false; });
        }
        pendingAutoplay = false;
        return true;
      } catch {
        pendingAutoplay = true;
        return Promise.resolve(false);
      }
    };
    const clock = value => {
      const seconds = Number(value);
      if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
      return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2,'0');
    };
    const renderTrack = (index, autoplay) => {
      activeIndex = (index + audioItems.length) % audioItems.length;
      const item = audioItems[activeIndex];
      closePlatformEmbed();
      stopFade();
      audio.pause();
      fadeLevel = 0;
      output();
      const directUrl=safeURL(item.media_url);
      const hasDirectAudio=!!directUrl;
      if(hasDirectAudio){
        audio.removeAttribute('crossorigin');
        audio.src=directUrl;
        audio.autoplay=true;
        audio.preload='auto';
        audio.load();
      } else { audio.pause(); audio.removeAttribute('src'); audio.load(); }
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
      if (playerStatus) playerStatus.textContent = '';
      const provider = /apple\.com/i.test(item.external_url||'') ? 'Apple Music' : /spotify/i.test(item.external_url||'') ? 'Spotify' : /soundcloud/i.test(item.external_url||'') ? 'SoundCloud' : '';
      if (current) current.textContent = hasDirectAudio?'0:00':'';
      if (duration) duration.textContent = hasDirectAudio?'0:00':provider;
      if (seek) {seek.value='0';seek.disabled=!hasDirectAudio;}
      if (toggle) { toggle.innerHTML = PLAYER_ICONS.play; toggle.setAttribute('aria-label',hasDirectAudio?'Play':'Play '+provider+' inside LuKa'); toggle.title=hasDirectAudio?'Play':'Play '+provider+' inside LuKa'; }
      playerRoot?.classList.toggle('is-platform-track',!hasDirectAudio);
      pendingAutoplay = Boolean(autoplay);
      if (pendingAutoplay) attemptStart();
    };
    if (!audio.dataset.playerBound) {
      audio.dataset.playerBound = '1';
      muteButton?.addEventListener('click', () => {
        if (muted || userVolume === 0) { muted = false; if (userVolume === 0) userVolume = 0.5; }
        else muted = true;
        store('luka_muted', muted ? '1' : '0');
        store('luka_volume', String(userVolume));
        output();
        renderVolume();
      });
      volumeInput?.addEventListener('input', () => {
        userVolume = Math.min(1, Math.max(0, Number(volumeInput.value) / 100));
        muted = false;
        if (!fadeFrame) fadeLevel = audio.paused ? fadeLevel : 1;
        store('luka_volume', String(userVolume));
        store('luka_muted', '0');
        output();
        renderVolume();
      });
      toggle?.addEventListener('click', async () => {
        const item=audioItems[activeIndex];
        if(!safeURL(item?.media_url)){
          const destination=safeURL(item?.external_url||'');
          const embedUrl=destination?platformEmbedURL(destination,true):'';
          if(embedUrl&&platformFrame&&platformEmbed){
            if(activePlatformEmbed===embedUrl){
              // The embed is already present from the page-entry autoplay attempt.
              // Reload it with autoplay requested instead of closing it when Play is tapped.
              platformFrame.src='about:blank';
            }
            activePlatformEmbed=embedUrl;
            platformFrame.src=embedUrl;
            platformEmbed.hidden=false;
            if(platformOpen)platformOpen.href=destination;
            playerRoot?.classList.add('is-embedded');
            toggle.innerHTML=PLAYER_ICONS.play;
            toggle.setAttribute('aria-label','Streaming player opened');
            return;
          }
          if(destination)window.location.assign(destination);
          return;
        }
        if (audio.paused) {
          const playback = audio.play();
          playback.catch(() => {});
        } else audio.pause();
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
        fadeIn();
      });
      audio.addEventListener('stalled', () => {});
      audio.addEventListener('error', () => {
        if (playerStatus) playerStatus.textContent = '';
        if (toggle) { toggle.innerHTML = PLAYER_ICONS.play; toggle.setAttribute('aria-label','Play'); }
      });
      audio.addEventListener('play', () => { if (toggle) { toggle.innerHTML = PLAYER_ICONS.pause; toggle.setAttribute('aria-label','Pause'); } if (playerStatus) playerStatus.textContent = ''; });
      audio.addEventListener('pause', () => { if (toggle) { toggle.innerHTML = PLAYER_ICONS.play; toggle.setAttribute('aria-label','Play'); } });
      audio.addEventListener('ended', () => renderTrack(activeIndex + 1, true));
    }
    // Previews inside LuKa Studio stay silent until the owner presses play.
    if (PREVIEW_MODE) renderTrack(0, false);
    else renderTrack(0, true);
    // Like guns.lol, the first interaction with the page also starts the
    // already-loaded background track; the audio play call stays inside
    // the original pointer event rather than waiting for a later callback.
    // On iPhone a tap only counts once the finger lifts (touchend/click),
    // so those events are listened to as well as pointerdown.
    const unlockEvents = ['pointerdown', 'touchend', 'click', 'keydown'];
    const unlockOnFirstGesture = event => {
      if (event.target?.closest?.('#frequencyPlayerToggle, #frequencyPlayerPrev, #frequencyPlayerNext, #frequencyPlayerSeek, #frequencyPlayerMute, #frequencyPlayerVolume')) return;
      if (!pendingAutoplay) return;
      const started = attemptStart();
      Promise.resolve(started).then(playing => {
        if (playing && safeURL(audioItems[activeIndex]?.media_url)) {
          unlockEvents.forEach(type => document.removeEventListener(type, unlockOnFirstGesture, true));
        }
      });
    };
    unlockEvents.forEach(type => document.addEventListener(type, unlockOnFirstGesture, true));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && pendingAutoplay && audio.paused && audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
        attemptStart();
      }
    });
    window.addEventListener('pageshow', () => {
      if (pendingAutoplay && audio.paused) {
        attemptStart();
      }
    });
  } else if (playerRoot) {
    playerRoot.hidden = true;
    playerRoot.closest('#featuredFrequencySlot')?.classList.add('is-empty');
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
  }
}
