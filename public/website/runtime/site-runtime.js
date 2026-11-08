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
import { initializeFrequencyDeck } from '../sections/frequency-deck.js';
import { createMyTickets } from '../sections/my-tickets.js';
import { createPublicData } from '../sections/public-data.js';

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

  const { HeaderNavigationMotion, Preferences } = createNavigationPreferences({ $, $$, createElement, debounce, prefersReducedMotion, SELECTORS });

  const {
    Preloader, Cursor, ScrollProgress, Navigation, ScrollReveal,
    MagneticButtons, SmoothScroll
  } = createVisualInteractions({
    CONFIG, SELECTORS, $, $$, createElement, throttle, debounce,
    prefersReducedMotion, hasFinePointer
  });

  // ==========================================================================
  // 04. PRELOADER MODULE
  // ==========================================================================
  
  // 10. MY TICKETS MODULE
  // ==========================================================================
  
  const MyTickets = createMyTickets({ $, SELECTORS });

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
  
  const PublicData = createPublicData({
    CONFIG, SELECTORS, $, fetchJSON, safeURL, logError, escapeHtml,
    Player, renderArtistProfile, HeaderNavigationMotion, initializeFrequencyDeck
  });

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
