/** The artist profile card and its small playlist. */
import { escapeHtml, safeURL } from './utils.js';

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
    root.setAttribute('aria-labelledby', 'lpeHeading');
  }
  // The profile sits right after the music section.
  if (musicSection.nextElementSibling !== root) musicSection.insertAdjacentElement('afterend', root);

  const text = value => escapeHtml(String(value || ''));
  const name = config.displayName || settings.artist_name || 'LuKa';
  const username = config.username || '@notlwka';
  // The old default line is dropped; only a line the artist wrote is shown.
  const tagline = /^official artist$/i.test(String(config.tagline || '').trim()) ? '' : config.tagline || '';
  const bio = config.bio || settings.artist_bio || 'Music is life.';
  // Without an uploaded photo, use the same portrait as the intro screen.
  const portrait = safeURL(config.avatarUrl || '') || '/assets/IMG_4322.png';
  const cover = safeURL(config.backgroundUrl || '');
  const effect = ['stars', 'none'].includes(config.effect) ? config.effect : 'glow';
  const layout = ['minimal', 'stacked', 'compact'].includes(config.layout) ? config.layout : 'glass';
  const badges = Array.isArray(config.badges) ? config.badges.filter(x => !/(hero|legend|champion|warrior)/i.test(String(x))).slice(0, 8) : [];
  const accent = /^#[0-9a-f]{6}$/i.test(config.accent || '') && String(config.accent).toLowerCase() !== '#c6f36a' ? config.accent : '#c5c9d0';
  const fallbackLinks = [
    ['Instagram', settings.instagram], ['X', settings.x], ['Spotify', settings.spotify],
    ['Apple Music', settings.apple_music], ['YouTube', settings.youtube],
  ];
  // The official accounts first, then any extra buttons added in the Studio (no address twice).
  const seen = new Set();
  const links = [...fallbackLinks.map(x => ({ label: x[0], url: x[1] })), ...(Array.isArray(config.links) ? config.links : [])]
    .filter(x => x && safeURL(String(x.url || '')))
    .filter(x => { const key = safeURL(String(x.url)); if (seen.has(key)) return false; seen.add(key); return true; })
    .slice(0, 10);
  const playlist = (Array.isArray(config.playlist) ? config.playlist : [])
    .map(track => ({ title: String(track.title || 'LuKa').slice(0, 120), src: safeURL(String(track.src || '')) }))
    .filter(track => track.src).slice(0, 20);
  if (!playlist.length && config.audioUrl && safeURL(config.audioUrl)) {
    playlist.push({ title: String(config.audioTitle || 'LuKa').slice(0, 120), src: safeURL(config.audioUrl) });
  }

  root.className = 'section lpe-section lpe-effect-' + effect + ' lpe-layout-' + layout;
  root.style.setProperty('--lpe-accent', accent);
  root.style.setProperty('--lpe-cover', cover ? 'url("' + cover.replace(/"/g, '%22') + '")' : 'none');

  const player = playlist.length ? (
    '<div class="lpe-audio" id="lpeAudioPlayer">' +
      '<button type="button" class="lpe-play" data-lpe-play aria-label="Play">' + ICONS.play + '</button>' +
      '<div class="lpe-audio-body">' +
        '<div class="lpe-audio-meta"><b id="lpeSongTitle">' + text(playlist[0].title) + '</b><span>' + text(config.audioArtist || name) + '</span></div>' +
        '<div class="lpe-audio-progress"><span data-lpe-current>0:00</span><input data-lpe-seek type="range" min="0" max="1000" value="0" aria-label="Track progress"><span data-lpe-total>0:00</span></div>' +
      '</div>' +
      (playlist.length > 1 ? '<div class="lpe-audio-skip"><button type="button" data-lpe-prev aria-label="Previous track">' + ICONS.prev + '</button><button type="button" data-lpe-next aria-label="Next track">' + ICONS.next + '</button></div>' : '') +
      '<audio id="lpeAudio" preload="metadata"></audio>' +
    '</div>') : '';

  const host = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
  root.innerHTML =
    '<div class="container">' +
      '<div class="section-header">' +
        '<h2 class="section-title" id="lpeHeading"><span data-en="Who\'s" data-ar="مين">Who\'s</span> <span class="italic" data-en="LuKa?" data-ar="لوكا؟">LuKa?</span></h2>' +
      '</div>' +
      '<div class="lpe-spread">' +
        '<figure class="lpe-photo"><img src="' + escapeHtml(portrait) + '" alt="' + text(name) + '" loading="lazy">' +
          '<figcaption dir="ltr">' + text(username) + '</figcaption></figure>' +
        '<div class="lpe-notes">' +
          '<p class="lpe-name" dir="ltr">' + text(name) + '</p>' +
          (tagline ? '<p class="lpe-kicker">' + text(tagline) + '</p>' : '') +
          '<p class="lpe-bio" dir="auto">' + text(bio) + '</p>' +
          (badges.length ? '<p class="lpe-badges">' + badges.map(text).join(', ') + '</p>' : '') +
          (links.length ? '<ul class="lpe-links">' + links.map(x => {
            const url = safeURL(String(x.url));
            return '<li><a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer"><span>' + text(x.label || 'Link') + '</span><small dir="ltr">' + text(host(url)) + '</small></a></li>';
          }).join('') + '</ul>' : '') +
          player +
        '</div>' +
      '</div>' +
    '</div>';

  // The profile is drawn after the language is set, so label it now.
  const lang = document.documentElement.lang === 'ar' ? 'ar' : 'en';
  root.querySelectorAll('[data-en][data-ar]').forEach(el => { el.textContent = el.getAttribute('data-' + lang); });
  initializeProfileAudio(root, playlist);
}

const ICONS = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM19 6v12l-9-6z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM5 6v12l9-6z"/></svg>',
};

// Playlist transport adapted from 6sfy/guns.lol/src/js/main.js (MIT).
export function initializeProfileAudio(root, playlist) {
  const audio = root.querySelector('#lpeAudio');
  if (!audio || !playlist.length) return;
  const title = root.querySelector('#lpeSongTitle');
  const play = root.querySelector('[data-lpe-play]');
  const prev = root.querySelector('[data-lpe-prev]');
  const next = root.querySelector('[data-lpe-next]');
  const seek = root.querySelector('[data-lpe-seek]');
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
    if (!play) return;
    play.innerHTML = audio.paused ? ICONS.play : ICONS.pause;
    play.setAttribute('aria-label', audio.paused ? 'Play' : 'Pause');
  }
  audio.addEventListener('loadedmetadata', () => {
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
  loadTrack(0, false);
}
