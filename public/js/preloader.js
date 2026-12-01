/** Intro screens, then either the site or the maintenance screen. */
import { CONFIG, PREVIEW_MODE, SELECTORS, maintenanceEnabled, siteSettingsReady } from './config.js';
import { $, createElement } from './utils.js';
import { showOwnerRefresh } from './owner-refresh.js';


export const Preloader = {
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
    // The owner can switch the opening animation off in the Studio.
    siteSettingsReady.then(settings => { if (String(settings?.intro_enabled ?? '') === 'false') this.hide(); });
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

  /**
   * Fades the intro out while the page (or the maintenance screen) fades in
   * underneath, so there is no black gap between the two.
   */
  async hide() {
    if (this.hasHidden || !this.element) return;
    this.hasHidden = true;
    clearTimeout(this.creditTimer);
    await this.finish();
    document.body.classList.remove('is-loading');
    document.body.classList.add('is-loaded');
    this.element.classList.add('hidden');
    setTimeout(() => { if (this.element) this.element.style.display = 'none'; }, 1150);
  },

  async finish() {
      const maintenance = await maintenanceEnabled();
      const ownerPreview = maintenance && await this.ownerPreview;
      const MAINTENANCE_MODE = maintenance;
      if (!PREVIEW_MODE && await this.ownerPreview) showOwnerRefresh();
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
    badge.dataset.en = 'You can see the site. Visitors see maintenance.';
    badge.dataset.ar = 'أنت تشوف الموقع، الزوار يشوفون الصيانة';
    badge.setAttribute('role', 'status');
    document.body.appendChild(badge);
  },
};
