/**
 * ============================================================================
 * LuKa® - Official Artist Universe
 * Main JavaScript File (Full Integration & Interactions)
 * ----------------------------------------------------------------------------
 * Author  : LuKa Web Team
 * Version : 1.0.0
 * License : All rights reserved
 * ----------------------------------------------------------------------------
 * Sections:
 * 01. Core Configuration & Utilities
 * 02. Preloader System
 * 03. Custom Cursor System
 * 04. Scroll Progress Tracker
 * 05. Navigation & Mobile Menu
 * 06. Scroll Reveal Animations
 * 07. Magnetic Buttons (Hero)
 * 08. Custom Audio/Media Player
 * 09. Support Ticket System (API Connected)
 * 10. YouTube Dynamic Integration (API Connected)
 * 11. Smooth Anchor Scrolling
 * 12. Global Event Listeners & Initialization
 * ============================================================================
 */

(() => {
  'use strict';

  // ==========================================================================
  // 01. CORE CONFIGURATION & UTILITIES
  // ==========================================================================

  /**
   * Main Configuration Object
   * Centralize all magic numbers and settings here for easy tuning.
   */
  const CONFIG = {
    // Animation Timings (ms)
    preloader: {
      minimumDisplayTime: 800,
      fallbackTimeout: 4000,
    },
    cursor: {
      dotSpeed: 0.5,
      followerSpeed: 0.15,
      hoverScale: 1.6,
    },
    scroll: {
      revealThreshold: 0.15,
      revealRootMargin: '0px 0px -50px 0px',
    },
    magnetic: {
      strength: 0.3,
    },
    api: {
      ticketsEndpoint: '/api/public/tickets',
      youtubeEndpoint: '/api/youtube',
      timeout: 10000,
    },
    player: {
      fadeDuration: 300,
    },
  };

  /**
   * DOM Selector Helpers
   * Shortcuts for querySelector and querySelectorAll.
   */
  const $ = (selector, context = document) => context.querySelector(selector);
  const $$ = (selector, context = document) => Array.from(context.querySelectorAll(selector));

  /**
   * Environment Checks
   */
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasFinePointer = window.matchMedia('(pointer: fine)').matches;
  const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

  /**
   * Utility: Safe DOM element creation
   */
  function createElement(tag, className = '', textContent = '') {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (textContent) el.textContent = textContent;
    return el;
  }

  /**
   * Utility: Fetch with timeout
   */
  async function fetchWithTimeout(resource, options = {}) {
    const { timeout = CONFIG.api.timeout } = options;
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(resource, {
        ...options,
        signal: controller.signal,
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      });
      clearTimeout(id);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      clearTimeout(id);
      throw error;
    }
  }

  /**
   * Utility: Format numbers (e.g., 1200 -> 1.2K)
   */
  function formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  }

  /**
   * Utility: Log to console with prefix (disable in production)
   */
  const DEBUG = true; // Set to false in production
  function log(...args) {
    if (DEBUG) console.log('[LuKa]', ...args);
  }
  function logError(...args) {
    if (DEBUG) console.error('[LuKa Error]', ...args);
  }

  // ==========================================================================
  // 02. PRELOADER SYSTEM
  // ==========================================================================

  /**
   * Manages the preloader screen.
   * Waits for page load, then fades out the preloader.
   * Has a fallback timeout in case something hangs.
   */
  function initPreloader() {
    const preloader = $('#preloader');
    if (!preloader) {
      log('Preloader element not found, skipping.');
      return;
    }

    let hasHidden = false;

    function hidePreloader() {
      if (hasHidden) return;
      hasHidden = true;

      log('Hiding preloader...');

      // Add hidden class for CSS transition
      preloader.classList.add('hidden');

      // Clean up DOM after transition
      setTimeout(() => {
        preloader.style.display = 'none';
        document.body.style.overflow = '';
      }, 900); // Matches CSS transition duration
    }

    // Ensure body is locked while loading
    document.body.style.overflow = 'hidden';

    // Hide after page fully loads
    if (document.readyState === 'complete') {
      setTimeout(hidePreloader, CONFIG.preloader.minimumDisplayTime);
    } else {
      window.addEventListener('load', () => {
        setTimeout(hidePreloader, CONFIG.preloader.minimumDisplayTime);
      });
    }

    // Fallback: Force hide after timeout
    setTimeout(hidePreloader, CONFIG.preloader.fallbackTimeout);
  }

  // ==========================================================================
  // 03. CUSTOM CURSOR SYSTEM
  // ==========================================================================

  /**
   * Custom cursor with two elements:
   * - A small dot that follows the mouse closely.
   * - A larger circle (follower) that lags behind.
   * Activated only on devices with a fine pointer (mouse).
   */
  function initCustomCursor() {
    const cursor = $('#cursor');
    const follower = $('#cursorFollower');

    if (!cursor || !follower) {
      log('Cursor elements not found, skipping.');
      return;
    }

    if (!hasFinePointer || prefersReducedMotion) {
      log('Skipping custom cursor (reduced motion or touch device).');
      return;
    }

    // Cursor state
    let mouseX = 0;
    let mouseY = 0;
    let cursorX = 0;
    let cursorY = 0;
    let followerX = 0;
    let followerY = 0;
    let isAnimating = false;

    // Track mouse movement
    function handleMouseMove(e) {
      mouseX = e.clientX;
      mouseY = e.clientY;

      // Start animation loop if not running
      if (!isAnimating) {
        isAnimating = true;
        requestAnimationFrame(animateCursor);
      }
    }

    // Animation loop
    function animateCursor() {
      // Dot (fast follow)
      cursorX += (mouseX - cursorX) * CONFIG.cursor.dotSpeed;
      cursorY += (mouseY - cursorY) * CONFIG.cursor.dotSpeed;
      cursor.style.transform = `translate(${cursorX}px, ${cursorY}px)`;

      // Follower (slow follow)
      followerX += (mouseX - followerX) * CONFIG.cursor.followerSpeed;
      followerY += (mouseY - followerY) * CONFIG.cursor.followerSpeed;
      follower.style.transform = `translate(${followerX}px, ${followerY}px)`;

      // Continue loop only if there's still a noticeable difference
      const dotDiff = Math.abs(mouseX - cursorX) + Math.abs(mouseY - cursorY);
      const followerDiff = Math.abs(mouseX - followerX) + Math.abs(mouseY - followerY);

      if (dotDiff > 0.1 || followerDiff > 0.1) {
        requestAnimationFrame(animateCursor);
      } else {
        isAnimating = false;
      }
    }

    // Hover effects
    const hoverSelectors = [
      'a',
      'button',
      'input',
      'textarea',
      'select',
      '.yt-card',
      '.play-btn',
      '.gallery-item',
      '.social-link',
      '.nav-link',
    ].join(', ');

    function addHoverClass() {
      document.body.classList.add('cursor-hover');
    }
    function removeHoverClass() {
      document.body.classList.remove('cursor-hover');
    }

    // Attach hover listeners (use event delegation for dynamic content)
    document.addEventListener('mouseover', (e) => {
      if (e.target.closest && e.target.closest(hoverSelectors)) {
        addHoverClass();
      }
    });

    document.addEventListener('mouseout', (e) => {
      if (e.target.closest && e.target.closest(hoverSelectors)) {
        removeHoverClass();
      }
    });

    // Show cursor initially
    document.addEventListener('mousemove', handleMouseMove, { passive: true });

    // Hide cursor when mouse leaves window
    document.addEventListener('mouseleave', () => {
      cursor.style.opacity = '0';
      follower.style.opacity = '0';
    });

    document.addEventListener('mouseenter', () => {
      cursor.style.opacity = '1';
      follower.style.opacity = '1';
    });

    log('Custom cursor initialized.');
  }

  // ==========================================================================
  // 04. SCROLL PROGRESS TRACKER
  // ==========================================================================

  /**
   * Creates a thin progress bar at the top of the page
   * that fills up as the user scrolls down.
   */
  function initScrollProgress() {
    // Create the bar element
    const bar = createElement('div', 'scroll-progress');
    bar.setAttribute('aria-hidden', 'true');
    bar.setAttribute('role', 'presentation');
    document.body.appendChild(bar);

    let ticking = false;

    function updateProgress() {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? Math.min(100, (scrollTop / docHeight) * 100) : 0;

      bar.style.width = `${progress}%`;
      ticking = false;
    }

    function handleScroll() {
      if (!ticking) {
        window.requestAnimationFrame(updateProgress);
        ticking = true;
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });

    // Initial update
    updateProgress();

    log('Scroll progress initialized.');
  }

  // ==========================================================================
  // 05. NAVIGATION & MOBILE MENU
  // ==========================================================================

  /**
   * Handles mobile menu toggle, close on link click,
   * close on Escape key, and close on resize.
   */
  function initNavigation() {
    const menuBtn = $('#menuBtn');
    const nav = $('#nav');

    if (!menuBtn || !nav) {
      log('Navigation elements not found, skipping.');
      return;
    }

    // State management
    let isOpen = false;

    function openMenu() {
      isOpen = true;
      nav.classList.add('active');
      menuBtn.classList.add('active');
      menuBtn.setAttribute('aria-expanded', 'true');
      menuBtn.setAttribute('aria-label', 'Close menu');
      document.body.style.overflow = 'hidden';
    }

    function closeMenu() {
      isOpen = false;
      nav.classList.remove('active');
      menuBtn.classList.remove('active');
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.setAttribute('aria-label', 'Open menu');
      document.body.style.overflow = '';
    }

    function toggleMenu() {
      isOpen ? closeMenu() : openMenu();
    }

    // Toggle on button click
    menuBtn.addEventListener('click', toggleMenu);

    // Close on nav link click
    $$('a', nav).forEach((link) => {
      link.addEventListener('click', () => {
        if (isOpen) closeMenu();
      });
    });

    // Close on Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) {
        closeMenu();
        menuBtn.focus();
      }
    });

    // Close on resize to desktop
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth > 768 && isOpen) {
          closeMenu();
        }
      }, 100);
    });

    log('Navigation initialized.');
  }

  // ==========================================================================
  // 06. SCROLL REVEAL ANIMATIONS
  // ==========================================================================

  /**
   * Uses IntersectionObserver to add the `.visible` class
   * to `.reveal` elements as they enter the viewport.
   */
  function initScrollReveal() {
    const reveals = $$('.reveal');

    if (!reveals.length) {
      log('No reveal elements found, skipping.');
      return;
    }

    // Fallback for old browsers or reduced motion
    if (!('IntersectionObserver' in window) || prefersReducedMotion) {
      reveals.forEach((el) => el.classList.add('visible'));
      log('Reveal fallback applied.');
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: CONFIG.scroll.revealThreshold,
        rootMargin: CONFIG.scroll.revealRootMargin,
      }
    );

    reveals.forEach((el) => observer.observe(el));

    log(`Scroll reveal initialized for ${reveals.length} elements.`);
  }

  // ==========================================================================
  // 07. MAGNETIC BUTTONS
  // ==========================================================================

  /**
   * Makes buttons "stick" to the cursor when hovered.
   * Only active on devices with a fine pointer.
   */
  function initMagneticButtons() {
    if (!hasFinePointer || prefersReducedMotion) {
      log('Skipping magnetic buttons (reduced motion or touch device).');
      return;
    }

    const buttons = $$('.magnetic, .btn-circle');

    if (!buttons.length) {
      log('No magnetic buttons found, skipping.');
      return;
    }

    buttons.forEach((btn) => {
      let isHovering = false;

      btn.addEventListener('mouseenter', () => {
        isHovering = true;
      });

      btn.addEventListener('mousemove', (e) => {
        if (!isHovering) return;

        const rect = btn.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        const deltaX = e.clientX - centerX;
        const deltaY = e.clientY - centerY;

        const moveX = deltaX * CONFIG.magnetic.strength;
        const moveY = deltaY * CONFIG.magnetic.strength;

        btn.style.transform = `translate(${moveX}px, ${moveY}px)`;
      });

      btn.addEventListener('mouseleave', () => {
        isHovering = false;
        btn.style.transform = 'translate(0, 0)';
      });
    });

    log(`Magnetic buttons initialized: ${buttons.length} buttons.`);
  }

  // ==========================================================================
  // 08. CUSTOM MEDIA PLAYER
  // ==========================================================================

  /**
   * Manages the audio/video player.
   * Handles play/pause toggle, loading states, and visual feedback.
   */
  function initMediaPlayer() {
    const playBtns = $$('.play-btn');
    const vinyl = $('.vinyl');

    if (!playBtns.length) {
      log('No play buttons found, skipping player.');
      return;
    }

    // Player state
    const state = {
      isPlaying: false,
      currentTrack: null,
      currentIndex: 0,
    };

    // Icon templates
    const ICONS = {
      play: '<svg viewBox="0 0 24 24" fill="currentColor" width="28" height="28"><path d="M8 5v14l11-7z"/></svg>',
      pause: '<svg viewBox="0 0 24 24" fill="currentColor" width="28" height="28"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>',
      loading: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="28" height="28" style="animation: spin 1s linear infinite;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>',
    };

    /**
     * Updates all play button icons based on current state.
     */
    function updatePlayButtons() {
      playBtns.forEach((btn) => {
        btn.innerHTML = state.isPlaying ? ICONS.pause : ICONS.play;
        btn.setAttribute('aria-label', state.isPlaying ? 'Pause' : 'Play');
      });
    }

    /**
     * Toggles play/pause state.
     * NOTE: This is a placeholder. In the future, this should
     * interact with an actual <audio> or YouTube iframe.
     */
    function togglePlayback() {
      state.isPlaying = !state.isPlaying;

      // Simulate loading state briefly
      playBtns.forEach((btn) => {
        btn.innerHTML = ICONS.loading;
      });

      setTimeout(() => {
        updatePlayButtons();

        // Rotate vinyl if playing
        if (vinyl) {
          if (state.isPlaying) {
            vinyl.style.animationPlayState = 'running';
          } else {
            vinyl.style.animationPlayState = 'paused';
          }
        }

        log(`Playback ${state.isPlaying ? 'started' : 'paused'}.`);
      }, 300);
    }

    // Attach listeners
    playBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        togglePlayback();
      });
    });

    log(`Media player initialized with ${playBtns.length} buttons.`);
  }

  // ==========================================================================
  // 09. SUPPORT TICKET SYSTEM (API CONNECTED)
  // ==========================================================================

  /**
   * Handles the support ticket form submission.
   * Sends data to the backend API and displays success/error messages.
   */
  function initTicketForm() {
    const form = $('#ticketForm');
    const status = $('#formStatus');
    const submitBtn = $('.btn-submit');

    if (!form || !status) {
      log('Ticket form elements not found, skipping.');
      return;
    }

    // State
    let isSubmitting = false;

    /**
     * Resets the form status to its default state.
     */
    function resetStatus() {
      status.textContent = '';
      status.className = 'form-status';
      status.setAttribute('role', 'status');
    }

    /**
     * Displays a status message with a specific type.
     */
    function showStatus(message, type = 'info') {
      status.textContent = message;
      status.className = `form-status ${type}`;
      status.setAttribute('role', type === 'error' ? 'alert' : 'status');
    }

    /**
     * Validates the form fields.
     * Returns true if valid, false otherwise.
     */
    function validateForm(data) {
      const errors = [];

      if (!data.name || data.name.trim().length < 2) {
        errors.push('Please enter your full name.');
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!data.email || !emailRegex.test(data.email)) {
        errors.push('Please enter a valid email address.');
      }

      if (!data.subject) {
        errors.push('Please select a subject.');
      }

      if (!data.message || data.message.trim().length < 10) {
        errors.push('Please write a message (at least 10 characters).');
      }

      if (errors.length > 0) {
        showStatus(errors.join(' '), 'error');
        return false;
      }

      return true;
    }

    /**
     * Handles form submission.
     */
    async function handleSubmit(e) {
      e.preventDefault();

      if (isSubmitting) {
        log('Form already submitting, ignoring.');
        return;
      }

      resetStatus();

      // Collect form data
      const formData = {
        name: $('#name')?.value.trim() || '',
        email: $('#email')?.value.trim() || '',
        subject: $('#subject')?.value || '',
        message: $('#message')?.value.trim() || '',
        createdAt: new Date().toISOString(),
        userAgent: navigator.userAgent,
        locale: navigator.language,
      };

      // Validate
      if (!validateForm(formData)) {
        return;
      }

      // Set submitting state
      isSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.style.opacity = '0.6';
      }
      showStatus('Creating ticket...', 'info');

      log('Submitting ticket:', formData);

      try {
        // Send to API
        const result = await fetchWithTimeout(CONFIG.api.ticketsEndpoint, {
          method: 'POST',
          body: JSON.stringify(formData),
        });

        log('Ticket response:', result);

        // Success
        const ticketId = result.id || result.ticketId || `LK-${Math.floor(1000 + Math.random() * 9000)}`;
        showStatus(`Ticket created successfully. Reference: #${ticketId}`, 'success');

        // Reset form
        form.reset();

        // Clear success message after 8s
        setTimeout(resetStatus, 8000);

      } catch (error) {
        logError('Ticket submission failed:', error);

        // Friendly error message
        if (error.name === 'AbortError') {
          showStatus('Request timed out. Please check your connection and try again.', 'error');
        } else {
          showStatus('Something went wrong. Please try again later.', 'error');
        }
      } finally {
        isSubmitting = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.style.opacity = '1';
        }
      }
    }

    // Attach submit handler
    form.addEventListener('submit', handleSubmit);

    // Clear errors on input
    $$('input, select, textarea', form).forEach((field) => {
      field.addEventListener('input', () => {
        if (status.classList.contains('error')) {
          resetStatus();
        }
      });
    });

    log('Ticket form initialized.');
  }

  // ==========================================================================
  // 10. YOUTUBE DYNAMIC INTEGRATION (API CONNECTED)
  // ==========================================================================

  /**
   * Fetches YouTube data from the backend API
   * and dynamically populates the featured video and grid.
   */
  function initYouTube() {
    const videoWrap = $('.yt-video-wrap');
    const ytGrid = $('.yt-grid');
    const ytPlaceholder = $('.yt-video-placeholder');

    if (!videoWrap || !ytGrid) {
      log('YouTube elements not found, skipping.');
      return;
    }

    /**
     * Shows a loading state.
     */
    function showLoading() {
      if (ytPlaceholder) {
        ytPlaceholder.innerHTML = `
          <div style="display: flex; flex-direction: column; align-items: center; gap: 15px;">
            <div style="width: 40px; height: 40px; border: 2px solid rgba(255,255,255,0.1); border-top-color: #fff; border-radius: 50%; animation: spin 1s linear infinite;"></div>
            <span>Loading videos...</span>
          </div>
        `;
      }
      ytGrid.innerHTML = '';
    }

    /**
     * Shows an error state.
     */
    function showError(message) {
      if (ytPlaceholder) {
        ytPlaceholder.innerHTML = `
          <div style="display: flex; flex-direction: column; align-items: center; gap: 10px; color: #f87171;">
            <span>⚠</span>
            <span style="font-size: 11px; text-align: center;">${message}</span>
          </div>
        `;
      }
    }

    /**
     * Creates a video card element.
     */
    function createVideoCard(video) {
      const card = createElement('div', 'yt-card');
      card.dataset.videoId = video.id;

      const thumb = createElement('div', 'yt-thumb');
      if (video.thumbnail) {
        thumb.style.backgroundImage = `url(${video.thumbnail})`;
        thumb.style.backgroundSize = 'cover';
        thumb.style.backgroundPosition = 'center';
      }

      // Add view count if available
      if (video.views) {
        const viewCount = createElement('span', 'yt-views', formatNumber(video.views) + ' views');
        viewCount.style.cssText = `
          position: absolute;
          bottom: 8px;
          right: 8px;
          background: rgba(0,0,0,0.8);
          color: #fff;
          font-family: var(--font-mono);
          font-size: 10px;
          padding: 2px 6px;
          border-radius: 2px;
        `;
        thumb.appendChild(viewCount);
      }

      card.appendChild(thumb);

      // Add click handler
      card.addEventListener('click', () => {
        if (video.url) {
          window.open(video.url, '_blank', 'noopener,noreferrer');
        }
      });

      return card;
    }

    /**
     * Renders the featured video.
     */
    function renderFeaturedVideo(video) {
      if (!video || !videoWrap) return;

      if (ytPlaceholder) {
        ytPlaceholder.remove();
      }

      // Clear existing content
      videoWrap.innerHTML = '';

      // Create iframe container
      const iframeContainer = createElement('div', 'yt-iframe-container');
      iframeContainer.style.cssText = `
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
      `;

      // Use YouTube embed with privacy-enhanced mode
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&modestbranding=1`;
      iframe.style.cssText = `
        width: 100%;
        height: 100%;
        border: none;
      `;
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      iframe.allowFullscreen = true;
      iframe.loading = 'lazy';
      iframe.title = video.title || 'YouTube video';

      iframeContainer.appendChild(iframe);
      videoWrap.appendChild(iframeContainer);
    }

    /**
     * Renders the video grid.
     */
    function renderVideoGrid(videos) {
      if (!ytGrid) return;

      ytGrid.innerHTML = '';

      if (!Array.isArray(videos) || videos.length === 0) {
        ytGrid.innerHTML = '<p style="color: #777; font-family: var(--font-mono); font-size: 12px;">No videos available.</p>';
        return;
      }

      videos.slice(0, 3).forEach((video) => {
        ytGrid.appendChild(createVideoCard(video));
      });
    }

    /**
     * Fetches and renders YouTube data.
     */
    async function loadYouTubeData() {
      showLoading();

      try {
        const data = await fetchWithTimeout(CONFIG.api.youtubeEndpoint);

        log('YouTube data received:', data);

        // Handle disabled state
        if (data.enabled === false) {
          showError('YouTube integration not yet configured.');
          return;
        }

        // Get videos (support both schemas)
        const latest = data.latest || [];
        const popular = data.popular || [];
        const allVideos = [...latest, ...popular];

        if (allVideos.length === 0) {
          showError('No videos available yet.');
          return;
        }

        // Render
        const featured = latest[0] || popular[0];
        if (featured) {
          renderFeaturedVideo(featured);
        }

        renderVideoGrid(allVideos);

      } catch (error) {
        logError('Failed to load YouTube data:', error);
        showError('Could not load videos. Please try again later.');
      }
    }

    // Load on init
    loadYouTubeData();

    log('YouTube integration initialized.');
  }

  // ==========================================================================
  // 11. SMOOTH ANCHOR SCROLLING
  // ==========================================================================

  /**
   * Enables smooth scrolling for anchor links (#section).
   * Also updates the URL hash without jumping.
   */
  function initSmoothScroll() {
    const anchors = $$('a[href^="#"]');

    anchors.forEach((anchor) => {
      anchor.addEventListener('click', function (e) {
        const href = this.getAttribute('href');

        // Skip if href is just "#"
        if (!href || href === '#') return;

        const targetId = href.replace('#', '');
        const target = document.getElementById(targetId);

        if (!target) return;

        e.preventDefault();

        // Get header height for offset
        const header = $('.header');
        const headerHeight = header ? header.offsetHeight : 0;

        const targetPosition = target.getBoundingClientRect().top + window.scrollY - headerHeight - 20;

        window.scrollTo({
          top: targetPosition,
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
        });

        // Update URL hash without jumping
        if (history.pushState) {
          history.pushState(null, '', href);
        }

        log(`Scrolled to #${targetId}`);
      });
    });

    log(`Smooth scroll initialized for ${anchors.length} anchor links.`);
  }

  // ==========================================================================
  // 12. GLOBAL EVENT LISTENERS & INITIALIZATION
  // ==========================================================================

  /**
   * Main initialization function.
   * Runs all setup functions after DOM is ready.
   */
  function initAll() {
    log('🚀 Initializing LuKa Website...');

    // Core UI
    initPreloader();
    initCustomCursor();
    initScrollProgress();
    initNavigation();
    initScrollReveal();
    initMagneticButtons();
    initMediaPlayer();

    // API integrations
    initTicketForm();
    initYouTube();

    // Utilities
    initSmoothScroll();

    // Handle dynamic content (new elements added after load)
    initDynamicContentObserver();

    log('✅ All systems initialized.');
  }

  /**
   * Watches for new elements added to the DOM
   * and attaches necessary listeners.
   */
  function initDynamicContentObserver() {
    if (!('MutationObserver' in window)) return;

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
          // Re-init magnetic buttons for new elements
          const newMagnets = $$('.magnetic', mutation.target);
          if (newMagnets.length > 0 && hasFinePointer && !prefersReducedMotion) {
            // Magnetic buttons are already attached via delegation in most cases
            log(`${newMagnets.length} new magnetic elements detected.`);
          }
        }
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  /**
   * Error handling for uncaught errors.
   */
  function setupGlobalErrorHandling() {
    window.addEventListener('error', (e) => {
      logError('Uncaught error:', e.error || e.message);
    });

    window.addEventListener('unhandledrejection', (e) => {
      logError('Unhandled promise rejection:', e.reason);
    });
  }

  // ==========================================================================
  // ENTRY POINT
  // ==========================================================================

  // Run initialization when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    // DOM already loaded
    initAll();
  }

  // Setup error handling immediately
  setupGlobalErrorHandling();

})();
