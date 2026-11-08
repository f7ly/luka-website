/* Independent artist-profile section. Receives only the shared safe helpers it needs. */
export function createArtistProfile({ safeURL, escapeHtml, logError }) {
  function renderArtistProfile(settings) {
    let config = {};
    try { config = JSON.parse(String(settings.profile_config || '{}')); } catch {}
    if (config.enabled === false) {
      document.getElementById('lukaProfileExperience')?.remove();
      return;
    }
    const musicSection = document.querySelector('#music');
    if (!musicSection) return;
    let root = document.getElementById('lukaProfileExperience');
    if (!root) {
      root = document.createElement('section');
      root.id = 'lukaProfileExperience';
      root.className = 'lpe-section';
      root.setAttribute('aria-label', 'LuKa artist profile');
    }
    // The artist profile is the second content section, after The Sound.
    if (musicSection.nextElementSibling !== root) musicSection.insertAdjacentElement('afterend', root);
    const safeText = value => escapeHtml(String(value || ''));
    const name = config.displayName || settings.artist_name || 'LuKa';
    const username = config.username || '@notlwka';
    const tagline = config.tagline || 'OFFICIAL ARTIST';
    const bio = config.bio || settings.artist_bio || 'Music is life.';
    const avatar = safeURL(config.avatarUrl || '');
    const background = safeURL(config.backgroundUrl || '');
    const effect = ['aurora','stars','snow','rain','plasma','fireflies','none'].includes(config.effect) ? config.effect : 'aurora';
    const badges = Array.isArray(config.badges) ? config.badges.filter(x=>!/(hero|legend|champion|warrior)/i.test(String(x))).slice(0,12) : [];
    const profileAccent = /^#[0-9a-f]{6}$/i.test(config.accent || '') && String(config.accent).toLowerCase() !== '#c6f36a' ? config.accent : '#c5c9d0';
    const fallbackLinks = [
      ['Instagram',settings.instagram],['X',settings.x],['Spotify',settings.spotify],
      ['Apple Music',settings.apple_music],['YouTube',settings.youtube]
    ];
    const links = (Array.isArray(config.links) && config.links.length ? config.links : fallbackLinks.map(x=>({label:x[0],url:x[1]})))
      .filter(x=>x && safeURL(String(x.url||''))).slice(0,12);
    const playlist = (Array.isArray(config.playlist) ? config.playlist : [])
      .map(track=>({title:String(track.title||'LuKa track').slice(0,120),src:safeURL(String(track.src||''))}))
      .filter(track=>track.src).slice(0,20);
    if (!playlist.length && config.audioUrl && safeURL(config.audioUrl)) {
      playlist.push({title:String(config.audioTitle||'LuKa audio').slice(0,120),src:safeURL(config.audioUrl)});
    }
    root.className = 'lpe-section lpe-effect-' + effect + ' lpe-layout-' + (['glass','minimal','stacked','compact'].includes(config.layout)?config.layout:'glass');
    root.style.setProperty('--lpe-accent', profileAccent);
    root.style.setProperty('--lpe-cover', background ? 'url("' + background.replace(/"/g,'%22') + '")' : 'none');
    root.innerHTML =
      '<div class="container lpe-container">' +
        '<div class="section-header lpe-section-header">' +
          '<div class="lpe-heading-main"><span class="section-num" data-en="02 / The Artist" data-ar="02 / الفنان">02 / The Artist</span>' +
          '<h2 class="section-title"><span data-en="The" data-ar="عالم">The</span> <span class="italic" data-en="Artist." data-ar="الفنان.">Artist.</span></h2></div>' +
          '<div class="lpe-heading-aside"><span class="lpe-header-index">LK / 02</span><span class="lpe-header-note">OFFICIAL ARTIST PROFILE</span></div>' +
        '</div>' +
        '<div class="lpe-atmosphere" aria-hidden="true"></div>' +
        '<div class="lpe-card" data-lpe-tilt>' +
        '<div class="lpe-cover"></div>' +
        '<div class="lpe-profile-main">' +
          '<div class="lpe-avatar">' + (avatar ? '<img src="' + avatar + '" alt="' + safeText(name) + '">' : '<span>L</span>') + '</div>' +
          '<div class="lpe-identity"><span class="lpe-kicker">' + safeText(tagline) + '</span><h2>' + safeText(name) + '</h2><small>' + safeText(username) + '</small></div>' +
          '<p class="lpe-bio">' + safeText(bio) + '</p>' +
          (badges.length ? '<div class="lpe-badges">' + badges.map(x=>'<span>' + safeText(x) + '</span>').join('') + '</div>' : '') +
          (links.length ? '<div class="lpe-links">' + links.map(x=>'<a href="' + safeURL(String(x.url)) + '" target="_blank" rel="noopener noreferrer">' + safeText(x.label || 'Open') + '<i>↗</i></a>').join('') + '</div>' : '') +
          (playlist.length ? '<div class="lpe-audio" id="lpeAudioPlayer"><div class="lpe-audio-meta"><small>NOW PLAYING</small><b id="lpeSongTitle">' + safeText(playlist[0].title) + '</b><span>' + safeText(config.audioArtist || name) + '</span></div><audio id="lpeAudio" preload="metadata"></audio><div class="lpe-audio-controls"><div class="lpe-audio-transport"><button type="button" data-lpe-prev aria-label="Previous track">|◀</button><button type="button" data-lpe-play aria-label="Play or pause">▶</button><button type="button" data-lpe-next aria-label="Next track">▶|</button></div><div class="lpe-audio-progress"><span data-lpe-current>0:00</span><input data-lpe-seek type="range" min="0" max="1000" value="0" aria-label="Track progress"><span data-lpe-total>0:00</span></div><input data-lpe-volume type="range" min="0" max="1" step="0.01" value="0.8" aria-label="Volume"></div></div>' : '') +
        '</div>' +
        '<div class="lpe-card-foot"><span>LuKa / ARTIST PROFILE</span><span>EST. IN SOUND</span></div>' +
        '</div>' +
      '</div>';
    const card = root.querySelector('[data-lpe-tilt]');
    if (card && !card.dataset.tiltReady && window.matchMedia('(pointer:fine)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      card.dataset.tiltReady = '1';
      // LuKa pointer-orientation effect: bounded CSS variables, no external implementation.
      const tiltLimit = 4.5;
      const applyPointerPose = event => {
        const bounds = card.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        const horizontal = (event.clientX - bounds.left) / bounds.width - 0.5;
        const vertical = (event.clientY - bounds.top) / bounds.height - 0.5;
        card.style.setProperty('--lpe-tilt-x', (-vertical * tiltLimit).toFixed(2) + 'deg');
        card.style.setProperty('--lpe-tilt-y', (horizontal * tiltLimit).toFixed(2) + 'deg');
      };
      card.addEventListener('pointermove', applyPointerPose, { passive: true });
      card.addEventListener('pointerleave', () => {
        card.style.setProperty('--lpe-tilt-x', '0deg');
        card.style.setProperty('--lpe-tilt-y', '0deg');
      }, { passive: true });
    }
    initializeProfileAudio(root, playlist);
  }


  function initializeProfileAudio(root, playlist) {
    const audio = root.querySelector('#lpeAudio');
    if (!audio || !playlist.length) return;
    const player = root.querySelector('#lpeAudioPlayer');
    const title = root.querySelector('#lpeSongTitle');
    const play = root.querySelector('[data-lpe-play]');
    const previous = root.querySelector('[data-lpe-prev]');
    const next = root.querySelector('[data-lpe-next]');
    const seek = root.querySelector('[data-lpe-seek]');
    const volume = root.querySelector('[data-lpe-volume]');
    const current = root.querySelector('[data-lpe-current]');
    const total = root.querySelector('[data-lpe-total]');
    let activeIndex = 0;
    let isSeeking = false;
    const formatTrackTime = seconds => {
      if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
      return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
    };
    const syncButton = () => {
      if (!play) return;
      const playing = !audio.paused && !audio.ended;
      play.textContent = playing ? 'Ⅱ' : '▶';
      play.setAttribute('aria-label', playing ? 'Pause track' : 'Play track');
      play.setAttribute('aria-pressed', String(playing));
    };
    const chooseTrack = index => {
      if (!Number.isInteger(index) || index < 0 || index >= playlist.length) return;
      activeIndex = index;
      audio.pause();
      audio.src = playlist[index].src;
      audio.load();
      if (title) title.textContent = playlist[index].title;
      if (seek) seek.value = '0';
      if (current) current.textContent = '0:00';
      if (total) total.textContent = '0:00';
      syncButton();
    };
    const startPlayback = async () => {
      try { await audio.play(); }
      catch (error) { if (error?.name !== 'AbortError') logError('Profile audio could not start:', error); }
    };
    const moveTrack = direction => {
      if (playlist.length < 2) {
        if (direction < 0) audio.currentTime = 0;
        else if (Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, audio.duration - 3);
        return;
      }
      chooseTrack((activeIndex + direction + playlist.length) % playlist.length);
      startPlayback();
    };
    audio.addEventListener('loadedmetadata', () => {
      if (player) player.style.display = 'flex';
      if (total) total.textContent = formatTrackTime(audio.duration);
    });
    audio.addEventListener('timeupdate', () => {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
      if (current) current.textContent = formatTrackTime(audio.currentTime);
      if (seek && !isSeeking) seek.value = String(Math.round(audio.currentTime / audio.duration * 1000));
    });
    audio.addEventListener('play', syncButton);
    audio.addEventListener('pause', syncButton);
    audio.addEventListener('ended', () => moveTrack(1));
    audio.addEventListener('error', () => {
      if (total) total.textContent = 'Unavailable';
      syncButton();
    });
    play?.addEventListener('click', () => audio.paused ? startPlayback() : audio.pause());
    previous?.addEventListener('click', () => moveTrack(-1));
    next?.addEventListener('click', () => moveTrack(1));
    seek?.addEventListener('input', () => { isSeeking = true; });
    seek?.addEventListener('change', () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = Math.min(1, Math.max(0, Number(seek.value) / 1000)) * audio.duration;
      isSeeking = false;
    });
    volume?.addEventListener('input', () => { audio.volume = Math.min(1, Math.max(0, Number(volume.value))); });
    audio.preload = 'metadata';
    audio.volume = volume ? Math.min(1, Math.max(0, Number(volume.value))) : 0.8;
    chooseTrack(0);
  }

  return renderArtistProfile;
}
