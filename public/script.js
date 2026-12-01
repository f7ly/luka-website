/**
 * ============================================================================
 * LuKa - Official Artist Universe
 * Main JavaScript File - Production Version
 * ----------------------------------------------------------------------------
 * Version     : 5.5.0 (Dynamic CMS Integration)
 * ============================================================================
 */

(() => {
  'use strict';

  // ==========================================================================
  // 01. CORE CONFIGURATION & CONSTANTS
  // ==========================================================================
  
  // Maintenance switch. LuKa Studio's "Maintenance mode" setting decides this
  // (on / off). This value is only the fallback when that setting has never been
  // saved or the site data cannot load: true = show the maintenance screen.
  const MAINTENANCE_MODE = true;

  // Preview mode: LuKa Studio opens "/?preview=1" in a frame and passes unsaved
  // edits through localStorage, so the owner sees changes before publishing.
  const PREVIEW_MODE = new URLSearchParams(window.location.search).get('preview') === '1';
  function previewDraft() {
    if (!PREVIEW_MODE) return null;
    try {
      const draft = JSON.parse(localStorage.getItem('luka_studio_preview') || 'null');
      if (!draft || typeof draft.settings !== 'object' || Date.now() - Number(draft.at || 0) > 60 * 60 * 1000) return null;
      return draft.settings;
    } catch { return null; }
  }

  // Resolves with the site settings once they arrive (or null on failure).
  let resolveSiteSettings;
  const siteSettingsReady = new Promise(resolve => { resolveSiteSettings = resolve; });
  async function maintenanceEnabled() {
    const settings = await Promise.race([siteSettingsReady, new Promise(resolve => setTimeout(() => resolve(null), 4000))]);
    const value = String(settings?.maintenance_mode || '');
    if (value === 'on') return true;
    if (value === 'off') return false;
    return MAINTENANCE_MODE;
  }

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
    debug: false,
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

  // ==========================================================================
  // 03. THEME & LANGUAGE MODULE
  // ==========================================================================
  
  const HeaderNavigationMotion = {
    nav: null, indicator: null, links: [], activeLink: null, frame: 0,
    init() {
      this.nav = $('.cesium-nav');
      if (!this.nav) return;
      this.links = $$('a.cesium-icon-link[href^="#"]', this.nav);
      if (!this.links.length) return;
      this.indicator = createElement('span', 'cesium-active-indicator');
      this.indicator.setAttribute('aria-hidden', 'true');
      this.nav.insertBefore(this.indicator, this.nav.firstChild);
      this.links.forEach(link => link.addEventListener('click', () => this.setActive(link)));
      window.addEventListener('scroll', () => {
        if (this.frame) return;
        this.frame = requestAnimationFrame(() => { this.frame = 0; this.syncFromScroll(); });
      }, { passive: true });
      window.addEventListener('resize', debounce(() => this.positionIndicator(), 120));
      const hashLink = this.links.find(link => link.getAttribute('href') === window.location.hash);
      this.setActive(hashLink || this.links.find(link => link.classList.contains('cesium-home')) || this.links[0], true);
      requestAnimationFrame(() => this.nav?.classList.add('is-ready'));
      this.syncFromScroll();
    },
    setActive(link, immediate = false) {
      if (!link || !this.indicator) return;
      this.activeLink = link;
      this.links.forEach(item => {
        const active = item === link;
        item.classList.toggle('active', active);
        if (active) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
      });
      this.positionIndicator(immediate);
    },
    refresh() {
      const allLinks = $$('a.cesium-icon-link[href^="#"]', this.nav);
      allLinks.forEach(link => {
        const id = decodeURIComponent(link.getAttribute('href').slice(1));
        link.hidden = !document.getElementById(id);
      });
      this.links = allLinks.filter(link => !link.hidden);
      if (!this.links.length) return;
      const next = this.activeLink && this.links.includes(this.activeLink)
        ? this.activeLink
        : (this.links.find(link => link.getAttribute('href') === '#home') || this.links[0]);
      this.setActive(next, true);
      this.syncFromScroll();
    },
    positionIndicator(immediate = false) {
      if (!this.nav || !this.indicator || !this.activeLink) return;
      const navRect = this.nav.getBoundingClientRect();
      const rect = this.activeLink.getBoundingClientRect();
      const x = rect.left - navRect.left + this.nav.scrollLeft;
      const y = rect.top - navRect.top;
      if (immediate) this.indicator.style.transition = 'none';
      this.indicator.style.width = rect.width + 'px';
      this.indicator.style.height = rect.height + 'px';
      this.indicator.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      if (immediate) requestAnimationFrame(() => this.indicator?.style.removeProperty('transition'));
    },
    syncFromScroll() {
      if (!this.links.length) return;
      const marker = Math.min(window.innerHeight * 0.38, 300);
      let current = this.links[0];
      this.links.forEach(link => {
        const id = decodeURIComponent(link.getAttribute('href').slice(1));
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= marker) current = link;
      });
      this.setActive(current);
    },
    goHome() {
      const home = this.links.find(link => link.getAttribute('href') === '#home');
      const section = document.getElementById('home');
      if (home) this.setActive(home);
      if (section) section.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const Preferences = {
    init() {
      this.initTheme();
      this.initLanguage();
      this.bindEvents();
    },

    initTheme() {
      let savedTheme = 'dark';
      try { savedTheme = localStorage.getItem('luka_theme') || 'dark'; } catch {}
      if (savedTheme === 'light') {
        document.body.classList.add('light-mode');
        this.updateThemeIcon('light');
      } else {
        this.updateThemeIcon('dark');
      }
    },

    toggleTheme() {
      const isLight = document.body.classList.toggle('light-mode');
      try { localStorage.setItem('luka_theme', isLight ? 'light' : 'dark'); } catch {}
      this.updateThemeIcon(isLight ? 'light' : 'dark');
    },

    updateThemeIcon(theme) {
      const sun = $('.sun-icon');
      const moon = $('.moon-icon');
      if (!sun || !moon) return;
      if (theme === 'light') {
        sun.style.display = 'none';
        moon.style.display = 'block';
      } else {
        sun.style.display = 'block';
        moon.style.display = 'none';
      }
    },

    initLanguage() {
      let savedLang = 'en';
      try { savedLang = localStorage.getItem('luka_lang') || 'en'; } catch {}
      this.setLanguage(savedLang);
    },

    toggleLanguage() {
      const currentLang = document.documentElement.lang;
      const newLang = currentLang === 'en' ? 'ar' : 'en';
      this.setLanguage(newLang, { animate: true, goHome: true });
    },

    setLanguage(lang, options = {}) {
      lang = lang === 'ar' ? 'ar' : 'en';
      if (options.animate && !prefersReducedMotion) document.body.classList.add('is-language-switching');
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
      try { localStorage.setItem('luka_lang', lang); } catch {}

      const langBtnText = $('.lang-text');
      const langButton = $(SELECTORS.langToggle);
      if (langBtnText) langBtnText.textContent = lang === 'en' ? 'عربي' : 'English';
      if (langButton) {
        const label = lang === 'en' ? 'Switch language to Arabic' : 'Switch language to English';
        langButton.setAttribute('aria-label', label);
        langButton.setAttribute('title', label);
      }
      const nav = $('.cesium-nav');
      if (nav) nav.setAttribute('aria-label', lang === 'ar' ? 'التنقل في موقع لوكا' : 'LuKa website navigation');

      $$('[data-en-label][data-ar-label]').forEach(el => {
        const label = el.getAttribute(`data-${lang}-label`) || '';
        el.setAttribute('aria-label', label);
        el.setAttribute('title', label);
      });

      $$('[data-en][data-ar]').forEach(el => {
        const value = el.getAttribute(`data-${lang}`) ?? '';
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
          const placeholder = el.getAttribute(`data-${lang}-placeholder`);
          if (placeholder !== null) el.placeholder = placeholder;
        } else if (el.tagName === 'OPTION') {
          el.textContent = value;
        } else if (/<[a-z][\s\S]*>/i.test(value)) {
          el.innerHTML = value;
        } else {
          el.textContent = value;
        }
        const aria = el.getAttribute(`data-${lang}-label`);
        if (aria) el.setAttribute('aria-label', aria);
        const title = el.getAttribute(`data-${lang}-title`);
        if (title) el.setAttribute('title', title);
      });

      document.title = lang === 'ar' ? 'لوكا — ادخل عالمي' : 'LuKa — Enter My World';
      const description = $('meta[name="description"]');
      if (description) description.content = lang === 'ar'
        ? 'لوكا — فنان مستقل. الموسيقى الرسمية والأعمال المرئية وعالم لوكا.'
        : 'LuKa — Independent Artist. Official music, visuals, and universe.';

      if (options.goHome) HeaderNavigationMotion.goHome();
      if (options.animate && !prefersReducedMotion) {
        window.setTimeout(() => document.body.classList.remove('is-language-switching'), 520);
      }
    },

    bindEvents() {
      $(SELECTORS.themeToggle)?.addEventListener('click', () => this.toggleTheme());
      $(SELECTORS.langToggle)?.addEventListener('click', () => this.toggleLanguage());
    }
  };

  // ==========================================================================
  // 04. PRELOADER MODULE
  // ==========================================================================
  
  const Preloader = {
    element: null,
    hasHidden: false,

    init() {
      this.element = $(SELECTORS.preloader);
      if (!this.element) return;
      // During maintenance the signed-in owner still sees the full website.
      // Ask early so the answer is ready by the time the intro ends.
      this.ownerPreview = fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' })
        .then(response => (response.ok ? response.json() : {}))
        .then(session => Boolean(session.authenticated) && (session.role || 'owner') === 'owner')
        .catch(() => false);
      // The Studio preview skips the long intro so edits show immediately.
      if (PREVIEW_MODE) {
        this.element.style.display = 'none';
        this.hasHidden = true;
        document.body.classList.add('is-loaded');
        this.finish();
        return;
      }
      document.body.classList.add('is-loading');
      document.body.style.overflow = 'hidden';
      const startedAt = performance.now();
      let loadComplete = document.readyState === 'complete';
      let minimumTimer = null;
      this.creditTimer = setTimeout(() => {
        if (this.element && !this.hasHidden) this.element.classList.add('show-credit');
      }, 5200);

      const revealWhenReady = () => {
        if (!loadComplete || this.hasHidden) return;
        const elapsed = performance.now() - startedAt;
        const remaining = Math.max(0, CONFIG.animations.preloaderMinTime - elapsed);
        clearTimeout(minimumTimer);
        minimumTimer = setTimeout(() => this.hide(), remaining);
      };

      if (!loadComplete) {
        window.addEventListener('load', () => {
          loadComplete = true;
          revealWhenReady();
        }, { once: true });
      }
      // Keep the intro visible for a full ten seconds, measured from first paint.
      revealWhenReady();
      // Safety valve: don't leave the visitor behind the loader if a resource stalls.
      setTimeout(() => this.hide(), CONFIG.animations.preloaderFallback);
    },

    hide() {
      if (this.hasHidden || !this.element) return;
      this.hasHidden = true;
      clearTimeout(this.creditTimer);
      this.element.classList.add('hidden');
      setTimeout(() => {
        if (this.element) this.element.style.display = 'none';
        document.body.classList.remove('is-loading');
        document.body.classList.add('is-loaded');
        this.finish();
      }, 1150);
    },

    async finish() {
        const maintenance = await maintenanceEnabled();
        const ownerPreview = maintenance && await this.ownerPreview;
        const MAINTENANCE_MODE = maintenance;
        // Normal mode (or the owner previewing): restore the page scroll and leave the website untouched.
        if (!MAINTENANCE_MODE || ownerPreview) {
          document.body.style.removeProperty('overflow');
          if (ownerPreview && !PREVIEW_MODE) this.showPreviewBadge();
          return;
        }

        document.body.classList.add('is-maintenance');
        const maintenanceScreen = document.getElementById('maintenanceScreen');
        if (maintenanceScreen) {
          // Make the maintenance screen the only interactive and focusable page surface.
          document.documentElement.style.overflow = 'hidden';
          document.body.style.overflow = 'hidden';
          document.body.style.position = 'fixed';
          document.body.style.inset = '0';
          document.body.style.width = '100%';
          document.body.style.height = '100%';
          document.querySelectorAll('body > :not(#maintenanceScreen):not(#preloader)').forEach((node) => {
            node.inert = true;
            node.setAttribute('aria-hidden', 'true');
          });
          maintenanceScreen.setAttribute('aria-hidden', 'false');
          maintenanceScreen.setAttribute('tabindex', '-1');

          const stopPageInput = (event) => {
            if (event.cancelable) event.preventDefault();
            event.stopImmediatePropagation();
          };
          window.addEventListener('wheel', stopPageInput, { capture: true, passive: false });
          window.addEventListener('touchmove', stopPageInput, { capture: true, passive: false });
          window.addEventListener('keydown', stopPageInput, true);
          window.addEventListener('contextmenu', stopPageInput, true);
          window.addEventListener('focusin', (event) => {
            if (!maintenanceScreen.contains(event.target)) {
              event.stopImmediatePropagation();
              maintenanceScreen.focus({ preventScroll: true });
            }
          }, true);

          requestAnimationFrame(() => {
            maintenanceScreen.classList.add('is-visible');
            maintenanceScreen.focus({ preventScroll: true });
          });
        }
    },

    // Reminds the owner that visitors still see the maintenance screen.
    showPreviewBadge() {
      const isArabic = document.documentElement.lang === 'ar';
      const badge = createElement('div', 'owner-preview-badge',
        isArabic ? 'أنت تشوف الموقع، الزوار يشوفون الصيانة' : 'You can see the site. Visitors see maintenance.');
      badge.setAttribute('role', 'status');
      document.body.appendChild(badge);
    },
  };

  // ==========================================================================
  // 05. CUSTOM CURSOR MODULE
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
      if (!CONFIG.features.customCursor || !hasFinePointer || prefersReducedMotion) return;
      this.dot = $(SELECTORS.cursor);
      this.follower = $(SELECTORS.cursorFollower);
      if (!this.dot || !this.follower) return;
      this.bindEvents();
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

      const hoverSelector = 'a, button, input, textarea, select, .yt-card, .play-btn, .gallery-item, .streaming-card, .icon-btn';
      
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
    },

    animate() {
      this.dotX += (this.mouseX - this.dotX) * CONFIG.animations.cursorDotSpeed;
      this.dotY += (this.mouseY - this.dotY) * CONFIG.animations.cursorDotSpeed;
      this.dot.style.transform = `translate(${this.dotX}px, ${this.dotY}px)`;

      this.followerX += (this.mouseX - this.followerX) * CONFIG.animations.cursorFollowerSpeed;
      this.followerY += (this.mouseY - this.followerY) * CONFIG.animations.cursorFollowerSpeed;
      this.follower.style.transform = `translate(${this.followerX}px, ${this.followerY}px)`;

      const diff = Math.abs(this.mouseX - this.dotX) + Math.abs(this.mouseY - this.dotY);
      if (diff > 0.1) {
        requestAnimationFrame(() => this.animate());
      } else {
        this.isAnimating = false;
      }
    },
  };

  // ==========================================================================
  // 06. SCROLL PROGRESS MODULE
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
  // 07. NAVIGATION MODULE
  // ==========================================================================
  
  const Navigation = {
    menuBtn: null,
    nav: null,
    isOpen: false,
    init() {
      this.menuBtn = $(SELECTORS.menuBtn);
      this.nav = $(SELECTORS.nav);
      if (!this.menuBtn || !this.nav) return;
      this.bindEvents();
    },
    bindEvents() {
      this.menuBtn.addEventListener('click', () => this.toggle());
      $$('a', this.nav).forEach((link) => {
        link.addEventListener('click', () => this.close());
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.isOpen) this.close();
      });
      window.addEventListener('resize', debounce(() => {
        if (window.innerWidth > 768 && this.isOpen) this.close();
      }, 150));
    },
    toggle() { this.isOpen ? this.close() : this.open(); },
    open() {
      this.isOpen = true;
      this.nav.classList.add('active');
      this.menuBtn.classList.add('active');
      this.menuBtn.setAttribute('aria-expanded', 'true');
      document.body.style.overflow = 'hidden';
    },
    close() {
      this.isOpen = false;
      this.nav.classList.remove('active');
      this.menuBtn.classList.remove('active');
      this.menuBtn.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
    },
  };

  // ==========================================================================
  // 08. SCROLL REVEAL MODULE
  // ==========================================================================
  
  const ScrollReveal = {
    observer: null,
    init() {
      if (!CONFIG.features.revealAnimations) return;
      const elements = $$(SELECTORS.revealElements);
      if (!elements.length) return;
      if (!('IntersectionObserver' in window) || prefersReducedMotion) {
        elements.forEach((el) => el.classList.add('visible'));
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
        { threshold: CONFIG.animations.revealThreshold, rootMargin: '0px 0px -50px 0px' }
      );
      elements.forEach((el) => this.observer.observe(el));
    },
  };

  // ==========================================================================
  // 09. MAGNETIC BUTTONS MODULE
  // ==========================================================================
  
  const MagneticButtons = {
    init() {
      if (!CONFIG.features.magneticButtons || !hasFinePointer || prefersReducedMotion) return;
      const buttons = $$(SELECTORS.magneticButtons);
      if (!buttons.length) return;
      buttons.forEach((btn) => this.attach(btn));
    },
    attach(button) {
      let hovering = false;
      button.addEventListener('mouseenter', () => { hovering = true; });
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
  // 10. MY TICKETS MODULE
  // ==========================================================================
  
  const MyTickets = {
    STORAGE_KEY: 'luka_my_tickets',
    // Saved tickets are {id, key} pairs; the key is what lets this device open them.
    getSaved() {
      try {
        const raw = JSON.parse(localStorage.getItem(this.STORAGE_KEY) || '[]');
        return Array.isArray(raw)
          ? raw.filter(item => item && /^\d+$/.test(String(item.id)) && /^[A-Za-z0-9_-]{32}$/.test(String(item.key)))
          : [];
      } catch { return []; }
    },
    save(ticketId, ticketKey) {
      try {
        const tickets = this.getSaved().filter(item => String(item.id) !== String(ticketId));
        tickets.unshift({ id: String(ticketId), key: String(ticketKey) });
        localStorage.setItem(this.STORAGE_KEY, JSON.stringify(tickets.slice(0, 10)));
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
  };

  // ==========================================================================
  // 11. AUDIO PLAYER MODULE — native audio + inline media playback
  // ==========================================================================
  const Player = {
    audio: null,
    tracks: [],
    currentIndex: 0,
    bar: null,
    titleEl: null,
    playBtn: null,
    progressEl: null,
    currentTimeEl: null,
    durationEl: null,

    init(tracks) {
      this.tracks = Array.isArray(tracks) ? tracks : [];
      if (!this.tracks.length) return;
      this.bar = $(SELECTORS.playerBar);
      this.titleEl = $(SELECTORS.playerTitle);
      this.playBtn = $(SELECTORS.playPauseBtn);
      this.progressEl = $(SELECTORS.playerProgress);
      this.currentTimeEl = $(SELECTORS.playerTimeCurrent);
      this.durationEl = $(SELECTORS.playerTimeDuration);

      // Audio must initialize even when the optional bottom player bar is absent.
      if (!this.audio) {
        this.audio = new Audio();
        this.audio.preload = 'auto';
        this.audio.addEventListener('timeupdate', () => this.updateProgress());
        this.audio.addEventListener('loadedmetadata', () => {
          if (this.durationEl) this.durationEl.textContent = formatTime(this.audio.duration);
        });
        this.audio.addEventListener('play', () => {
          this.updatePlayButton(true);
          $('.vinyl-wrap')?.classList.add('is-playing');
        });
        this.audio.addEventListener('pause', () => {
          this.updatePlayButton(false);
          $('.vinyl-wrap')?.classList.remove('is-playing');
          $('.vinyl-track-frame')?.remove();
        });
        this.audio.addEventListener('ended', () => this.next());
        this.audio.addEventListener('error', () => logError('Audio playback failed. Check the uploaded audio file URL and format.'));
      }
      this.updateTitle(this.tracks[0]);
      this.bindControls();
      this.bindFeaturedButton();
      // The featured play button is bound to the latest YouTube API result,
      // not to a CMS release record. See YouTube.bindFeaturedVideo().
    },

    bindFeaturedButton() {
      const button = $('.vinyl-wrap .play-btn');
      if (!button || button.dataset.cmsPlayerBound === '1') return;
      button.dataset.cmsPlayerBound = '1';
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        if (!this.tracks.length) {
          window.alert(document.documentElement.lang === 'ar' ? 'لا يوجد مقطع منشور في قسم التردد. اختر إصدارًا من لوحة التحكم أولاً.' : 'No published featured release is available. Select a release in the dashboard first.');
          return;
        }
        if (this.audio && !this.audio.paused && this.audio.src) { this.audio.pause(); return; }
        this.playCurrent();
      });
    },

    isAudioUrl(value) {
      return /\.(mp3|m4a|m4b|aac|wav|wave|ogg|oga|opus|flac|aif|aiff|caf|mp2|mpga)(?:[?#].*)?$/i.test(String(value || ''));
    },

    isVideoUrl(value) {
      return /\.(mp4|webm|mov|m4v)(?:[?#].*)?$/i.test(String(value || ''));
    },

    updateTitle(track) {
      if (this.titleEl && track) this.titleEl.textContent = track.title || 'Untitled Track';
      const vinyl = $('.vinyl');
      const wrap = $('.vinyl-wrap');
      const oldFrame = wrap?.querySelector('.vinyl-track-frame');
      if (oldFrame) oldFrame.remove();
      wrap?.classList.remove('is-playing');
      const art = track && (track.artwork_url || track.thumbnail);
      if (vinyl && art) vinyl.style.backgroundImage = `url("${safeURL(art)}")`;
    },

    playCurrent() {
      const track = this.tracks[this.currentIndex];
      if (!track) return;
      this.updateTitle(track);
      const mediaUrl = String(track.file_url || '').trim();
      if (mediaUrl && this.isAudioUrl(mediaUrl)) {
        const audioUrl = safeURL(mediaUrl);
        if (!audioUrl) {
          logError('Invalid audio URL for track:', track.title);
          return;
        }
        if (this.audio.src !== audioUrl) this.audio.src = audioUrl;
        this.bar?.classList.remove('hidden');
        this.audio.play().then(() => {
          $('.vinyl-wrap')?.classList.add('is-playing');
          this.updatePlayButton(true);
        }).catch(error => logError('Audio could not start:', error));
        return;
      }
      if (mediaUrl && this.isVideoUrl(mediaUrl)) {
        const wrap = $('.vinyl-wrap');
        if (wrap) {
          wrap.querySelector('.vinyl-track-frame')?.remove();
          const video = document.createElement('video');
          video.className = 'vinyl-track-frame';
          video.controls = true; video.autoplay = true; video.playsInline = true;
          video.src = safeURL(mediaUrl);
          video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;z-index:30;';
          wrap.appendChild(video);
        }
        return;
      }
      // Check both CMS URL fields. The YouTube link may be stored in either one.
      const youtubeSources = [track.external_url, mediaUrl].filter(Boolean);
      const videoId = youtubeSources.map(value => this.youtubeId(value)).find(Boolean);
      if (videoId) {
        this.playYouTubeInFeatured(videoId, track.title || 'LuKa');
        return;
      }
      if (track.external_url) {
        const embed = this.spotifyEmbed(track.external_url) || this.platformEmbed(track.external_url);
        if (embed) {
          const wrap = $('.vinyl-wrap');
          if (wrap) {
            wrap.querySelector('.vinyl-track-frame')?.remove();
            const frame = document.createElement('iframe');
            frame.className = 'vinyl-track-frame'; frame.src = embed;
            frame.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
            frame.allowFullscreen = true;
            frame.referrerPolicy = 'strict-origin-when-cross-origin';
            frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;min-height:100%;border:0;background:#000;z-index:30;';
            wrap.appendChild(frame);
          }
          return;
        }
        window.open(track.external_url, '_blank', 'noopener,noreferrer');
      }
    },

    playYouTubeInFeatured(videoId, title) {
      const wrap = $('.vinyl-wrap');
      if (!wrap) return;
      // Keep the track in its own artwork/player area; never jump to the YouTube section.
      wrap.classList.add('is-playing');
      const oldFrame = wrap.querySelector('.vinyl-track-frame');
      if (oldFrame) oldFrame.remove();
      const frame = document.createElement('iframe');
      const params = new URLSearchParams({
        autoplay: '1',
        mute: '0',
        controls: '1',
        playsinline: '1',
        rel: '0',
        modestbranding: '1',
        enablejsapi: '1',
        origin: window.location.origin
      });
      frame.className = 'vinyl-track-frame';
      frame.src = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
      frame.title = title;
      frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; web-share';
      frame.allowFullscreen = true;
      frame.loading = 'eager';
      frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;min-height:100%;border:0;background:#000;z-index:30;display:block;';
      wrap.appendChild(frame);
      const titleEl = $('#latestVideoTitle');
      if (titleEl) titleEl.textContent = title;
    },

    youtubeId(value) {
      const raw = String(value || '').trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
      try {
        const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
        if (url.hostname.endsWith('youtu.be')) return url.pathname.split('/').filter(Boolean)[0] || '';
        const fromQuery = url.searchParams.get('v');
        if (fromQuery && /^[A-Za-z0-9_-]{11}$/.test(fromQuery)) return fromQuery;
        const parts = url.pathname.split('/').filter(Boolean);
        const marker = parts.findIndex(part => ['embed', 'shorts', 'live'].includes(part));
        if (marker >= 0 && /^[A-Za-z0-9_-]{11}$/.test(parts[marker + 1] || '')) return parts[marker + 1];
      } catch {}
      return '';
    },

    spotifyEmbed(value) {
      const match = String(value || '').match(/open\.spotify\.com\/(track|album|playlist|episode|show)\/([A-Za-z0-9]+)/i);
      return match ? `https://open.spotify.com/embed/${match[1]}/${match[2]}` : '';
    },

    platformEmbed(value) {
      const raw = String(value || '').trim();
      if (!raw) return '';
      try {
        const url = new URL(raw);
        const host = url.hostname.toLowerCase();
        if (['soundcloud.com','www.soundcloud.com','m.soundcloud.com'].includes(host))
          return 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(url.href) + '&auto_play=true&visual=true';
        if (['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)) {
          const match = url.pathname.match(/\/(?:video\/)?(\d+)/);
          if (match) return 'https://player.vimeo.com/video/' + match[1] + '?autoplay=1';
        }
        if (['mixcloud.com','www.mixcloud.com'].includes(host))
          return 'https://www.mixcloud.com/widget/iframe/?hide_cover=1&autoplay=1&feed=' + encodeURIComponent(url.pathname);
        if (['music.apple.com','www.music.apple.com'].includes(host))
          return 'https://embed.music.apple.com' + url.pathname + url.search;
        if (['tidal.com','listen.tidal.com'].includes(host)) {
          const match = url.pathname.match(/\/(track|album|playlist)\/(\d+)/i);
          if (match) return 'https://embed.tidal.com/' + (match[1] === 'track' ? 'tracks' : match[1] === 'album' ? 'albums' : 'playlists') + '/' + match[2];
        }
        if (['deezer.com','www.deezer.com'].includes(host)) {
          const match = url.pathname.match(/\/(track|album|playlist)\/(\d+)/i);
          if (match) return 'https://widget.deezer.com/widget/dark/' + match[1] + '/' + match[2];
        }
        if (host === 'bandcamp.com' || host.endsWith('.bandcamp.com')) {
          if (url.pathname.includes('/EmbeddedPlayer/')) return url.href;
        }
      } catch {}
      return '';
    },

    bindControls() {
      if (this.bound) return;
      this.bound = true;
      this.playBtn?.addEventListener('click', () => {
        if (!this.audio) return;
        if (this.audio.paused) this.audio.play().catch(error => logError('Audio could not start:', error));
        else this.audio.pause();
      });
      $('#prevTrack')?.addEventListener('click', () => this.prev());
      $('#nextTrack')?.addEventListener('click', () => this.next());
      this.progressEl?.addEventListener('input', event => {
        if (this.audio && Number.isFinite(this.audio.duration)) this.audio.currentTime = (Number(event.target.value) / 100) * this.audio.duration;
      });
    },

    updateProgress() {
      if (!this.audio || !Number.isFinite(this.audio.duration) || this.audio.duration <= 0) return;
      if (this.progressEl) this.progressEl.value = (this.audio.currentTime / this.audio.duration) * 100;
      if (this.currentTimeEl) this.currentTimeEl.textContent = formatTime(this.audio.currentTime);
      if (this.durationEl) this.durationEl.textContent = formatTime(this.audio.duration);
    },

    updatePlayButton(playing) {
      const playIcon = $('#playIcon');
      const pauseIcon = $('#pauseIcon');
      if (playIcon) playIcon.style.display = playing ? 'none' : 'block';
      if (pauseIcon) pauseIcon.style.display = playing ? 'block' : 'none';
    },

    prev() {
      if (!this.tracks.length) return;
      this.currentIndex = (this.currentIndex - 1 + this.tracks.length) % this.tracks.length;
      this.updateTitle(this.tracks[this.currentIndex]);
      this.playCurrent();
    },

    next() {
      if (!this.tracks.length) return;
      this.currentIndex = (this.currentIndex + 1) % this.tracks.length;
      this.updateTitle(this.tracks[this.currentIndex]);
      this.playCurrent();
    }
  };

  // ==========================================================================
  // 12. SUPPORT TICKET MODULE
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
      if (!this.form || !this.status) return;
      this.form.addEventListener('submit', (e) => this.handleSubmit(e));
      this.bindFieldEvents();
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
    },

    clearStatus() {
      this.status.textContent = '';
      this.status.className = 'form-status';
    },

    validate(data) {
      const lang = document.documentElement.lang;
      if (!data.name || data.name.length < 2) {
        this.setStatus(lang === 'en' ? 'Please enter your full name.' : 'الرجاء إدخال اسمك الكامل.', 'error');
        return false;
      }
      if (!data.message) {
        this.setStatus(lang === 'en' ? 'Please enter a message.' : 'اكتب رسالتك أولاً.', 'error');
        return false;
      }      return true;
    },

    async handleSubmit(e) {
      e.preventDefault();
      if (this.isSubmitting) return;
      this.clearStatus();
      const data = {
        name: $('#name', this.form)?.value.trim() || '',
        message: $('#message', this.form)?.value.trim() || '',
      };
      if (!this.validate(data)) return;

      this.isSubmitting = true;
      if (this.submitBtn) {
        this.submitBtn.disabled = true;
        this.submitBtn.style.opacity = '0.6';
      }
      
      const lang = document.documentElement.lang;
      this.setStatus(lang === 'en' ? 'Creating ticket...' : 'جاري إنشاء التذكرة...', 'info');

      try {
        const result = await fetchJSON(CONFIG.api.tickets, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        const ticketId = result.ticketId || result.id;
        const ticketKey = result.ticketKey || '';
        if (ticketId && ticketKey) {
          MyTickets.save(ticketId, ticketKey);
          this.setStatus(lang === 'en' ? 'Created! Redirecting...' : 'تم الإنشاء! جاري التوجيه...', 'success');
          this.form.reset();
          setTimeout(() => {
            window.location.href = `/ticket.html?id=${encodeURIComponent(ticketId)}&key=${encodeURIComponent(ticketKey)}`;
          }, 1200);
        } else {
          throw new Error(lang === 'en' ? 'The ticket was not created. Please try again.' : 'لم يتم إنشاء التذكرة. حاول مرة أخرى.');
        }
      } catch (error) {
        logError('Ticket submission failed:', error);
        this.setStatus(error.message || (lang === 'en' ? 'Something went wrong.' : 'حدث خطأ ما.'), 'error');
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
  // 13. YOUTUBE INTEGRATION MODULE
  // ==========================================================================
  
  const YouTube = {
    allVideos: [],
    init() {
      if (!CONFIG.features.youtubeIntegration) return;
      const wrap = $(SELECTORS.ytVideoWrap);
      const grid = $(SELECTORS.ytGrid);
      if (!wrap && !grid) return;
      this.load();
    },

    async load() {
      this.showLoading();
      try {
        const data = await fetchJSON(CONFIG.api.youtube);
        if (!data.enabled || (!data.latest?.length && !data.popular?.length)) {
          this.showError(data.error || 'No videos available.');
          return;
        }
        const latest = data.latest || [];
        const popular = data.popular || [];
        const latestVideo = latest[0] || popular[0];
        this.allVideos = [...latest, ...popular].filter((v, i, arr) => arr.findIndex(x => x.id === v.id) === i);
        
        // Keep the homepage lightweight: load YouTube only after the visitor taps play.
        this.renderMainPlayer(latestVideo, false, true, true);
        this.updateLatestTitle(latestVideo);

        const sideVideos = [...latest.slice(1, 4), ...popular.slice(0, 3)]
          .filter((v, i, arr) => arr.findIndex(x => x.id === v.id) === i)
          .slice(0, 4);
        this.renderSideVideos(sideVideos);
        
        // YouTube cards use the visible embedded player; Discography audio is initialized from CMS data.

      } catch (error) {
        logError('YouTube fetch failed:', error);
        this.showError(error.message || 'Failed to load videos.');
      }
    },

    updateLatestTitle(video) {
      const titleEl = $(SELECTORS.latestVideoTitle);
      if (titleEl && video && titleEl.dataset.cmsFeatured !== '1') titleEl.textContent = video.title || 'Latest Video';
    },

    bindFeaturedVideo() {
      // Section 01 playback is controlled by the selected D1 release.
    },

    showLoading() {
      const wrap = $(SELECTORS.ytVideoWrap);
      if (wrap) {
        wrap.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:15px;background:var(--surface);color:var(--text-muted);"><div style="width:40px;height:40px;border:2px solid var(--line);border-top-color:var(--text);border-radius:50%;animation:spin 1s linear infinite;"></div><span style="font-family:var(--font-mono);font-size:11px;text-transform:uppercase;letter-spacing:.1em;">Loading...</span></div>`;
      }
    },

    showError(message) {
      // Technical details stay in the console; visitors get a link to the channel instead.
      if (message) logError('YouTube unavailable:', message);
      const wrap = $(SELECTORS.ytVideoWrap);
      if (!wrap) return;
      const isArabic = document.documentElement.lang === 'ar';
      const channel = safeURL($('.youtube .track-link')?.getAttribute('href') || '') || 'https://youtube.com/@notlwka';
      wrap.innerHTML = `<a class="yt-fallback" href="${escapeHtml(channel)}" target="_blank" rel="noopener noreferrer">`
        + `<svg width="44" height="44" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.615 3.184c-3.604-.246-11.631-.245-15.23 0-3.897.266-4.356 2.62-4.385 8.816.029 6.185.484 8.549 4.385 8.816 3.6.245 11.626.246 15.23 0 3.897-.266 4.356-2.62 4.385-8.816-.029-6.185-.484-8.549-4.385-8.816zm-10.615 12.816v-8l8 3.993-8 4.007z"/></svg>`
        + `<span>${isArabic ? 'شاهد أحدث الفيديوهات على يوتيوب' : 'Watch the latest videos on YouTube'}</span>`
        + `<small>${isArabic ? 'فتح القناة ↗' : 'Open channel ↗'}</small></a>`;
    },

    renderMainPlayer(video, autoplay = true, muted = true, lazy = false) {
      const wrap = $(SELECTORS.ytVideoWrap);
      if (!wrap || !video) return;

      // Do not initialize YouTube's heavy iframe while the homepage is loading.
      // Safari on mobile can become unresponsive when third-party media initializes eagerly.
      if (lazy) {
        const poster = video.thumbnail || `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'yt-lazy-poster';
        button.setAttribute('aria-label', `Play ${video.title || 'LuKa video'}`);
        button.style.cssText = 'position:relative;display:block;width:100%;height:100%;min-height:300px;padding:0;border:0;cursor:pointer;background:#080808 center/cover no-repeat;';
        button.style.backgroundImage = `linear-gradient(#0002,#0005),url("${safeURL(poster)}")`;
        button.innerHTML = '<span aria-hidden="true" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:64px;height:64px;border:1px solid #ffffffaa;border-radius:50%;display:grid;place-items:center;color:white;font-size:23px;background:#0008;">▶</span>';
        button.addEventListener('click', () => this.renderMainPlayer(video, true, true, false), { once: true });
        wrap.replaceChildren(button);
        const title = $(SELECTORS.latestVideoTitle);
        if (title) title.textContent = video.title || 'Latest Video';
        return;
      }

      const iframe = document.createElement('iframe');
      const params = new URLSearchParams({
        rel: '0',
        modestbranding: '1',
        playsinline: '1',
        autoplay: autoplay ? '1' : '0',
        mute: muted ? '1' : '0',
        controls: '0',
        loop: '1',
        playlist: video.id,
        iv_load_policy: '3',
        disablekb: '1'
      });
      iframe.src = `https://www.youtube-nocookie.com/embed/${video.id}?${params.toString()}`;
      iframe.title = video.title || 'LuKa video';
      iframe.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;
      iframe.style.cssText = 'width:100%;height:100%;min-height:300px;border:none;';
      wrap.replaceChildren(iframe);
      const title = $(SELECTORS.latestVideoTitle);
      if (title) title.textContent = video.title || 'Latest Video';
    },

    playVideoById(id, autoplay = true, muted = true) {
      const video = this.allVideos.find(item => item.id === id) || { id, title: 'LuKa video' };
      this.renderMainPlayer(video, autoplay, muted);
    },

    renderSideVideos(videos) {
      const grid = $(SELECTORS.ytGrid);
      if (!grid) return;
      grid.innerHTML = '';
      videos.forEach((video) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'yt-card';
        card.setAttribute('aria-label', `Play ${video.title}`);
        card.innerHTML = `<div class="yt-thumb" style="background-image:url(${safeURL(video.thumbnail)});position:relative;">${video.views ? `<span style="position:absolute;bottom:6px;right:6px;background:rgba(0,0,0,.85);color:#fff;font-size:9px;padding:2px 5px;border-radius:2px;">${formatNumber(video.views)}</span>` : ''}<span class="yt-inline-play">▶</span></div><div class="yt-thumb-title">${escapeHtml(video.title)}</div>`;
        card.addEventListener('click', () => this.renderMainPlayer(video, true));
        grid.appendChild(card);
      });
    },
  };
  window.YouTubeSitePlayer = (id, autoplay = true) => YouTube.playVideoById(id, autoplay);


  // Configurable artist profile experience inspired by open-source profile builders.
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
  function initializeProfileAudio(root, playlist) {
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

  // ==========================================================================
  // 14. PUBLIC DATA MODULE (✅ الربط مع لوحة التحكم)
  // ==========================================================================
  
  const PublicData = {
    async load() {
      try {
        // Visit analytics must never delay the public music/catalog payload.
        try {
          if (!PREVIEW_MODE && !sessionStorage.getItem('luka_visit_tracked')) {
            fetch('/api/visit', { method: 'POST', keepalive: true })
              .then(response => {
                if (response.ok) {
                  try { sessionStorage.setItem('luka_visit_tracked', '1'); } catch {}
                }
              })
              .catch(() => {});
          }
        } catch {}
        const data = await fetchJSON(CONFIG.api.publicData).catch(error => { resolveSiteSettings(null); throw error; });
        if (!data) { resolveSiteSettings(null); return; }
        resolveSiteSettings(data.settings || {});
        // In Studio preview, unsaved edits are layered over the published settings.
        const s = { ...(data.settings || {}), ...(previewDraft() || {}) };
        renderArtistProfile(s);
        SectionNumbers.update();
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
          // iPhone ignores audio.volume, so the volume goes through Web Audio once
          // the visitor has touched the page. Only same-site files can go through it.
          let audioContext = null;
          let gainNode = null;
          const sameSite = url => { try { return new URL(url, location.href).origin === location.origin; } catch { return false; } };
          const canRouteAudio = audioItems.every(item => !safeURL(item.media_url) || sameSite(item.media_url));
          const output = () => {
            const level = userVolume * fadeLevel;
            audio.muted = muted;
            if (gainNode) { gainNode.gain.value = level; try { audio.volume = 1; } catch {} }
            else { try { audio.volume = level; } catch {} }
          };
          const ensureAudioGraph = () => {
            const Context = window.AudioContext || window.webkitAudioContext;
            if (gainNode || audioContext || !Context || !canRouteAudio) { audioContext?.resume?.().catch(() => {}); return; }
            try {
              audioContext = new Context();
              // Connect only once the context is running, so the track never goes silent.
              Promise.resolve(audioContext.resume()).then(() => {
                if (audioContext.state !== 'running' || gainNode) return;
                const source = audioContext.createMediaElementSource(audio);
                gainNode = audioContext.createGain();
                source.connect(gainNode).connect(audioContext.destination);
                output();
              }).catch(() => {});
            } catch { audioContext = null; }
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
            muteButton?.addEventListener('click', () => {
              ensureAudioGraph();
              if (muted || userVolume === 0) { muted = false; if (userVolume === 0) userVolume = 0.5; }
              else muted = true;
              store('luka_muted', muted ? '1' : '0');
              store('luka_volume', String(userVolume));
              output();
              renderVolume();
            });
            volumeInput?.addEventListener('input', () => {
              ensureAudioGraph();
              userVolume = Math.min(1, Math.max(0, Number(volumeInput.value) / 100));
              muted = false;
              if (!fadeFrame) fadeLevel = audio.paused ? fadeLevel : 1;
              store('luka_volume', String(userVolume));
              store('luka_muted', '0');
              output();
              renderVolume();
            });
            toggle?.addEventListener('click', async () => {
              ensureAudioGraph();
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
            if (event.type !== 'pointerdown') ensureAudioGraph();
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
            if (!document.hidden) audioContext?.resume?.().catch(() => {});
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
        // Allow line breaks in the hero copy, but never raw HTML from settings.
        if (s.hero_desc) { const el = $('.hero-desc'); if (el) el.innerHTML = escapeHtml(s.hero_desc).replace(/&lt;br\s*\/?&gt;|\n/gi, '<br>'); }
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
          const galleryItems = visuals
            .map(item => ({ item, imgUrl: safeURL(item.artwork_url || item.file_url || '') }))
            .filter(entry => entry.imgUrl);
          galleryGrid.replaceChildren(...galleryItems.map(({ item, imgUrl }, index) => {
            const tile = createElement('div', `gallery-item ${index === 0 ? 'tall' : (index === 1 ? 'wide' : '')} reveal visible`);
            const image = createElement('div', 'img-placeholder');
            image.style.backgroundImage = `url("${imgUrl.replace(/"/g, '%22')}")`;
            image.setAttribute('role', 'img');
            image.setAttribute('aria-label', item.title || 'LuKa visual');
            tile.appendChild(image);
            return tile;
          }));
          // No published visuals yet: hide the empty section and its menu link.
          const visualsSection = $('.visuals');
          if (visualsSection) visualsSection.hidden = galleryItems.length === 0;
          const visualsLink = $('.cesium-nav a[href="#visuals"]');
          if (visualsLink) visualsLink.hidden = galleryItems.length === 0;
        }
        SectionNumbers.update();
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
  // ==========================================================================
  // 15a. SECTION NUMBERS — keep "01 / ..." labels in order when sections are hidden
  // ==========================================================================

  const SectionNumbers = {
    update() {
      let index = 0;
      $$('main > section:not(.hero)').forEach((section) => {
        if (section.hidden) return;
        const label = $('.section-header .section-num', section);
        if (!label) return;
        index += 1;
        const number = String(index).padStart(2, '0');
        ['data-en', 'data-ar'].forEach((attr) => {
          const value = label.getAttribute(attr);
          if (value) label.setAttribute(attr, value.replace(/^\d{2}/, number));
        });
        label.textContent = label.textContent.replace(/^\d{2}/, number);
        const lang = document.documentElement.lang === 'ar' ? 'ar' : 'en';
        const localized = label.getAttribute(`data-${lang}`);
        if (localized) label.textContent = localized;
      });
    },
  };

  // 15. SMOOTH SCROLLING MODULE
  // ==========================================================================
  
  const SmoothScroll = {
    init() {
      $$(SELECTORS.anchorLinks).forEach((anchor) => {
        anchor.addEventListener('click', (e) => this.handleClick(e, anchor));
      });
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
      if (history.pushState) history.pushState(null, '', href);
    },
  };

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
    startModule('Section numbers', () => SectionNumbers.update());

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
