/**
 * ============================================================================
 * LuKa - Official Artist Universe
 * Main JavaScript File - Production Version
 * ----------------------------------------------------------------------------
 * Version     : 5.5.0 (Dynamic CMS Integration)
 * ============================================================================
 */

import { createArtistProfile } from '../sections/artist-profile.js';
import { createNavigationPreferences } from '../sections/navigation-preferences.js';
import { createVisualInteractions } from '../sections/visual-interactions.js';
import { createTicketForm } from '../sections/ticket-form.js';
import { createYouTubeIntegration } from '../sections/youtube-integration.js';
import { createAudioPlayer } from '../sections/audio-player.js';

(() => {
  'use strict';

  // ==========================================================================
  // 01. CORE CONFIGURATION & CONSTANTS
  // ==========================================================================
  
  const CONFIG = {
    animations: {
      preloaderMinTime: 10000,
      preloaderFallback: 15000,
      cursorDotSpeed: 0.5,
      cursorFollowerSpeed: 0.15,
      revealThreshold: 0.15,
      magneticStrength: 0.3,
    },
    api: {
      publicData: '/api/public',
      youtube: '/api/youtube',
      spotify: '/api/spotify',
      appleMusic: '/api/apple-music',
      tickets: '/api/public/tickets',
      timeout: 12000,
    },
    features: {
      customCursor: true,
      magneticButtons: true,
      scrollProgress: true,
      revealAnimations: true,
      youtubeIntegration: true,
      ticketForm: true,
      themeToggle: true,
      langToggle: true,
    },
    debug: true,
  };

  const SELECTORS = {
    preloader: '#preloader',
    cursor: '#cursor',
    cursorFollower: '#cursorFollower',
    menuBtn: '#menuBtn',
    nav: '#nav',
    header: '.header',
    revealElements: '.reveal',
    magneticButtons: '.magnetic, .btn-circle',
    playButtons: '.play-btn',
    ticketForm: '#ticketForm',
    formStatus: '#formStatus',
    submitBtn: '.btn-submit',
    ytVideoWrap: '.yt-video-wrap',
    ytGrid: '.yt-grid',
    ytPlaceholder: '.yt-video-placeholder',
    anchorLinks: 'a[href^="#"]',
    latestVideoTitle: '#latestVideoTitle',
    myTicketsBtn: '#myTicketsBtn',
    themeToggle: '#themeToggle',
    langToggle: '#langToggle',
    playerBar: '#audioPlayerBar',
    playPauseBtn: '#playPauseTrack',
    prevBtn: '#prevTrack',
    nextBtn: '#nextTrack',
    playerProgress: '#playerProgress',
    playerTimeCurrent: '#playerCurrentTime',
    playerTimeDuration: '#playerDuration',
    playerTitle: '#playerTrackTitle',
  };

  // ==========================================================================
  // 02. UTILITY FUNCTIONS
  // ==========================================================================

  const $ = (selector, context = document) => context.querySelector(selector);
  const $$ = (selector, context = document) => Array.from(context.querySelectorAll(selector));

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasFinePointer = window.matchMedia('(pointer: fine)').matches;

  function log(...args) {
    if (CONFIG.debug) console.log('%c[LuKa]', 'color: #4ade80; font-weight: bold;', ...args);
  }

  function logError(...args) {
    if (CONFIG.debug) console.error('%c[LuKa Error]', 'color: #f87171; font-weight: bold;', ...args);
  }

  function createElement(tag, className = '', textContent = '') {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (textContent) el.textContent = textContent;
    return el;
  }

  function safeURL(value) {
    if (!value || typeof value !== 'string') return '';
    try {
      const url = new URL(value, window.location.origin);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  function formatNumber(num) {
    const n = Number(num);
    if (isNaN(n)) return '0';
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
    return n.toString();
  }

  function formatTime(seconds) {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  async function fetchJSON(url, options = {}) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), CONFIG.api.timeout);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: { 'Accept': 'application/json', ...(options.headers || {}) },
      });
      clearTimeout(timeoutId);
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      clearTimeout(timeoutId);
      throw error;
    }
  }

  function debounce(fn, wait) {
    let timeout;
    return function (...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  function throttle(fn, wait) {
    let lastTime = 0;
    return function (...args) {
      const now = Date.now();
      if (now - lastTime >= wait) {
        lastTime = now;
        fn.apply(this, args);
      }
    };
  }

  const { HeaderNavigationMotion, Preferences } = createNavigationPreferences({ $, $, createElement, debounce, prefersReducedMotion, SELECTORS });

  const {
    Preloader, Cursor, ScrollProgress, Navigation, ScrollReveal,
    MagneticButtons, SmoothScroll
  } = createVisualInteractions({
    CONFIG, SELECTORS, $, $, createElement, throttle, debounce,
    prefersReducedMotion, hasFinePointer
  });

  // ==========================================================================
  // 04. PRELOADER MODULE
  // ==========================================================================
  
  // 10. MY TICKETS MODULE
  // ==========================================================================
  
  const MyTickets = {
    STORAGE_KEY: 'luka_my_tickets',
    getSaved() {
      try { return JSON.parse(localStorage.getItem(this.STORAGE_KEY) || '[]'); } 
      catch { return []; }
    },
    save(ticketId) {
      try {
        const tickets = this.getSaved();
        if (!tickets.some(id => String(id) === String(ticketId))) {
          tickets.unshift(String(ticketId));
          localStorage.setItem(this.STORAGE_KEY, JSON.stringify(tickets.slice(0, 10)));
        }
      } catch {}
    },
    initButton() {
      const btn = $(SELECTORS.myTicketsBtn);
      if (!btn) return;
      const saved = this.getSaved();
      if (saved.length === 0) { btn.classList.add('hidden'); return; }
      btn.classList.remove('hidden');
      const newBtn = btn.cloneNode(true);
      btn.parentNode.replaceChild(newBtn, btn);
      newBtn.addEventListener('click', (e) => {
        e.preventDefault();
        window.location.href = '/ticket.html';
      });
    },
    showList(tickets) {
      const existing = document.getElementById('my-tickets-modal');
      if (existing) existing.remove();
      const modal = document.createElement('div');
      modal.id = 'my-tickets-modal';
      modal.style.cssText = `position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,0.92); display: flex; align-items: center; justify-content: center; padding: 20px;`;
      
      const lang = document.documentElement.lang;
      const title = lang === 'en' ? 'My Tickets' : 'تذاكري';
      const ticketText = lang === 'en' ? 'Ticket' : 'تذكرة';
      const trackText = lang === 'en' ? 'Track' : 'تتبع';
      const deleteText = lang === 'en' ? 'Delete' : 'حذف';
      const closeText = lang === 'en' ? 'Close' : 'إغلاق';
      const emptyText = lang === 'en' ? 'No saved tickets.' : 'لا توجد تذاكر محفوظة.';

      modal.innerHTML = `
        <div style="background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:28px;max-width:420px;width:100%;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">
            <h3 style="margin:0;font-family:var(--font-main);font-size:18px;color:var(--text);">${title}</h3>
            <button id="closeTicketsModal" style="background:none;border:none;color:var(--text-muted);font-size:22px;cursor:pointer;">×</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;max-height:300px;overflow-y:auto;">
            ${tickets.length ? tickets.map(id => `
              <div style="display:flex;align-items:center;gap:8px;background:var(--surface-hover);border:1px solid var(--line);border-radius:8px;padding:8px;">
                <a href="/ticket.html?id=${id}" style="flex:1;padding:6px;color:var(--text);text-decoration:none;display:flex;justify-content:space-between;align-items:center;font-family:var(--font-mono);font-size:12px;">
                  <span>${ticketText} #${id}</span>
                  <span style="color:var(--text-muted);">${trackText} ↗</span>
                </a>
                <button data-remove-ticket="${id}" style="background:none;border:1px solid #ff5555;color:#ff5555;padding:6px 10px;border-radius:6px;cursor:pointer;font-size:11px;">${deleteText}</button>
              </div>
            `).join('') : `<p style="color:var(--text-muted);font-size:12px;text-align:center;">${emptyText}</p>`}
          </div>
          <button id="closeTicketsModal2" style="margin-top:16px;width:100%;padding:10px;background:transparent;border:1px solid var(--line);color:var(--text-muted);border-radius:8px;cursor:pointer;font-size:12px;">${closeText}</button>
        </div>
      `;
      modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
      document.body.appendChild(modal);

      document.getElementById('closeTicketsModal').addEventListener('click', () => modal.remove());
      document.getElementById('closeTicketsModal2').addEventListener('click', () => modal.remove());

      modal.querySelectorAll('[data-remove-ticket]').forEach(btn => {
        btn.addEventListener('click', () => {
          const idToRemove = btn.dataset.removeTicket;
          const remaining = this.getSaved().filter(id => String(id) !== String(idToRemove));
          localStorage.setItem(this.STORAGE_KEY, JSON.stringify(remaining));
          modal.remove();
          if (remaining.length === 0) {
            $(SELECTORS.myTicketsBtn)?.classList.add('hidden');
          } else {
            this.showList(remaining);
          }
        });
      });
    }
  };

  // ==========================================================================
  // 11. AUDIO PLAYER MODULE — native audio + inline media playback
  // ==========================================================================
  const Player = createAudioPlayer({ SELECTORS, $, safeURL, logError, formatTime });

  const TicketForm = createTicketForm({ CONFIG, SELECTORS, $, $$, fetchJSON, logError, MyTickets });

  // 13. YOUTUBE INTEGRATION MODULE
  // ==========================================================================
  
  const YouTube = createYouTubeIntegration({ CONFIG, SELECTORS, $, fetchJSON, logError, escapeHtml, safeURL, formatNumber });
  window.YouTubeSitePlayer = (id, autoplay = true) => YouTube.playVideoById(id, autoplay);


  const renderArtistProfile = createArtistProfile({ safeURL, escapeHtml, logError });

  // ==========================================================================
  // 14. PUBLIC DATA MODULE (✅ الربط مع لوحة التحكم)
  // ==========================================================================
  
  const PublicData = {
    async load() {
      try {
        // Visit analytics must never delay the public music/catalog payload.
        try {
          if (!sessionStorage.getItem('luka_visit_tracked')) {
            fetch('/api/visit', { method: 'POST', keepalive: true })
              .then(response => {
                if (response.ok) {
                  try { sessionStorage.setItem('luka_visit_tracked', '1'); } catch {}
                }
              })
              .catch(() => {});
          }
        } catch {}
        const data = await fetchJSON(CONFIG.api.publicData);
        if (!data) return;
        const s = data.settings || {};
        renderArtistProfile(s);
        HeaderNavigationMotion.refresh();
        const publishedLibrary = Array.isArray(data.studioLibrary)
          ? data.studioLibrary.filter(item => Number(item.published) === 1)
          : [];
        const audioItems = publishedLibrary
          .filter(item => ['audio','frequency'].includes(item.category) && (String(item.media_url || '').trim() || String(item.external_url || '').trim()))
          .sort((a,b) => Number(a.sort_order || 0) - Number(b.sort_order || 0) || Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
        window.__lukaAudioItems = audioItems;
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
          const targetVolume = 0.8;
          const stopFade = () => {
            if (fadeFrame) cancelAnimationFrame(fadeFrame);
            fadeFrame = 0;
          };
          const fadeIn = () => {
            stopFade();
            const startedAt = performance.now();
            audio.volume = 0;
            const step = now => {
              const progress = Math.min(1, (now - startedAt) / fadeDuration);
              // Smooth ease-in so the track rises gently instead of appearing suddenly.
              const eased = progress * progress * (3 - 2 * progress);
              audio.volume = Math.min(1, targetVolume * eased);
              if (progress < 1 && !audio.paused) fadeFrame = requestAnimationFrame(step);
              else fadeFrame = 0;
            };
            fadeFrame = requestAnimationFrame(step);
          };
          // Request audible autoplay as soon as the published track is loaded.
          // Browsers may still block unmuted autoplay according to their own policy.
          audio.preload = 'auto';
          audio.autoplay = true;
          audio.muted = false;
          audio.volume = 0;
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
            audio.volume = 0;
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
            const provider = /apple\.com/i.test(item.external_url||'') ? 'APPLE MUSIC' : /spotify/i.test(item.external_url||'') ? 'SPOTIFY' : /soundcloud/i.test(item.external_url||'') ? 'SOUNDCLOUD' : 'STREAMING PLATFORM';
            if (current) current.textContent = hasDirectAudio?'0:00':'LISTEN ON';
            if (duration) duration.textContent = hasDirectAudio?'0:00':provider;
            if (seek) {seek.value='0';seek.disabled=!hasDirectAudio;}
            if (toggle) { toggle.innerHTML = PLAYER_ICONS.play; toggle.setAttribute('aria-label',hasDirectAudio?'Play':'Play '+provider+' inside LuKa'); toggle.title=hasDirectAudio?'Play':'Play '+provider+' inside LuKa'; }
            playerRoot?.classList.toggle('is-platform-track',!hasDirectAudio);
            pendingAutoplay = Boolean(autoplay);
            if (pendingAutoplay) attemptStart();
          };
          if (!audio.dataset.playerBound) {
            audio.dataset.playerBound = '1';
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
          renderTrack(0, true);
          // Start the prepared background track from the visitor's first gesture.
          const unlockOnFirstGesture = event => {
            if (event.target?.closest?.('#frequencyPlayerToggle, #frequencyPlayerPrev, #frequencyPlayerNext, #frequencyPlayerSeek')) return;
            const started = attemptStart();
            Promise.resolve(started).then(playing => {
              if (playing && safeURL(audioItems[activeIndex]?.media_url)) {
                document.removeEventListener('pointerdown', unlockOnFirstGesture, true);
                document.removeEventListener('keydown', unlockOnFirstGesture, true);
              }
            });
          };
          document.addEventListener('pointerdown', unlockOnFirstGesture, true);
          document.addEventListener('keydown', unlockOnFirstGesture, true);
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

        // Published Audio and Video library items are part of the public CMS feed.
        // Render each category independently so a missing media file cannot hide
        // the other library or the rest of the homepage.
        const renderPublicLibrary = (category, rootId, gridId) => {
          const root = document.getElementById(rootId);
          const grid = document.getElementById(gridId);
          if (!root || !grid) return;
          const entries = publishedLibrary.filter(item => item.category === category);
          if (!entries.length) { root.hidden = true; grid.replaceChildren(); return; }
          root.hidden = false;
          grid.innerHTML = entries.map(item => {
            const title = escapeHtml(item.title || 'Untitled');
            const description = escapeHtml(item.description || '');
            const media = safeURL(item.media_url || '');
            const external = safeURL(item.external_url || '');
            const artwork = safeURL(item.artwork_url || '');
            const cover = artwork
              ? '<img class="studio-public-cover" src="' + escapeHtml(artwork) + '" alt="' + title + ' artwork" loading="lazy">'
              : '<div class="studio-public-cover studio-public-cover-empty" aria-hidden="true">♫</div>';
            const player = category === 'audio'
              ? (media ? '<audio controls preload="none" src="' + escapeHtml(media) + '">Your browser does not support audio playback.</audio>' : '')
              : (media ? '<video controls playsinline preload="metadata"' + (artwork ? ' poster="' + escapeHtml(artwork) + '"' : '') + '><source src="' + escapeHtml(media) + '">Your browser does not support video playback.</video>' : '');
            const open = external ? '<a class="studio-public-open" href="' + escapeHtml(external) + '" target="_blank" rel="noopener noreferrer">OPEN ↗</a>' : '';
            return '<article class="studio-public-card">' + cover + '<div class="studio-public-copy"><h4>' + title + '</h4>' + (description ? '<p>' + description + '</p>' : '') + player + open + '</div></article>';
          }).join('');
        };
        renderPublicLibrary('video', 'publicVideoLibrary', 'publicVideoGrid');


        const items = Array.isArray(data.content) ? data.content : [];
        const setText = (selector, value) => {
          const el = $(selector);
          if (el && value !== undefined && value !== null && value !== '') el.textContent = value;
        };
        const setLink = (selector, value) => {
          const el = $(selector);
          if (el && value) el.setAttribute('href', value);
        };
        const setVisible = (selector, value) => {
          const el = $(selector);
          if (el && value !== undefined && value !== null && value !== '') el.hidden = value === '0' || value === 'false' || value === false;
        };
        setText('.logo', s.artist_name);
        setText('.hero-subtitle', s.hero_subtitle);
        setText('.hero-title .line:first-child span', s.hero_title_1);
        setText('.hero-title .line:last-child span', s.hero_title_2);
        if (s.hero_desc) { const el = $('.hero-desc'); if (el) el.innerHTML = s.hero_desc; }
        setText('.btn-circle span', s.hero_btn);
        setText('.music .section-title', s.music_section_title);
        setText('.music-info h3', s.music_title);
        setText('.music-info p', s.music_desc);
        setText('.track-label', s.track_label);
        setText('.music-info .track-link', s.music_link_text);
        setText('.track-details .track-link', s.music_link_text);
        setLink('.music-info .track-link', s.music_link_url);
        setVisible('.music', s.music_enabled);
        setText('.visuals .section-title', s.visuals_title);
        setText('.youtube .section-title span:first-child', s.youtube_title);
        setText('.streaming .section-title', s.streaming_title);
        setText('.support-info h3', s.support_title);
        setText('.support-info p', s.support_desc);
        setText('.footer-inner p', s.footer_text);
        const setCmsDescription = (selector, id, value) => {
          if (!value) return;
          const header = $(selector);
          if (!header) return;
          let el = document.getElementById(id);
          if (!el) { el = document.createElement('p'); el.id = id; el.className = 'cms-section-desc'; header.appendChild(el); }
          el.textContent = value;
        };
        setCmsDescription('.visuals .section-header', 'visualsSectionDesc', s.visuals_desc);
        setCmsDescription('.youtube .section-header', 'youtubeSectionDesc', s.youtube_desc);
        setCmsDescription('.streaming .section-header', 'streamingSectionDesc', s.streaming_desc);
        setVisible('.youtube', s.youtube_enabled);
        setVisible('.support', s.support_enabled);
        setVisible('.spotify-card', s.spotify_enabled);
        setVisible('.apple-card', s.apple_music_enabled);
        setLink('.spotify-card', s.spotify);
        setLink('.apple-card', s.apple_music);
        setLink('.youtube .track-link', s.youtube);
        setText('.spotify-card .streaming-info p', s.spotify_desc);
        setText('.apple-card .streaming-info p', s.apple_music_desc);
        const streamingGrid = $('.streaming-grid');
        if (streamingGrid) {
          const section = $('.streaming');
          if (section) section.hidden = !streamingGrid.querySelector('.streaming-card:not([hidden])');
        }
        const visuals = items.filter(item => item.kind === 'visual' && Number(item.published) === 1);
        const galleryGrid = $('.gallery-grid');
        if (galleryGrid) {
          galleryGrid.innerHTML = visuals.map((item, index) => {
            const sizeClass = index === 0 ? 'tall' : (index === 1 ? 'wide' : '');
            const imgUrl = safeURL(item.artwork_url || item.file_url || '');
            return `<div class="gallery-item ${sizeClass} reveal visible"><div class="img-placeholder" style="background-image:url('${imgUrl}');"></div></div>`;
          }).join('');
        }
        const releases = items.filter(item => item.kind === 'release' && Number(item.published) === 1)
          .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
        const discographyRoot = document.getElementById('publicDiscography');
        const discographyGrid = document.getElementById('publicDiscographyGrid');
        if (discographyRoot && discographyGrid) {
          if (!releases.length) {
            discographyRoot.hidden = true;
            discographyGrid.replaceChildren();
          } else {
            discographyRoot.hidden = false;
            discographyGrid.innerHTML = releases.map(item => {
              const title = escapeHtml(item.title || 'Untitled release');
              const description = escapeHtml(item.description || '');
              const artwork = safeURL(item.artwork_url || '');
              const audio = safeURL(item.file_url || '');
              const external = safeURL(item.external_url || '');
              const cover = artwork
                ? '<img class="studio-public-cover" src="' + escapeHtml(artwork) + '" alt="' + title + ' artwork" loading="lazy">'
                : '<div class="studio-public-cover studio-public-cover-empty" aria-hidden="true">♫</div>';
              const player = audio
                ? '<audio controls preload="none" src="' + escapeHtml(audio) + '">Your browser does not support audio playback.</audio>'
                : '';
              const open = external
                ? '<a class="studio-public-open" href="' + escapeHtml(external) + '" target="_blank" rel="noopener noreferrer">LISTEN ↗</a>'
                : '';
              return '<article class="studio-public-card">' + cover + '<div class="studio-public-copy"><h4>' + title + '</h4>' + (description ? '<p>' + description + '</p>' : '') + player + open + '</div></article>';
            }).join('');
          }
        }
        const featured = s.featured_content_id ? releases.find(item => String(item.id) === String(s.featured_content_id)) : null;
        const track = featured || releases[0] || null;
        const titleEl = $(SELECTORS.latestVideoTitle);
        const trackLabelEl = $('.track-label');
        const artworkEl = $('.vinyl');
        const detailLink = $('.track-details .track-link');
        if (track) {
          if (titleEl) { titleEl.textContent = track.title || 'Untitled Track'; titleEl.dataset.cmsFeatured = '1'; }
          setText('.music-info p', track.description || s.music_desc);
          if (trackLabelEl) trackLabelEl.textContent = s.track_label || 'Featured Release';
          if (artworkEl) {
            const artwork = safeURL(track.artwork_url || '');
            if (artwork) artworkEl.style.backgroundImage = `url("${artwork}")`;
            else artworkEl.style.removeProperty('background-image');
          }
          if (detailLink) {
            const destination = track.external_url || s.music_link_url || '#youtube';
            detailLink.setAttribute('href', destination);
            if (/^https?:\/\//i.test(destination)) { detailLink.setAttribute('target', '_blank'); detailLink.setAttribute('rel', 'noopener noreferrer'); }
            else { detailLink.removeAttribute('target'); detailLink.removeAttribute('rel'); }
          }
          Player.init([track]);
          Player.currentIndex = 0;
          // The frequency deck is the primary player when the studio library
          // contains audio. Otherwise use the selected featured release as the
          // page-entry soundtrack, with an iOS-safe first-gesture retry.
          if (!audioItems.length) {
            const featuredAudioUrl = safeURL(track.file_url || '');
            const isDirectFeaturedAudio = !!featuredAudioUrl && Player.isAudioUrl(featuredAudioUrl);
            Player.playCurrent();
            if (isDirectFeaturedAudio) {
              const unlockFeaturedAudio = event => {
                if (event.target?.closest?.('.vinyl-wrap .play-btn, #playPauseTrack, #prevTrack, #nextTrack')) return;
                if (Player.audio && !Player.audio.paused) {
                  document.removeEventListener('pointerdown', unlockFeaturedAudio, true);
                  document.removeEventListener('keydown', unlockFeaturedAudio, true);
                  return;
                }
                Player.playCurrent();
              };
              document.addEventListener('pointerdown', unlockFeaturedAudio, true);
              document.addEventListener('keydown', unlockFeaturedAudio, true);
            }
          }
        } else {
          if (titleEl) delete titleEl.dataset.cmsFeatured;
          if (trackLabelEl && s.track_label) trackLabelEl.textContent = s.track_label;
          if (detailLink && s.music_link_url) detailLink.setAttribute('href', s.music_link_url);
        }
      } catch (error) { logError('Failed to load public data:', error); }
    },
  };

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-frequency-play]');
    if (!button) return;
    const item = (window.__lukaFrequencyItems || []).find(entry => String(entry.id) === button.dataset.frequencyPlay);
    if (!item?.media_url) return;
    const audio = $('#frequencyDeckAudio');
    if (!audio) return;
    audio.src = safeURL(item.media_url);
    setTimeout(() => audio.play().catch(() => {}), 0);
    const title = $('#frequencyDeckTitle'); if (title) title.textContent = item.title || 'Frequency session';
  });
  // 15. SMOOTH SCROLLING MODULE
  // ==========================================================================
  
  // 16. INITIALIZATION
  // ==========================================================================
  
  function initApp() {
    log('🚀 Initializing LuKa Website...');

    // Start the loader first: a preference/storage error must never trap the page behind it.
    try { Preloader.init(); } catch (error) { logError('Preloader init failed:', error); }
    const startModule = (name, callback) => {
      try { callback(); }
      catch (error) { logError(name + ' initialization failed:', error); }
    };

    startModule('Header navigation motion', () => HeaderNavigationMotion.init());
    startModule('Preferences', () => Preferences.init());
    startModule('Cursor', () => Cursor.init());
    startModule('Scroll progress', () => ScrollProgress.init());
    startModule('Navigation', () => Navigation.init());
    startModule('Scroll reveal', () => ScrollReveal.init());
    startModule('Magnetic buttons', () => MagneticButtons.init());
    startModule('Ticket form', () => TicketForm.init());
    startModule('Smooth scrolling', () => SmoothScroll.init());
    startModule('My tickets', () => MyTickets.initButton());
    startModule('YouTube', () => YouTube.init());
    startModule('Player', () => Player.bindFeaturedButton());

    // Never let a failed API request or module prevent the rest of the page from working.
    PublicData.load().catch(error => logError('Public data request failed:', error));
    log('✅ All modules initialized.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

  window.addEventListener('error', (e) => logError('Uncaught error:', e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => logError('Unhandled rejection:', e.reason));

})();
