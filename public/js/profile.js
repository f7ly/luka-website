/** The artist profile card and its small playlist. */
import { escapeHtml, safeURL } from './utils.js';

// Configurable artist profile experience inspired by open-source profile builders.
export function renderArtistProfile(settings) {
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
  const tagline = config.tagline || '';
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
        '<div class="lpe-heading-main">' +
        '<h2 class="section-title"><span data-en="Who\'s" data-ar="مين">Who\'s</span> <span class="italic" data-en="LuKa?" data-ar="لوكا؟">LuKa?</span></h2></div>' +
      '</div>' +
      '<div class="lpe-atmosphere" aria-hidden="true"></div>' +
      '<div class="lpe-card" data-lpe-tilt>' +
      '<div class="lpe-cover"></div>' +
      '<div class="lpe-profile-main">' +
        '<div class="lpe-avatar">' + (avatar ? '<img src="' + avatar + '" alt="' + safeText(name) + '">' : '<span>L</span>') + '</div>' +
        '<div class="lpe-identity">' + (tagline ? '<span class="lpe-kicker">' + safeText(tagline) + '</span>' : '') + '<h2>' + safeText(name) + '</h2><small>' + safeText(username) + '</small></div>' +
        '<p class="lpe-bio">' + safeText(bio) + '</p>' +
        (badges.length ? '<div class="lpe-badges">' + badges.map(x=>'<span>' + safeText(x) + '</span>').join('') + '</div>' : '') +
        (links.length ? '<div class="lpe-links">' + links.map(x=>'<a href="' + safeURL(String(x.url)) + '" target="_blank" rel="noopener noreferrer">' + safeText(x.label || 'Open') + '<i>↗</i></a>').join('') + '</div>' : '') +
        (playlist.length ? '<div class="lpe-audio" id="lpeAudioPlayer"><div class="lpe-audio-meta"><b id="lpeSongTitle">' + safeText(playlist[0].title) + '</b><span>' + safeText(config.audioArtist || name) + '</span></div><audio id="lpeAudio" preload="metadata"></audio><div class="lpe-audio-controls"><div class="lpe-audio-transport"><button type="button" data-lpe-prev aria-label="Previous track">|◀</button><button type="button" data-lpe-play aria-label="Play or pause">▶</button><button type="button" data-lpe-next aria-label="Next track">▶|</button></div><div class="lpe-audio-progress"><span data-lpe-current>0:00</span><input data-lpe-seek type="range" min="0" max="1000" value="0" aria-label="Track progress"><span data-lpe-total>0:00</span></div><input data-lpe-volume type="range" min="0" max="1" step="0.01" value="0.8" aria-label="Volume"></div></div>' : '') +
      '</div>' +
      '</div>' +
    '</div>';
  // The profile is drawn after the language is set, so label it now.
  const lang = document.documentElement.lang === 'ar' ? 'ar' : 'en';
  root.querySelectorAll('[data-en][data-ar]').forEach(el => { el.textContent = el.getAttribute('data-' + lang); });
  const card = root.querySelector('[data-lpe-tilt]');
  if (card && !card.dataset.tiltReady && window.matchMedia('(pointer:fine)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    card.dataset.tiltReady = '1';
    // Adapted from 6sfy/guns.lol/src/js/main.js (MIT): requestAnimationFrame 3D card tilt.
    const intensity = 5;
    const perspective = 1100;
    let rect = card.getBoundingClientRect();
    let ticking = false;
    let curX = 0, curY = 0;
    card.style.willChange = 'transform';
    function updateTilt() {
      const rotY = (curX / (rect.width / 2)) * intensity;
      const rotX = -(curY / (rect.height / 2)) * intensity;
      card.style.transform = 'perspective(' + perspective + 'px) rotateX(' + rotX + 'deg) rotateY(' + rotY + 'deg)';
      ticking = false;
    }
    card.addEventListener('pointermove', function(event) {
      rect = card.getBoundingClientRect();
      curX = event.clientX - rect.left - rect.width / 2;
      curY = event.clientY - rect.top - rect.height / 2;
      if (!ticking) { window.requestAnimationFrame(updateTilt); ticking = true; }
    });
    window.addEventListener('resize', function() { rect = card.getBoundingClientRect(); }, {passive:true});
    card.addEventListener('pointerleave', function() {
      card.style.transform = 'perspective(' + perspective + 'px) rotateX(0deg) rotateY(0deg)';
    });
  }
  initializeProfileAudio(root, playlist);
}


// Playlist transport adapted from 6sfy/guns.lol/src/js/main.js (MIT).
export function initializeProfileAudio(root, playlist) {
  const audio = root.querySelector('#lpeAudio');
  if (!audio || !playlist.length) return;
  const player = root.querySelector('#lpeAudioPlayer');
  const title = root.querySelector('#lpeSongTitle');
  const play = root.querySelector('[data-lpe-play]');
  const prev = root.querySelector('[data-lpe-prev]');
  const next = root.querySelector('[data-lpe-next]');
  const seek = root.querySelector('[data-lpe-seek]');
  const volume = root.querySelector('[data-lpe-volume]');
  const current = root.querySelector('[data-lpe-current]');
  const total = root.querySelector('[data-lpe-total]');
  let currentTrack = 0;
  const formatTime = value => {
    if (!Number.isFinite(value)) return '0:00';
    const minutes = Math.floor(value / 60);
    const seconds = Math.floor(value % 60).toString().padStart(2,'0');
    return minutes + ':' + seconds;
  };
  function loadTrack(index, shouldPlay) {
    if (index < 0 || index >= playlist.length) return;
    currentTrack = index;
    audio.src = playlist[index].src;
    audio.load();
    if (title) title.textContent = playlist[index].title;
    if (shouldPlay) audio.play().catch(() => {});
  }
  function updatePlayButton() {
    if (play) play.textContent = audio.paused ? '▶' : 'Ⅱ';
  }
  audio.addEventListener('loadedmetadata', () => {
    if (player) player.style.display = 'flex';
    if (total) total.textContent = formatTime(audio.duration);
  });
  audio.addEventListener('play', updatePlayButton);
  audio.addEventListener('pause', updatePlayButton);
  audio.addEventListener('timeupdate', () => {
    if (!audio.duration) return;
    const percent = (audio.currentTime / audio.duration) * 100;
    if (seek) seek.value = String(Math.round(percent * 10));
    if (current) current.textContent = formatTime(audio.currentTime);
  });
  audio.addEventListener('ended', () => {
    if (playlist.length > 1) loadTrack((currentTrack + 1) % playlist.length, true);
    else updatePlayButton();
  });
  if (play) play.addEventListener('click', () => {
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  });
  if (prev) prev.addEventListener('click', () => {
    if (playlist.length > 1) loadTrack((currentTrack - 1 + playlist.length) % playlist.length, true);
    else audio.currentTime = 0;
  });
  if (next) next.addEventListener('click', () => {
    if (playlist.length > 1) loadTrack((currentTrack + 1) % playlist.length, true);
    else audio.currentTime = Math.max(0, audio.duration - 5);
  });
  if (seek) seek.addEventListener('input', () => {
    if (audio.duration) audio.currentTime = (Number(seek.value) / 1000) * audio.duration;
  });
  if (volume) volume.addEventListener('input', () => { audio.volume = Number(volume.value); });
  audio.volume = volume ? Number(volume.value) : 0.8;
  loadTrack(0, false);
}
