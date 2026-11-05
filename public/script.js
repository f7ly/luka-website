/**
 * ============================================================================
 * LuKa® - Official Artist Universe
 * Main JavaScript File
 * ----------------------------------------------------------------------------
 * Version     : 3.0.0 (Full Version)
 * Description : Complete interactive experience with API integration.
 * ----------------------------------------------------------------------------
 * TABLE OF CONTENTS:
 * 01. Configuration & Constants
 * 02. Utility Functions
 * 03. Preloader Module
 * 04. Custom Cursor Module
 * 05. Scroll Progress Module
 * 06. Navigation Module
 * 07. Scroll Reveal Module
 * 08. Magnetic Buttons Module
 * 09. Media Player Module
 * 10. Support Ticket Module
 * 11. YouTube Integration Module
 * 12. Public Data Module
 * 13. Smooth Scrolling Module
 * 14. Global Event Handlers
 * 15. Application Initialization
 * ============================================================================
 */

(() => {
  'use strict';

  // ==========================================================================
  // 01. CONFIGURATION & CONSTANTS
  // ==========================================================================

  /**
   * Main configuration object.
   * Centralizes all magic numbers, selectors, and API endpoints.
   */
  const CONFIG = {
    // Animation timings (milliseconds)
    animations: {
      preloaderMinTime: 800,
      preloaderFallback: 4000,
      cursorDotSpeed: 0.5,
      cursorFollowerSpeed: 0.15,
      revealThreshold: 0.15,
      magneticStrength: 0.3,
    },
    
    // API endpoints
    api: {
      publicData: '/api/public',
      youtube: '/api/youtube',
      spotify: '/api/spotify',
      appleMusic: '/api/apple-music',
      tickets: '/api/public/tickets',
      timeout: 12000,
    },
    
    // Feature flags
    features: {
      customCursor: true,
      magneticButtons: true,
      scrollProgress: true,
      revealAnimations: true,
      youtubeIntegration: true,
      ticketForm: true,
    },
    
    // Debug mode (set to false in production)
    debug: true,
  };

  /**
   * Common selectors used throughout the app.
   */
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
  };

  // ==========================================================================
  // 02. UTILITY FUNCTIONS
  // ==========================================================================

  /**
   * Shortcut for document.querySelector.
   */
  const $ = (selector, context = document) => context.querySelector(selector);

  /**
   * Shortcut for document.querySelectorAll (returns array).
   */
  const $$ = (selector, context = document) => Array.from(context.querySelectorAll(selector));

  /**
   * Environment checks.
   */
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasFinePointer = window.matchMedia('(pointer: fine)').matches;

  /**
   * Conditional logger (only logs in debug mode).
   */
  function log(...args) {
    if (CONFIG.debug) console.log('%c[LuKa]', 'color: #4ade80; font-weight: bold;', ...args);
  }

  function logWarn(...args) {
    if (CONFIG.debug) console.warn('%c[LuKa Warn]', 'color: #fbbf24; font-weight: bold;', ...args);
  }

  function logError(...args) {
    if (CONFIG.debug) console.error('%c[LuKa Error]', 'color: #f87171; font-weight: bold;', ...args);
  }

  /**
   * Creates a DOM element with optional class and text.
   */
  function createElement(tag, className = '', textContent = '') {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (textContent) el.textContent = textContent;
    return el;
  }

  /**
   * Safely parses a URL, allowing only http/https protocols.
   * Returns empty string if invalid.
   */
  function safeURL(value) {
    if (!value || typeof value !== 'string') return '';
    try {
      const url = new URL(value, window.location.origin);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  /**
   * Formats a number for display (e.g., 1500 -> "1.5K").
   */
  function formatNumber(num) {
    const n = Number(num);
    if (isNaN(n)) return '0';
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
    return n.toString();
  }

  /**
   * Escapes HTML special characters to prevent XSS.
   */
  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  /**
   * Fetches JSON with timeout and error handling.
   */
  async function fetchJSON(url, options = {}) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), CONFIG.api.timeout);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'Accept': 'application/json',
          ...(options.headers || {}),
        },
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

  /**
   * Debounce utility (delays execution until after wait ms of no calls).
   */
  function debounce(fn, wait) {
    let timeout;
    return function (...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  /**
   * Throttle utility (limits execution to once per wait ms).
   */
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

  // ==========================================================================
  // 03. PRELOADER MODULE
  // ==========================================================================

  const Preloader = {
    element: null,
    hasHidden: false,

    init() {
      this.element = $(SELECTORS.preloader);
      if (!this.element) {
        log('Preloader not found, skipping.');
        return;
      }

      document.body.style.overflow = 'hidden';

      // Hide on page load
      if (document.readyState === 'complete') {
        setTimeout(() => this.hide(), CONFIG.animations.preloaderMinTime);
      } else {
        window.addEventListener('load', () => {
          setTimeout(() => this.hide(), CONFIG.animations.preloaderMinTime);
        });
      }

      // Fallback timeout
      setTimeout(() => this.hide(), CONFIG.animations.preloaderFallback);
    },

    hide() {
      if (this.hasHidden || !this.element) return;
      this.hasHidden = true;

      log('Hiding preloader.');
      this.element.classList.add('hidden');

      setTimeout(() => {
        if (this.element) this.element.style.display = 'none';
        document.body.style.overflow = '';
      }, 900);
    },
  };

  // ==========================================================================
  // 04. CUSTOM CURSOR MODULE
  // ==========================================================================

  const Cursor = {
    dot: null,
    follower: null,
    mouseX: 0,
    mouseY: 0,
    dotX: 0,
    dotY: 0,
    followerX: 0,
    followerY: 0,
    isAnimating: false,

    init() {
      if (!CONFIG.features.customCursor) return;
      if (!hasFinePointer || prefersReducedMotion) {
        log('Custom cursor disabled (touch device or reduced motion).');
        return;
      }

      this.dot = $(SELECTORS.cursor);
      this.follower = $(SELECTORS.cursorFollower);

      if (!this.dot || !this.follower) {
        log('Cursor elements not found.');
        return;
      }

      this.bindEvents();
      log('Custom cursor initialized.');
    },

    bindEvents() {
      document.addEventListener('mousemove', (e) => {
        this.mouseX = e.clientX;
        this.mouseY = e.clientY;

        if (!this.isAnimating) {
          this.isAnimating = true;
          requestAnimationFrame(() => this.animate());
        }
      }, { passive: true });

      // Hover states
      const hoverSelector = 'a, button, input, textarea, select, .yt-card, .play-btn, .gallery-item';

      document.addEventListener('mouseover', (e) => {
        if (e.target.closest && e.target.closest(hoverSelector)) {
          document.body.classList.add('cursor-hover');
        }
      });

      document.addEventListener('mouseout', (e) => {
        if (e.target.closest && e.target.closest(hoverSelector)) {
          document.body.classList.remove('cursor-hover');
        }
      });

      // Hide cursor when leaving window
      document.addEventListener('mouseleave', () => {
        if (this.dot) this.dot.style.opacity = '0';
        if (this.follower) this.follower.style.opacity = '0';
      });

      document.addEventListener('mouseenter', () => {
        if (this.dot) this.dot.style.opacity = '1';
        if (this.follower) this.follower.style.opacity = '1';
      });
    },

    animate() {
      // Dot follows quickly
      this.dotX += (this.mouseX - this.dotX) * CONFIG.animations.cursorDotSpeed;
      this.dotY += (this.mouseY - this.dotY) * CONFIG.animations.cursorDotSpeed;
      this.dot.style.transform = `translate(${this.dotX}px, ${this.dotY}px)`;

      // Follower lags behind
      this.followerX += (this.mouseX - this.followerX) * CONFIG.animations.cursorFollowerSpeed;
      this.followerY += (this.mouseY - this.followerY) * CONFIG.animations.cursorFollowerSpeed;
      this.follower.style.transform = `translate(${this.followerX}px, ${this.followerY}px)`;

      // Continue animating if movement is significant
      const diff = Math.abs(this.mouseX - this.dotX) + Math.abs(this.mouseY - this.dotY);
      if (diff > 0.1) {
        requestAnimationFrame(() => this.animate());
      } else {
        this.isAnimating = false;
      }
    },
  };

  // ==========================================================================
  // 05. SCROLL PROGRESS MODULE
  // ==========================================================================

  const ScrollProgress = {
    bar: null,

    init() {
      if (!CONFIG.features.scrollProgress) return;

      this.bar = createElement('div', 'scroll-progress');
      this.bar.setAttribute('aria-hidden', 'true');
      document.body.appendChild(this.bar);

      window.addEventListener('scroll', throttle(() => this.update(), 16), { passive: true });
      window.addEventListener('resize', throttle(() => this.update(), 100));

      this.update();
      log('Scroll progress initialized.');
    },

    update() {
      if (!this.bar) return;

      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;

      this.bar.style.width = `${Math.min(100, progress)}%`;
    },
  };

  // ==========================================================================
  // 06. NAVIGATION MODULE
  // ==========================================================================

  const Navigation = {
    menuBtn: null,
    nav: null,
    isOpen: false,

    init() {
      this.menuBtn = $(SELECTORS.menuBtn);
      this.nav = $(SELECTORS.nav);

      if (!this.menuBtn || !this.nav) {
        log('Navigation elements not found.');
        return;
      }

      this.bindEvents();
      log('Navigation initialized.');
    },

    bindEvents() {
      this.menuBtn.addEventListener('click', () => this.toggle());

      // Close when clicking a nav link
      $$('a', this.nav).forEach((link) => {
        link.addEventListener('click', () => this.close());
      });

      // Close on Escape key
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.isOpen) {
          this.close();
          this.menuBtn.focus();
        }
      });

      // Close on resize to desktop
      window.addEventListener('resize', debounce(() => {
        if (window.innerWidth > 768 && this.isOpen) this.close();
      }, 150));
    },

    toggle() {
      this.isOpen ? this.close() : this.open();
    },

    open() {
      this.isOpen = true;
      this.nav.classList.add('active');
      this.menuBtn.classList.add('active');
      this.menuBtn.setAttribute('aria-expanded', 'true');
      this.menuBtn.setAttribute('aria-label', 'Close menu');
      document.body.style.overflow = 'hidden';
    },

    close() {
      this.isOpen = false;
      this.nav.classList.remove('active');
      this.menuBtn.classList.remove('active');
      this.menuBtn.setAttribute('aria-expanded', 'false');
      this.menuBtn.setAttribute('aria-label', 'Open menu');
      document.body.style.overflow = '';
    },
  };

  // ==========================================================================
  // 07. SCROLL REVEAL MODULE
  // ==========================================================================

  const ScrollReveal = {
    observer: null,

    init() {
      if (!CONFIG.features.revealAnimations) return;

      const elements = $$(SELECTORS.revealElements);
      if (!elements.length) {
        log('No reveal elements found.');
        return;
      }

      // Fallback for old browsers
      if (!('IntersectionObserver' in window) || prefersReducedMotion) {
        elements.forEach((el) => el.classList.add('visible'));
        log('Reveal fallback applied.');
        return;
      }

      this.observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('visible');
              this.observer.unobserve(entry.target);
            }
          });
        },
        {
          threshold: CONFIG.animations.revealThreshold,
          rootMargin: '0px 0px -50px 0px',
        }
      );

      elements.forEach((el) => this.observer.observe(el));
      log(`Scroll reveal initialized for ${elements.length} elements.`);
    },
  };

  // ==========================================================================
  // 08. MAGNETIC BUTTONS MODULE
  // ==========================================================================

  const MagneticButtons = {
    init() {
      if (!CONFIG.features.magneticButtons) return;
      if (!hasFinePointer || prefersReducedMotion) {
        log('Magnetic buttons disabled.');
        return;
      }

      const buttons = $$(SELECTORS.magneticButtons);
      if (!buttons.length) {
        log('No magnetic buttons found.');
        return;
      }

      buttons.forEach((btn) => this.attach(btn));
      log(`Magnetic buttons initialized: ${buttons.length}.`);
    },

    attach(button) {
      let hovering = false;

      button.addEventListener('mouseenter', () => {
        hovering = true;
      });

      button.addEventListener('mousemove', (e) => {
        if (!hovering) return;

        const rect = button.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        const deltaX = (e.clientX - centerX) * CONFIG.animations.magneticStrength;
        const deltaY = (e.clientY - centerY) * CONFIG.animations.magneticStrength;

        button.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
      });

      button.addEventListener('mouseleave', () => {
        hovering = false;
        button.style.transform = 'translate(0, 0)';
      });
    },
  };

  // ==========================================================================
  // 09. MEDIA PLAYER MODULE
  // ==========================================================================

  const MediaPlayer = {
    state: {
      isPlaying: false,
      currentVideo: null,
    },

    icons: {
      play: '<svg viewBox="0 0 24 24" fill="currentColor" width="28" height="28"><path d="M8 5v14l11-7z"/></svg>',
      pause: '<svg viewBox="0 0 24 24" fill="currentColor" width="28" height="28"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>',
    },

    init() {
      const playButtons = $$(SELECTORS.playButtons);
      if (!playButtons.length) {
        log('No play buttons found.');
        return;
      }

      playButtons.forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          this.togglePlayback();
        });
      });

      log(`Media player initialized: ${playButtons.length} buttons.`);
    },

    togglePlayback() {
      this.state.isPlaying = !this.state.isPlaying;
      this.updateButtons();

      const vinyl = $('.vinyl');
      if (vinyl) {
        vinyl.style.animationPlayState = this.state.isPlaying ? 'running' : 'paused';
      }

      log(`Playback ${this.state.isPlaying ? 'started' : 'paused'}.`);
    },

    updateButtons() {
      $$(SELECTORS.playButtons).forEach((btn) => {
        btn.innerHTML = this.state.isPlaying ? this.icons.pause : this.icons.play;
        btn.setAttribute('aria-label', this.state.isPlaying ? 'Pause' : '// ==========================================================================
  // 10. SUPPORT TICKET MODULE
  // ==========================================================================

  const TicketForm = {
    form: null,
    status: null,
    submitBtn: null,
    isSubmitting: false,

    init() {
      if (!CONFIG.features.ticketForm) return;

      this.form = $(SELECTORS.ticketForm);
      this.status = $(SELECTORS.formStatus);
      this.submitBtn = $(SELECTORS.submitBtn, this.form);

      if (!this.form || !this.status) {
        log('Ticket form not found.');
        return;
      }

      this.form.addEventListener('submit', (e) => this.handleSubmit(e));
      this.bindFieldEvents();

      log('Ticket form initialized.');
    },

    bindFieldEvents() {
      $$('input, select, textarea', this.form).forEach((field) => {
        field.addEventListener('input', () => {
          if (this.status.classList.contains('error')) this.clearStatus();
        });
      });
    },

    setStatus(message, type = 'info') {
      this.status.textContent = message;
      this.status.className = `form-status ${type}`;
      this.status.setAttribute('role', type === 'error' ? 'alert' : 'status');
    },

    clearStatus() {
      this.status.textContent = '';
      this.status.className = 'form-status';
    },

    validate(data) {
      if (!data.name || data.name.length < 2) {
        this.setStatus('Please enter your full name.', 'error');
        return false;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
        this.setStatus('Please enter a valid email address.', 'error');
        return false;
      }

      if (!data.subject) {
        this.setStatus('Please select a subject.', 'error');
        return false;
      }

      if (!data.message || data.message.length < 10) {
        this.setStatus('Message must be at least 10 characters.', 'error');
        return false;
      }

      return true;
    },

    async handleSubmit(e) {
      e.preventDefault();

      if (this.isSubmitting) return;
      this.clearStatus();

      const data = {
        name: $('#name', this.form)?.value.trim() || '',
        email: $('#email', this.form)?.value.trim() || '',
        subject: $('#subject', this.form)?.value || '',
        message: $('#message', this.form)?.value.trim() || '',
      };

      if (!this.validate(data)) return;

      this.isSubmitting = true;
      if (this.submitBtn) {
        this.submitBtn.disabled = true;
        this.submitBtn.style.opacity = '0.6';
      }
      this.setStatus('Creating ticket...', 'info');

      try {
        const result = await fetchJSON(CONFIG.api.tickets, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });

        log('Ticket created:', result);

        const ticketId = result.ticketId || result.id;
        
        if (ticketId) {
          this.setStatus(`Ticket created! Redirecting to your ticket...`, 'success');
          this.form.reset();
          setTimeout(() => {
            window.location.href = `/ticket.html?id=${ticketId}`;
          }, 1500);
        } else {
          this.setStatus(`Ticket created successfully.`, 'success');
          this.form.reset();
          setTimeout(() => this.clearStatus(), 8000);
        }

      } catch (error) {
        logError('Ticket submission failed:', error);
        this.setStatus(error.message || 'Something went wrong. Please try again.', 'error');
      } finally {
        this.isSubmitting = false;
        if (this.submitBtn) {
          this.submitBtn.disabled = false;
          this.submitBtn.style.opacity = '1';
        }
      }
    },
  };
    
  // ==========================================================================
  // 11. YOUTUBE INTEGRATION MODULE
  // ==========================================================================

  const YouTube = {
    latestVideo: null,

    init() {
      if (!CONFIG.features.youtubeIntegration) return;

      const wrap = $(SELECTORS.ytVideoWrap);
      const grid = $(SELECTORS.ytGrid);

      if (!wrap && !grid) {
        log('YouTube elements not found.');
        return;
      }

      this.load();
    },

    async load() {
      this.showLoading();

      try {
        const data = await fetchJSON(CONFIG.api.youtube);
        log('YouTube data received:', data);

        if (!data.enabled) {
          this.showError(data.error || 'YouTube integration not configured.');
          return;
        }

        if (!data.latest?.length && !data.popular?.length) {
          this.showError('No videos available.');
          return;
        }

        // Latest video goes to main player
        const latest = data.latest?.[0] || data.popular?.[0];
        if (latest) {
          this.latestVideo = latest;
          this.renderMainPlayer(latest);
        }

        // Remaining videos go to grid
        const allVideos = [
          ...(data.latest || []),
          ...(data.popular || []),
        ];
        const uniqueVideos = allVideos.filter((v, i, arr) => arr.findIndex(x => x.id === v.id) === i);
        this.renderGrid(uniqueVideos.slice(0, 3));

        // Bind play button in music section to latest video
        this.bindMusicPlayButton(latest);

      } catch (error) {
        logError('YouTube fetch failed:', error);
        this.showError(error.message || 'Failed to load videos.');
      }
    },

    showLoading() {
      const placeholder = $(SELECTORS.ytPlaceholder);
      if (placeholder) {
        placeholder.innerHTML = `
          <div style="display:flex; flex-direction:column; align-items:center; gap:15px;">
            <div style="width:40px; height:40px; border:2px solid rgba(255,255,255,0.1); border-top-color:#fff; border-radius:50%; animation:spin 1s linear infinite;"></div>
            <span>Loading videos...</span>
          </div>
        `;
      }
    },

    showError(message) {
      const placeholder = $(SELECTORS.ytPlaceholder);
      if (placeholder) {
        placeholder.innerHTML = `
          <div style="display:flex; flex-direction:column; align-items:center; gap:10px; color:#f87171; padding:20px; text-align:center;">
            <span style="font-size:24px;">⚠</span>
            <span style="font-size:11px;">${escapeHtml(message)}</span>
          </div>
        `;
      }
    },

    renderMainPlayer(video) {
      const wrap = $(SELECTORS.ytVideoWrap);
      if (!wrap || !video) return;

      wrap.innerHTML = '';

      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&modestbranding=1`;
      iframe.style.cssText = 'width:100%; height:100%; border:none;';
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      iframe.allowFullscreen = true;
      iframe.loading = 'lazy';
      iframe.title = video.title || 'YouTube video';

      wrap.appendChild(iframe);
      log('Main player rendered:', video.id);
    },

    renderGrid(videos) {
      const grid = $(SELECTORS.ytGrid);
      if (!grid) return;

      grid.innerHTML = '';

      videos.forEach((video) => {
        const card = createElement('div', 'yt-card');
        card.dataset.videoId = video.id;

        const thumb = createElement('div', 'yt-thumb');
        if (video.thumbnail) {
          thumb.style.backgroundImage = `url(${safeURL(video.thumbnail)})`;
          thumb.style.backgroundSize = 'cover';
          thumb.style.backgroundPosition = 'center';
        }

        if (video.views) {
          const badge = createElement('span', '', formatNumber(video.views) + ' views');
          badge.style.cssText = 'position:absolute; bottom:8px; right:8px; background:rgba(0,0,0,.85); color:#fff; font-size:10px; padding:2px 6px; border-radius:2px;';
          thumb.style.position = 'relative';
          thumb.appendChild(badge);
        }

        card.appendChild(thumb);

        const title = createElement('span', '', video.title || '');
        title.style.cssText = 'font-size:11px; margin-top:6px; color:#ccc; display:block; line-height:1.4;';
        card.appendChild(title);

        card.addEventListener('click', () => {
          if (video.url) window.open(video.url, '_blank', 'noopener,noreferrer');
        });

        grid.appendChild(card);
      });
    },

    bindMusicPlayButton(video) {
      if (!video) return;
      const btn = $('.play-btn');
      if (!btn) return;

      // Clean the button (remove old listeners)
      const newBtn = btn.cloneNode(true);
      btn.parentNode.replaceChild(newBtn, btn);

      newBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (video.url) {
          window.open(video.url, '_blank', 'noopener,noreferrer');
        }
      });
    },
  };

  // ==========================================================================
  // 12. PUBLIC DATA MODULE
  // ==========================================================================

  const PublicData = {
    async load() {
      try {
        const data = await fetchJSON(CONFIG.api.publicData);
        log('Public data loaded:', data);

        const settings = data.settings || {};
        const content = Array.isArray(data.content) ? data.content : [];

        // Update artist name
        if (settings.artist_name) {
          const logo = $('.logo');
          if (logo) logo.textContent = settings.artist_name;
        }

        // Update bio
        if (settings.artist_bio) {
          const bio = $('.support-info p');
          if (bio) bio.textContent = settings.artist_bio;
        }

        // Update social links
        this.updateSocialLinks(settings);

        // Render releases and visuals
        this.renderReleases(content.filter((c) => c.kind === 'release'));
        this.renderVisuals(content.filter((c) => c.kind === 'visual'));

      } catch (error) {
        logError('Failed to load public data:', error);
      }
    },

    updateSocialLinks(settings) {
      const links = {
        youtube: settings.youtube,
        instagram: settings.instagram,
        x: settings.x,
        spotify: settings.spotify,
        apple_music: settings.apple_music,
      };

      Object.entries(links).forEach(([key, url]) => {
        const el = document.getElementById(`social-${key}`);
        if (el && safeURL(url)) {
          el.href = url;
          el.target = '_blank';
          el.rel = 'noopener noreferrer';
        }
      });
    },

    renderReleases(releases) {
      if (!releases.length) return;

      const title = $('.track-details h4');
      const link = $('.track-link');

      if (title) title.textContent = releases[0].title || 'Latest Release';
      if (link && releases[0].external_url) {
        link.href = releases[0].external_url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }

      log(`Rendered ${releases.length} releases.`);
    },

    renderVisuals(visuals) {
      if (!visuals.length) return;
      log(`Rendered ${visuals.length} visuals.`);
    },
  };

  // ==========================================================================
  // 13. SMOOTH SCROLLING MODULE
  // ==========================================================================

  const SmoothScroll = {
    init() {
      $$(SELECTORS.anchorLinks).forEach((anchor) => {
        anchor.addEventListener('click', (e) => this.handleClick(e, anchor));
      });

      log('Smooth scroll initialized.');
    },

    handleClick(e, anchor) {
      const href = anchor.getAttribute('href');
      if (!href || href === '#') return;

      const targetId = href.slice(1);
      const target = document.getElementById(targetId);
      if (!target) return;

      e.preventDefault();

      const header = $(SELECTORS.header);
      const headerHeight = header ? header.offsetHeight : 0;
      const targetPosition = target.getBoundingClientRect().top + window.scrollY - headerHeight - 20;

      window.scrollTo({
        top: targetPosition,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });

      if (history.pushState) {
        history.pushState(null, '', href);
      }

      log(`Scrolled to #${targetId}`);
    },
  };

  // ==========================================================================
  // 14. GLOBAL EVENT HANDLERS
  // ==========================================================================

  function setupGlobalErrorHandling() {
    window.addEventListener('error', (e) => {
      logError('Uncaught error:', e.error || e.message);
    });

    window.addEventListener('unhandledrejection', (e) => {
      logError('Unhandled rejection:', e.reason);
    });
  }

  // ==========================================================================
  // 15. APPLICATION INITIALIZATION
  // ==========================================================================

  function initApp() {
    log('🚀 Initializing LuKa Website...');

    Preloader.init();
    Cursor.init();
    ScrollProgress.init();
    Navigation.init();
    ScrollReveal.init();
    MagneticButtons.init();
    MediaPlayer.init();
    TicketForm.init();
    SmoothScroll.init();

    // API integrations
    YouTube.init();
    PublicData.load();

    log('✅ All modules initialized.');
  }

  // Entry point
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

  // Global error handling
  setupGlobalErrorHandling();

})();
