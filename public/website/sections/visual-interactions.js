/**
 * LuKa public-site visual and navigation interactions.
 * Kept independent from CMS, audio, ticket and admin runtime concerns.
 */
export function createVisualInteractions(dependencies) {
  const {
    CONFIG, SELECTORS, $, $$, createElement, throttle, debounce,
    prefersReducedMotion, hasFinePointer
  } = dependencies;

  const Preloader = {
    element: null,
    hasHidden: false,

    init() {
      this.element = $(SELECTORS.preloader);
      if (!this.element) return;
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
        document.body.style.overflow = '';
      }, 1150);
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

  const SmoothScroll = {
    init() {
      $$(SELECTORS.anchorLinks).forEach((anchor) => {
        anchor.addEventListener('click', (e) => this.handleClick(e, anchor));
      });
    },

    handleClick(e, anchor) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const href = anchor.getAttribute('href');
      if (!href || href === '#' || !href.startsWith('#')) return;

      let targetId;
      try {
        targetId = decodeURIComponent(href.slice(1));
      } catch {
        return;
      }
      const target = document.getElementById(targetId);
      if (!target) return;

      e.preventDefault();
      const header = $(SELECTORS.header);
      const headerHeight = header ? header.getBoundingClientRect().height : 0;
      const targetPosition = Math.max(
        0,
        target.getBoundingClientRect().top + window.scrollY - headerHeight - 20
      );

      window.scrollTo({
        top: targetPosition,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });

      if (history.pushState && window.location.hash !== href) {
        history.pushState(null, '', href);
      }
    },
  };

  // ==========================================================================

  return {
    Preloader,
    Cursor,
    ScrollProgress,
    Navigation,
    ScrollReveal,
    MagneticButtons,
    SmoothScroll
  };
}
